import { seedSampleBusinessData } from '../services/db';
import { getActiveBusiness, navigate, showToast, state } from '../store';
import { DOC_TYPE_LABELS } from '../types';
import {
  APPLE_CHART_PALETTE,
  mountInteractiveBarChart,
  mountInteractiveDonutChart,
  mountInteractiveLineChart,
} from '../ui/charts';
import { renderSkeletonMetrics, renderStatusText } from '../ui/components';
import { icon } from '../ui/icons';
import { computeDashboardMetrics, computeFinancialStatements, inDateRange, isSaleDoc } from '../utils/accounting';
import { escapeHtml, formatDate, formatINR, round2 } from '../utils/format';
import { openInvoiceBuilderModal, openInvoicePreviewModal } from './billing';

type DashRange = 'month' | '3m' | '6m' | 'year' | 'all';
let dashRange: DashRange = 'all';
let dashChartMode: 'line' | 'bar' = 'line';
let dashTimeframe: 'monthly' | 'yearly' = 'monthly';

function getDateWindow(range: DashRange): { start?: string; prevStart?: string; prevEnd?: string; label: string } {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  if (range === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    return { start: fmt(start), prevStart: fmt(prevStart), prevEnd: fmt(prevEnd), label: 'This Month' };
  }
  if (range === '3m') {
    const start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    const prevStart = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const prevEnd = new Date(now.getFullYear(), now.getMonth() - 2, 0);
    return { start: fmt(start), prevStart: fmt(prevStart), prevEnd: fmt(prevEnd), label: 'Last 3 Months' };
  }
  if (range === '6m') {
    const start = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const prevStart = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    const prevEnd = new Date(now.getFullYear(), now.getMonth() - 5, 0);
    return { start: fmt(start), prevStart: fmt(prevStart), prevEnd: fmt(prevEnd), label: 'Last 6 Months' };
  }
  if (range === 'year') {
    const start = new Date(now.getFullYear(), 0, 1);
    const prevStart = new Date(now.getFullYear() - 1, 0, 1);
    const prevEnd = new Date(now.getFullYear() - 1, 11, 31);
    return { start: fmt(start), prevStart: fmt(prevStart), prevEnd: fmt(prevEnd), label: 'This Year' };
  }
  return { label: 'All Time' };
}

function calcPeriodTotals(start?: string, end?: string) {
  const activeInv = state.data.invoices.filter((i) => i.status !== 'cancelled' && (!start || inDateRange(i.date, start, end)));
  const sales = round2(
    activeInv.filter((i) => isSaleDoc(i.docType)).reduce((s, i) => s + i.grandTotal, 0) -
      activeInv.filter((i) => i.docType === 'credit_note').reduce((s, i) => s + i.grandTotal, 0)
  );
  const purchases = round2(
    activeInv.filter((i) => i.docType === 'purchase').reduce((s, i) => s + i.grandTotal, 0) -
      activeInv.filter((i) => i.docType === 'debit_note').reduce((s, i) => s + i.grandTotal, 0)
  );
  const otherInc = round2(
    state.data.incomes.filter((inc) => !start || inDateRange(inc.date, start, end)).reduce((s, inc) => s + inc.amount, 0)
  );
  const expenses = round2(
    state.data.expenses.filter((e) => !start || inDateRange(e.date, start, end)).reduce((s, e) => s + e.totalAmount, 0)
  );
  const stmts = computeFinancialStatements(state.data, start, end);
  return {
    sales,
    purchases,
    revenue: round2(sales + otherInc),
    expenses,
    netProfit: stmts.pnl.netProfit,
  };
}

function renderDeltaText(current: number, previous: number, hasCompare: boolean, invertGood = false): string {
  if (!hasCompare) return '';
  if (previous === 0 && current === 0) return '<span class="text-[11px] text-[#86868B]">0% vs prior</span>';
  if (previous === 0) return '<span class="text-[11px] font-medium text-[#0071E3] dark:text-[#0A84FF]">New activity</span>';
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  const up = pct >= 0;
  const good = invertGood ? !up : up;
  const tone = good ? 'text-[#1D8F4E] dark:text-[#32D74B]' : 'text-[#D93025] dark:text-[#FF453A]';
  return `<span class="text-[11px] font-semibold tabular-nums ${tone}">${up ? '↑' : '↓'} ${Math.abs(pct).toFixed(1)}% vs prior</span>`;
}

export function renderDashboardView(container: HTMLElement): void {
  const biz = getActiveBusiness();
  if (!biz) return;

  if (state.dataLoading && state.data.invoices.length === 0 && state.data.products.length === 0) {
    container.innerHTML = `<div class="space-y-5">${renderSkeletonMetrics(4)}${renderSkeletonMetrics(4)}</div>`;
    return;
  }

  const m = computeDashboardMetrics(state.data);
  const win = getDateWindow(dashRange);
  const curPeriod = dashRange === 'all'
    ? { sales: m.totalSales, purchases: m.totalPurchases, revenue: m.totalIncome, expenses: m.totalExpenses, netProfit: m.netProfit }
    : calcPeriodTotals(win.start);
  const prevPeriod = win.prevStart ? calcPeriodTotals(win.prevStart, win.prevEnd) : null;
  const hasCompare = Boolean(prevPeriod);

  const isEmpty =
    state.data.invoices.length === 0 &&
    state.data.products.length === 0 &&
    state.data.parties.length === 0;

  // Compute real Payment Method Analytics (from receipts + upfront invoice payments)
  const payMethodMap = new Map<string, number>();
  for (const inv of state.data.invoices) {
    if (inv.status === 'cancelled' || inv.paidAmount <= 0) continue;
    if (win.start && !inDateRange(inv.date, win.start)) continue;
    const method = inv.paymentMethod || 'Cash';
    payMethodMap.set(method, round2((payMethodMap.get(method) || 0) + inv.paidAmount));
  }
  for (const pay of state.data.payments) {
    if (pay.status === 'reversed') continue;
    if (win.start && !inDateRange(pay.date, win.start)) continue;
    payMethodMap.set(pay.method, round2((payMethodMap.get(pay.method) || 0) + pay.amount));
  }
  const paymentSlices = Array.from(payMethodMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([label, value], i) => ({
      label,
      value,
      color: APPLE_CHART_PALETTE[i % APPLE_CHART_PALETTE.length],
    }));

  // Filtered expense breakdown
  const expCatMap = new Map<string, number>();
  for (const e of state.data.expenses) {
    if (win.start && !inDateRange(e.date, win.start)) continue;
    expCatMap.set(e.category, round2((expCatMap.get(e.category) || 0) + e.totalAmount));
  }
  const expenseSlices = Array.from(expCatMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([label, value], i) => ({
      label,
      value,
      color: APPLE_CHART_PALETTE[i % APPLE_CHART_PALETTE.length],
    }));

  // Top products by revenue
  const stmts = computeFinancialStatements(state.data, win.start);
  const topProducts = [...stmts.itemWiseProfit].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  const maxProdRev = Math.max(1, ...topProducts.map((p) => p.revenue));

  const primaryKpis = [
    {
      label: 'Total Sales',
      value: formatINR(curPeriod.sales),
      sub: `Today ${formatINR(m.todaySales)}`,
      delta: renderDeltaText(curPeriod.sales, prevPeriod?.sales || 0, hasCompare),
      accent: 'text-[#0071E3] dark:text-[#0A84FF]',
      route: 'billing' as const,
      iconName: 'billing',
    },
    {
      label: 'Total Revenue',
      value: formatINR(curPeriod.revenue),
      sub: `Gross Margin ${curPeriod.sales > 0 ? round2((m.grossProfit / Math.max(1, m.totalSales)) * 100) : 0}%`,
      delta: renderDeltaText(curPeriod.revenue, prevPeriod?.revenue || 0, hasCompare),
      accent: 'text-[#1D1D1F] dark:text-[#F5F5F7]',
      route: 'accounting' as const,
      iconName: 'trending_up',
    },
    {
      label: 'Net Profit',
      value: formatINR(curPeriod.netProfit),
      sub: `Expenses ${formatINR(curPeriod.expenses)}`,
      delta: renderDeltaText(curPeriod.netProfit, prevPeriod?.netProfit || 0, hasCompare),
      accent: curPeriod.netProfit >= 0 ? 'text-[#1D8F4E] dark:text-[#32D74B]' : 'text-[#D93025] dark:text-[#FF453A]',
      route: 'accounting' as const,
      iconName: 'reports',
    },
    {
      label: 'Total Purchases',
      value: formatINR(curPeriod.purchases),
      sub: `Today ${formatINR(m.todayPurchases)}`,
      delta: renderDeltaText(curPeriod.purchases, prevPeriod?.purchases || 0, hasCompare, true),
      accent: 'text-[#1D1D1F] dark:text-[#F5F5F7]',
      route: 'purchases' as const,
      iconName: 'purchases',
    },
  ];

  const liquidityKpis = [
    { label: 'Cash in Hand', value: formatINR(m.cashInHand), sub: 'Cash ledger balance', route: 'banking' as const, tone: 'text-[#1D1D1F] dark:text-[#F5F5F7]' },
    { label: 'Bank Balance', value: formatINR(m.bankBalance), sub: `${state.data.accounts.filter((a) => a.accountType === 'bank').length} bank accounts`, route: 'banking' as const, tone: 'text-[#1D1D1F] dark:text-[#F5F5F7]' },
    { label: 'Total Receivables', value: formatINR(m.totalReceivables), sub: 'To collect from customers', route: 'customers' as const, tone: 'text-[#0071E3] dark:text-[#0A84FF]' },
    { label: 'Total Payables', value: formatINR(m.totalPayables), sub: 'To pay to suppliers', route: 'suppliers' as const, tone: 'text-[#C97A00] dark:text-[#FFD60A]' },
    { label: 'Total Stock Value', value: formatINR(m.totalStockValue), sub: `Retail ${formatINR(m.totalStockRetailValue)}`, route: 'inventory' as const, tone: 'text-[#1D1D1F] dark:text-[#F5F5F7]' },
    { label: 'Total Expenses', value: formatINR(curPeriod.expenses), sub: `${state.data.expenses.length} vouchers logged`, route: 'expenses' as const, tone: 'text-[#D93025] dark:text-[#FF453A]' },
  ];

  container.innerHTML = `
    <div class="space-y-6">
      <!-- Page Header + Date Range Filter -->
      <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 class="font-display font-bold text-2xl sm:text-[28px] text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight leading-tight">
            ${escapeHtml(biz.tradeName || biz.name)}
          </h1>
          <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-1">
            Financial Overview · FY ${escapeHtml(biz.financialYear)}${biz.gstin ? ` · GSTIN ${escapeHtml(biz.gstin)}` : ''} · ${win.label}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          <div class="apple-segmented overflow-x-auto max-w-full">
            ${(
              [
                ['month', 'Month'],
                ['3m', '3M'],
                ['6m', '6M'],
                ['year', 'Year'],
                ['all', 'All Time'],
              ] as const
            )
              .map(
                ([k, lbl]) =>
                  `<button type="button" data-dash-range="${k}" class="apple-segmented-btn ${dashRange === k ? 'is-active' : ''}">${lbl}</button>`
              )
              .join('')}
          </div>
          <button type="button" id="dash-btn-new-sale" class="apple-btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
            ${icon('plus', 'w-3.5 h-3.5')}
            <span>New Invoice</span>
          </button>
          <button type="button" id="dash-btn-new-purchase" class="apple-btn-secondary px-3.5 py-2 text-xs whitespace-nowrap cursor-pointer">
            + Purchase
          </button>
        </div>
      </div>

      ${
        isEmpty
          ? `
        <div class="apple-card p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-[#0071E3]/25 bg-[#0071E3]/[0.04] dark:bg-[#0A84FF]/[0.08]">
          <div>
            <h2 class="font-display font-semibold text-base text-[#1D1D1F] dark:text-[#F5F5F7]">Welcome to your KhataFlow workspace</h2>
            <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-1">
              Start adding products, customers, and GST invoices — or load sample Indian shop data to explore analytics immediately.
            </p>
          </div>
          <button type="button" id="btn-seed-sample" class="apple-btn-primary px-4 py-2.5 text-xs whitespace-nowrap cursor-pointer shrink-0">
            Load Sample Shop Data
          </button>
        </div>
      `
          : ''
      }

      <!-- Primary 4 Floating Hero KPI Cards -->
      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        ${primaryKpis
          .map(
            (k) => `
          <button type="button" data-dash-nav="${k.route}" class="apple-card apple-card-hover text-left p-5 cursor-pointer group flex flex-col justify-between">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">${k.label}</span>
              <span class="w-8 h-8 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] text-[#6E6E73] dark:text-[#A1A1A6] group-hover:text-[#0071E3] dark:group-hover:text-[#0A84FF] flex items-center justify-center transition-colors">
                ${icon(k.iconName, 'w-4 h-4')}
              </span>
            </div>
            <div class="mt-3 font-display font-bold text-2xl sm:text-[26px] tracking-tight tabular-nums ${k.accent}">${k.value}</div>
            <div class="mt-2.5 flex items-center justify-between gap-2">
              <span class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6] truncate">${k.sub}</span>
              ${k.delta}
            </div>
          </button>
        `
          )
          .join('')}
      </div>

      <!-- Secondary 6 Financial Position Cards -->
      <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        ${liquidityKpis
          .map(
            (k) => `
          <button type="button" data-dash-nav="${k.route}" class="apple-card apple-card-hover text-left p-4 cursor-pointer">
            <div class="text-[11.5px] font-medium text-[#6E6E73] dark:text-[#A1A1A6] truncate">${k.label}</div>
            <div class="mt-1.5 font-display font-bold text-lg tabular-nums truncate ${k.tone}">${k.value}</div>
            <div class="mt-1 text-[11px] text-[#86868B] truncate">${k.sub}</div>
          </button>
        `
          )
          .join('')}
      </div>

      <!-- Main Analytics Grid: Interactive Trend/Bar Chart + Expense Donut -->
      <div class="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div class="xl:col-span-2 apple-card p-5 sm:p-6">
          <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 class="font-display font-semibold text-base text-[#1D1D1F] dark:text-[#F5F5F7]">
                ${dashTimeframe === 'monthly' ? 'Monthly Sales, Purchases & Profit Analytics' : 'Yearly Performance Overview'}
              </h2>
              <p class="text-xs text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Interactive chart — hover data points or click legend items to filter series</p>
            </div>
            <div class="flex items-center gap-2">
              <div class="apple-segmented">
                <button type="button" data-chart-tf="monthly" class="apple-segmented-btn !py-1 !px-2.5 !text-[11.5px] ${dashTimeframe === 'monthly' ? 'is-active' : ''}">Monthly</button>
                <button type="button" data-chart-tf="yearly" class="apple-segmented-btn !py-1 !px-2.5 !text-[11.5px] ${dashTimeframe === 'yearly' ? 'is-active' : ''}">Yearly</button>
              </div>
              <div class="apple-segmented">
                <button type="button" data-chart-mode="line" class="apple-segmented-btn !py-1 !px-2.5 !text-[11.5px] ${dashChartMode === 'line' ? 'is-active' : ''}">Trend</button>
                <button type="button" data-chart-mode="bar" class="apple-segmented-btn !py-1 !px-2.5 !text-[11.5px] ${dashChartMode === 'bar' ? 'is-active' : ''}">Bar</button>
              </div>
            </div>
          </div>
          <div id="dash-main-chart"></div>
        </div>

        <div class="apple-card p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div class="flex items-center justify-between mb-4">
              <div>
                <h2 class="font-display font-semibold text-base text-[#1D1D1F] dark:text-[#F5F5F7]">Expense Breakdown</h2>
                <p class="text-xs text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Operating spend by category</p>
              </div>
              <button type="button" data-dash-nav="expenses" class="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">View all</button>
            </div>
            <div id="dash-expense-donut"></div>
          </div>
          <div class="mt-5 pt-4 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between text-xs">
            <span class="text-[#6E6E73] dark:text-[#A1A1A6]">Period Expenses</span>
            <span class="font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">${formatINR(curPeriod.expenses)}</span>
          </div>
        </div>
      </div>

      <!-- Second Analytics Row: Payment Method Pie + Top Products Performance -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="apple-card p-5 sm:p-6">
          <div class="flex items-center justify-between mb-4">
            <div>
              <h2 class="font-display font-semibold text-base text-[#1D1D1F] dark:text-[#F5F5F7]">Payment Method Analytics</h2>
              <p class="text-xs text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Cash, UPI, Bank Transfer, Cheque &amp; Card share</p>
            </div>
            <button type="button" data-dash-nav="payments" class="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">Payments</button>
          </div>
          <div id="dash-payment-pie"></div>
        </div>

        <div class="apple-card p-5 sm:p-6">
          <div class="flex items-center justify-between mb-4">
            <div>
              <h2 class="font-display font-semibold text-base text-[#1D1D1F] dark:text-[#F5F5F7]">Top Product Performance</h2>
              <p class="text-xs text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Highest revenue items &amp; gross profit margins</p>
            </div>
            <button type="button" data-dash-nav="inventory" class="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">Inventory</button>
          </div>
          ${
            topProducts.length === 0
              ? `<div class="py-10 text-center text-xs text-[#6E6E73] dark:text-[#A1A1A6]">Record sales invoices to unlock product performance insights.</div>`
              : `<div class="space-y-3.5">
                  ${topProducts
                    .map((p) => {
                      const pct = Math.max(4, Math.round((p.revenue / maxProdRev) * 100));
                      return `
                        <div class="space-y-1.5">
                          <div class="flex items-center justify-between gap-3 text-xs">
                            <span class="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">${escapeHtml(p.name)}</span>
                            <span class="shrink-0 tabular-nums text-[#6E6E73] dark:text-[#A1A1A6]">
                              <strong class="text-[#1D1D1F] dark:text-[#F5F5F7]">${formatINR(p.revenue)}</strong> · ${p.qtySold} sold · <span class="${p.marginPct >= 0 ? 'text-[#1D8F4E] dark:text-[#32D74B]' : 'text-[#D93025]'}">${p.marginPct}%</span>
                            </span>
                          </div>
                          <div class="h-2 rounded-full bg-black/[0.05] dark:bg-white/[0.08] overflow-hidden">
                            <div class="h-full rounded-full bg-[#0071E3] dark:bg-[#0A84FF]" style="width:${pct}%"></div>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>
      </div>

      <!-- Operational Lists: Recent Invoices + Low Stock Alerts -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="apple-table-wrap">
          <div class="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
            <div>
              <h2 class="font-display font-semibold text-base text-[#1D1D1F] dark:text-[#F5F5F7]">Recent Invoices</h2>
              <p class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6]">Click any bill to preview QR &amp; print thermal/A4</p>
            </div>
            <button type="button" data-dash-nav="billing" class="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">View all</button>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-xs apple-table">
              <thead>
                <tr>
                  <th class="text-left px-5 py-2.5">Invoice</th>
                  <th class="text-left px-3 py-2.5">Party</th>
                  <th class="text-right px-3 py-2.5">Amount</th>
                  <th class="text-right px-5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody>
                ${
                  m.recentInvoices.length === 0
                    ? `<tr><td colspan="4" class="px-5 py-10 text-center text-[#6E6E73] dark:text-[#A1A1A6]">No invoices recorded yet.</td></tr>`
                    : m.recentInvoices
                        .map((inv) => {
                          const status =
                            inv.status === 'cancelled'
                              ? renderStatusText('Cancelled', 'muted')
                              : inv.balanceAmount <= 0.01
                              ? renderStatusText('Paid', 'green')
                              : renderStatusText(`Due ${formatINR(inv.balanceAmount, false)}`, 'amber');
                          return `
                          <tr data-open-inv="${inv.id}" class="cursor-pointer">
                            <td class="px-5 py-3">
                              <div class="font-semibold text-[#0071E3] dark:text-[#0A84FF] tabular-nums">${escapeHtml(inv.invoiceNumber)}</div>
                              <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">${formatDate(inv.date)} · ${escapeHtml(DOC_TYPE_LABELS[inv.docType])}</div>
                            </td>
                            <td class="px-3 py-3 text-[#1D1D1F] dark:text-[#F5F5F7] font-medium truncate max-w-[160px]">${escapeHtml(inv.partyName)}</td>
                            <td class="px-3 py-3 text-right font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">${formatINR(inv.grandTotal)}</td>
                            <td class="px-5 py-3 text-right whitespace-nowrap">${status}</td>
                          </tr>`;
                        })
                        .join('')
                }
              </tbody>
            </table>
          </div>
        </div>

        <div class="apple-card overflow-hidden flex flex-col">
          <div class="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
            <div>
              <h2 class="font-display font-semibold text-base text-[#1D1D1F] dark:text-[#F5F5F7]">Low Stock &amp; Reorder Alerts</h2>
              <p class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6]">${m.lowStockProducts.length} items at or below minimum stock</p>
            </div>
            <button type="button" data-dash-nav="inventory" class="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">Manage Stock</button>
          </div>
          <div class="divide-y divide-black/[0.05] dark:divide-white/[0.06] flex-1">
            ${
              m.lowStockProducts.length === 0
                ? `<div class="p-10 text-center text-xs text-[#6E6E73] dark:text-[#A1A1A6]">All tracked inventory levels are healthy.</div>`
                : m.lowStockProducts
                    .slice(0, 7)
                    .map(
                      (p) => `
                  <div class="px-5 py-3 flex items-center justify-between gap-3 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors">
                    <div class="min-w-0">
                      <div class="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">${escapeHtml(p.name)}</div>
                      <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">SKU ${escapeHtml(p.sku || '—')} · Min ${p.minStock} ${escapeHtml(p.unit)}</div>
                    </div>
                    <div class="text-right shrink-0">
                      <div class="text-xs font-bold tabular-nums ${p.currentStock <= 0 ? 'text-[#D93025] dark:text-[#FF453A]' : 'text-[#C97A00] dark:text-[#FFD60A]'}">
                        ${p.currentStock} ${escapeHtml(p.unit)}
                      </div>
                      <div class="text-[10.5px] text-[#86868B]">${p.currentStock <= 0 ? 'Out of stock' : 'Low stock'}</div>
                    </div>
                  </div>`
                    )
                    .join('')
            }
          </div>
        </div>
      </div>

      <!-- Pending Payments & Recent Transactions -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="apple-card overflow-hidden">
          <div class="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
            <div>
              <h2 class="font-display font-semibold text-base text-[#1D1D1F] dark:text-[#F5F5F7]">Outstanding Payments</h2>
              <p class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6]">${m.pendingInvoices.length} unpaid or partially paid bills</p>
            </div>
            <button type="button" data-dash-nav="payments" class="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">Settle</button>
          </div>
          <div class="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
            ${
              m.pendingInvoices.length === 0
                ? `<div class="p-10 text-center text-xs text-[#6E6E73] dark:text-[#A1A1A6]">No pending invoice dues.</div>`
                : m.pendingInvoices
                    .slice(0, 6)
                    .map(
                      (inv) => `
                  <button type="button" data-open-inv="${inv.id}" class="w-full text-left px-5 py-3 flex items-center justify-between gap-3 hover:bg-black/[0.025] dark:hover:bg-white/[0.04] transition-colors cursor-pointer">
                    <div class="min-w-0">
                      <div class="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">${escapeHtml(inv.partyName)}</div>
                      <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6] tabular-nums">${escapeHtml(inv.invoiceNumber)} · ${formatDate(inv.date)}${inv.dueDate ? ` · Due ${formatDate(inv.dueDate)}` : ''}</div>
                    </div>
                    <div class="text-right shrink-0">
                      <div class="text-xs font-bold tabular-nums ${inv.docType === 'purchase' ? 'text-[#C97A00] dark:text-[#FFD60A]' : 'text-[#0071E3] dark:text-[#0A84FF]'}">${formatINR(inv.balanceAmount)}</div>
                      <div class="text-[10.5px] text-[#86868B]">${inv.docType === 'purchase' ? 'Payable' : 'Receivable'}</div>
                    </div>
                  </button>`
                    )
                    .join('')
            }
          </div>
        </div>

        <div class="apple-card overflow-hidden">
          <div class="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
            <div>
              <h2 class="font-display font-semibold text-base text-[#1D1D1F] dark:text-[#F5F5F7]">Recent Transactions</h2>
              <p class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6]">Latest sales, purchases, payments &amp; expenses</p>
            </div>
            <button type="button" data-dash-nav="accounting" class="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">Day Book</button>
          </div>
          <div class="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
            ${
              m.recentTransactions.length === 0
                ? `<div class="p-10 text-center text-xs text-[#6E6E73] dark:text-[#A1A1A6]">No transactions recorded yet.</div>`
                : m.recentTransactions
                    .slice(0, 6)
                    .map(
                      (t) => `
                  <div class="px-5 py-3 flex items-center justify-between gap-3">
                    <div class="min-w-0">
                      <div class="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">${escapeHtml(t.party)}</div>
                      <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">${escapeHtml(t.type)} · ${escapeHtml(t.ref)} · ${formatDate(t.date)}</div>
                    </div>
                    <span class="text-xs font-bold tabular-nums shrink-0 ${t.direction === 'in' ? 'text-[#1D8F4E] dark:text-[#32D74B]' : 'text-[#D93025] dark:text-[#FF453A]'}">
                      ${t.direction === 'in' ? '+' : '-'}${formatINR(t.amount)}
                    </span>
                  </div>`
                    )
                    .join('')
            }
          </div>
        </div>
      </div>
    </div>
  `;

  // Mount Interactive SVG Charts
  const mainChartEl = container.querySelector('#dash-main-chart') as HTMLElement;
  const chartPoints =
    dashTimeframe === 'monthly'
      ? m.monthlySeries.map((s) => ({ label: s.label, values: [s.sales, s.purchases, s.profit] }))
      : m.yearlySeries.map((y) => ({ label: y.year, values: [y.sales, y.purchases, y.profit] }));

  const chartSeries = [
    { name: 'Sales', color: '#0071E3' },
    { name: 'Purchases', color: '#8E8E93' },
    { name: 'Net Profit', color: '#34C759' },
  ];

  if (dashChartMode === 'line') {
    mountInteractiveLineChart(mainChartEl, chartPoints, chartSeries, 248);
  } else {
    mountInteractiveBarChart(mainChartEl, chartPoints, chartSeries, 248);
  }

  mountInteractiveDonutChart(container.querySelector('#dash-expense-donut') as HTMLElement, expenseSlices, {
    centerLabel: 'Expenses',
    emptyText: 'No operating expenses logged in this period.',
  });

  mountInteractiveDonutChart(container.querySelector('#dash-payment-pie') as HTMLElement, paymentSlices, {
    centerLabel: 'Collected',
    isPie: false,
    emptyText: 'Record paid invoices or receipts to view payment mode analytics.',
  });

  // Wire Controls
  container.querySelectorAll<HTMLButtonElement>('[data-dash-range]').forEach((btn) => {
    btn.onclick = () => {
      dashRange = btn.dataset.dashRange as DashRange;
      renderDashboardView(container);
    };
  });
  container.querySelectorAll<HTMLButtonElement>('[data-chart-mode]').forEach((btn) => {
    btn.onclick = () => {
      dashChartMode = btn.dataset.chartMode as 'line' | 'bar';
      renderDashboardView(container);
    };
  });
  container.querySelectorAll<HTMLButtonElement>('[data-chart-tf]').forEach((btn) => {
    btn.onclick = () => {
      dashTimeframe = btn.dataset.chartTf as 'monthly' | 'yearly';
      renderDashboardView(container);
    };
  });

  container.querySelectorAll<HTMLElement>('[data-dash-nav]').forEach((el) => {
    el.onclick = () => navigate(el.dataset.dashNav as Parameters<typeof navigate>[0]);
  });

  container.querySelectorAll<HTMLElement>('[data-open-inv]').forEach((el) => {
    el.onclick = () => {
      const inv = state.data.invoices.find((i) => i.id === el.dataset.openInv);
      if (inv) openInvoicePreviewModal(inv);
    };
  });

  (container.querySelector('#dash-btn-new-sale') as HTMLButtonElement).onclick = () => openInvoiceBuilderModal('sale_gst');
  (container.querySelector('#dash-btn-new-purchase') as HTMLButtonElement).onclick = () => openInvoiceBuilderModal('purchase');

  const seedBtn = container.querySelector('#btn-seed-sample') as HTMLButtonElement | null;
  if (seedBtn) {
    seedBtn.onclick = async () => {
      if (!state.user) return;
      seedBtn.disabled = true;
      seedBtn.textContent = 'Loading sample data...';
      try {
        await seedSampleBusinessData(state.user.uid, biz, state.data);
        showToast('Sample Indian shop catalog, parties, and GST bills loaded!');
      } catch (err) {
        seedBtn.disabled = false;
        seedBtn.textContent = 'Load Sample Shop Data';
        showToast(err instanceof Error ? err.message : 'Failed to load sample data', 'error');
      }
    };
  }
}
