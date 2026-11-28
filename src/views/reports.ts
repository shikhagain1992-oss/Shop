import { getActiveBusiness, showToast, state } from '../store';
import {
  computeFinancialStatements,
  computeGstReports,
  computePartyLedger,
  inDateRange,
  isSaleDoc,
} from '../utils/accounting';
import {
  buildTallyXml,
  downloadFile,
  escapeHtml,
  exportRowsToCsv,
  exportRowsToExcel,
  formatDate,
  formatINR,
  printHtmlDocument,
  round2,
  todayISO,
} from '../utils/format';

type ReportId =
  | 'sales'
  | 'purchase'
  | 'daybook'
  | 'pnl'
  | 'balance_sheet'
  | 'cashflow'
  | 'party_statement'
  | 'stock_summary'
  | 'low_stock'
  | 'item_profit'
  | 'gst_report'
  | 'expense'
  | 'tax_report'
  | 'discount_report'
  | 'bank_statement'
  | 'order_report'
  | 'income_report'
  | 'trial_balance';

const REPORT_LIST: { id: ReportId; label: string; group: string }[] = [
  { id: 'sales', label: '1. Sales Report', group: 'Trading' },
  { id: 'purchase', label: '2. Purchase Report', group: 'Trading' },
  { id: 'daybook', label: '3. Day Book', group: 'Accounting' },
  { id: 'pnl', label: '4. Profit & Loss Report', group: 'Accounting' },
  { id: 'balance_sheet', label: '5. Balance Sheet', group: 'Accounting' },
  { id: 'cashflow', label: '6. Cash Flow Report', group: 'Accounting' },
  { id: 'party_statement', label: '7. Party Statement', group: 'Parties' },
  { id: 'stock_summary', label: '8. Stock Summary', group: 'Inventory' },
  { id: 'low_stock', label: '9. Low Stock Report', group: 'Inventory' },
  { id: 'item_profit', label: '10. Item-wise Profit', group: 'Inventory' },
  { id: 'gst_report', label: '11. GST Summary Report', group: 'Tax' },
  { id: 'expense', label: '12. Expense Report', group: 'Expenses' },
  { id: 'tax_report', label: '13. Tax Breakdown Report', group: 'Tax' },
  { id: 'discount_report', label: '14. Discount Report', group: 'Trading' },
  { id: 'bank_statement', label: '15. Bank Statement', group: 'Banking' },
  { id: 'order_report', label: '16. Order Report', group: 'Operations' },
  { id: 'income_report', label: '17. Other Income Report', group: 'Expenses' },
  { id: 'trial_balance', label: '18. Trial Balance', group: 'Accounting' },
];

export function renderReportsView(container: HTMLElement): void {
  const biz = getActiveBusiness();
  if (!biz) return;

  let activeReport: ReportId = 'sales';
  let preset: 'all' | 'today' | 'week' | 'month' | 'year' | 'custom' = 'all';
  let startDate = '';
  let endDate = '';
  let selectedPartyId = state.data.parties[0]?.id || '';
  let selectedAccountId = 'all';

  const applyPreset = (p: typeof preset) => {
    preset = p;
    const now = new Date();
    const today = todayISO();
    if (p === 'all') {
      startDate = '';
      endDate = '';
    } else if (p === 'today') {
      startDate = today;
      endDate = today;
    } else if (p === 'week') {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      startDate = d.toISOString().slice(0, 10);
      endDate = today;
    } else if (p === 'month') {
      startDate = `${today.slice(0, 7)}-01`;
      endDate = today;
    } else if (p === 'year') {
      startDate = `${now.getFullYear()}-01-01`;
      endDate = today;
    }
  };

  const buildReportData = (): { title: string; headers: string[]; rows: (string | number)[][]; summary?: string } => {
    const s = startDate || undefined;
    const e = endDate || undefined;
    const stmts = computeFinancialStatements(state.data, s, e);
    const gst = computeGstReports(state.data, s, e);
    const activeInv = state.data.invoices.filter((i) => i.status !== 'cancelled' && inDateRange(i.date, s, e));

    switch (activeReport) {
      case 'sales': {
        const list = activeInv.filter((i) => isSaleDoc(i.docType));
        const tot = round2(list.reduce((sum, i) => sum + i.grandTotal, 0));
        return {
          title: 'Sales Report',
          summary: `${list.length} invoices · Total Sales: ${formatINR(tot)}`,
          headers: ['Date', 'Invoice #', 'Party', 'Taxable', 'GST', 'Grand Total', 'Paid', 'Balance'],
          rows: list.map((i) => [formatDate(i.date), i.invoiceNumber, i.partyName, round2(i.taxableAmount || 0), round2(i.taxTotal || 0), round2(i.grandTotal), round2(i.paidAmount), round2(i.balanceAmount)]),
        };
      }
      case 'purchase': {
        const list = activeInv.filter((i) => i.docType === 'purchase');
        const tot = round2(list.reduce((sum, i) => sum + i.grandTotal, 0));
        return {
          title: 'Purchase Report',
          summary: `${list.length} purchase bills · Total Purchases: ${formatINR(tot)}`,
          headers: ['Date', 'Bill #', 'Supplier', 'Taxable', 'Input GST', 'Grand Total', 'Paid', 'Balance'],
          rows: list.map((i) => [formatDate(i.date), i.invoiceNumber, i.partyName, round2(i.taxableAmount || 0), round2(i.taxTotal || 0), round2(i.grandTotal), round2(i.paidAmount), round2(i.balanceAmount)]),
        };
      }
      case 'daybook': {
        const list = state.data.ledgerEntries.filter((l) => inDateRange(l.date, s, e)).sort((a, b) => b.date.localeCompare(a.date));
        return {
          title: 'Day Book',
          summary: `${list.length} ledger postings`,
          headers: ['Date', 'Voucher', 'Number', 'Account Head', 'Narration', 'Debit', 'Credit'],
          rows: list.map((l) => [formatDate(l.date), l.voucherType, l.voucherNumber || '—', l.accountHead, l.narration || '', round2(l.debit), round2(l.credit)]),
        };
      }
      case 'pnl':
        return {
          title: 'Profit & Loss Report',
          summary: `Gross Profit: ${formatINR(stmts.pnl.grossProfit)} · Net Profit: ${formatINR(stmts.pnl.netProfit)}`,
          headers: ['Particulars', 'Category', 'Amount (₹)'],
          rows: [
            ['Gross Sales Revenue (Ex-GST)', 'Income', stmts.pnl.salesRevenue],
            ['Less: Sales Returns', 'Income', -stmts.pnl.salesReturns],
            ['Net Sales', 'Subtotal', stmts.pnl.netSales],
            ['Less: Cost of Goods Sold (COGS)', 'Direct Cost', -stmts.pnl.cogs],
            ['Gross Profit', 'Subtotal', stmts.pnl.grossProfit],
            ['Add: Other Business Income', 'Income', stmts.pnl.otherIncome],
            ...stmts.pnl.expensesByCategory.map((ex) => [ex.category, 'Operating Expense', -ex.amount]),
            ['Net Profit / (Loss)', 'Bottom Line', stmts.pnl.netProfit],
          ],
        };
      case 'balance_sheet':
        return {
          title: 'Balance Sheet',
          summary: `Total Assets: ${formatINR(stmts.balanceSheet.totalAssets)}`,
          headers: ['Section', 'Account Head', 'Amount (₹)'],
          rows: [
            ...stmts.balanceSheet.assets.map((a) => ['Asset', a.label, a.amount]),
            ['TOTAL', 'Total Assets', stmts.balanceSheet.totalAssets],
            ...stmts.balanceSheet.liabilities.map((l) => ['Liability', l.label, l.amount]),
            ...stmts.balanceSheet.equity.map((eq) => ['Equity', eq.label, eq.amount]),
            ['TOTAL', 'Total Liabilities + Equity', round2(stmts.balanceSheet.totalLiabilities + stmts.balanceSheet.totalEquity)],
          ],
        };
      case 'cashflow':
        return {
          title: 'Cash Flow Report',
          summary: `Closing Cash & Bank: ${formatINR(stmts.cashFlow.closingCashAndBank)}`,
          headers: ['Cash Flow Line Item', 'Amount (₹)'],
          rows: [
            ['Cash Received from Sales', stmts.cashFlow.cashFromSales],
            ['Customer Payment Receipts (Payment-In)', stmts.cashFlow.cashFromReceipts],
            ['Other Business Income', stmts.cashFlow.cashFromOtherIncome],
            ['Cash Paid for Purchases', -stmts.cashFlow.cashToPurchases],
            ['Supplier Payments (Payment-Out)', -stmts.cashFlow.cashToPaymentsOut],
            ['Operating Expenses Paid', -stmts.cashFlow.cashToExpenses],
            ['Net Operating Cash Flow', stmts.cashFlow.netOperatingCashFlow],
            ['Bank / Capital Deposits', stmts.cashFlow.bankDeposits],
            ['Withdrawals / Loan Payments', -stmts.cashFlow.bankWithdrawals],
            ['Closing Cash & Bank Balance', stmts.cashFlow.closingCashAndBank],
          ],
        };
      case 'party_statement': {
        const party = state.data.parties.find((p) => p.id === selectedPartyId);
        const rows = party ? computePartyLedger(state.data, party.id) : [];
        return {
          title: `Party Statement${party ? ` — ${party.name}` : ''}`,
          summary: party ? `Closing Balance: ${formatINR(Math.abs(party.currentBalance))} ${party.currentBalance >= 0 ? 'Dr' : 'Cr'}` : 'Select a party',
          headers: ['Date', 'Voucher', 'Ref #', 'Narration', 'Debit', 'Credit', 'Running Balance'],
          rows: rows.map((r) => [r.date, r.voucherType, r.refNumber, r.narration, r.debit, r.credit, r.runningBalance]),
        };
      }
      case 'stock_summary': {
        const prods = state.data.products.filter((p) => p.itemType !== 'service');
        const totVal = round2(prods.reduce((sum, p) => sum + Math.max(0, p.currentStock) * p.purchasePrice, 0));
        return {
          title: 'Stock Summary Report',
          summary: `${prods.length} products · Total Valuation: ${formatINR(totVal)}`,
          headers: ['Product', 'SKU', 'Category', 'Qty', 'Unit', 'Purchase Rate', 'Selling Rate', 'Stock Value'],
          rows: prods.map((p) => [p.name, p.sku || '—', p.category || 'General', p.currentStock, p.unit, p.purchasePrice, p.sellingPrice, round2(Math.max(0, p.currentStock) * p.purchasePrice)]),
        };
      }
      case 'low_stock': {
        const low = state.data.products.filter((p) => p.itemType !== 'service' && p.currentStock <= p.minStock);
        return {
          title: 'Low Stock Alert Report',
          summary: `${low.length} items at or below minimum stock`,
          headers: ['Product', 'SKU', 'Current Stock', 'Min Stock', 'Shortfall', 'Unit', 'Location'],
          rows: low.map((p) => [p.name, p.sku || '—', p.currentStock, p.minStock, round2(Math.max(0, p.minStock - p.currentStock)), p.unit, p.location || 'Main Shop']),
        };
      }
      case 'item_profit':
        return {
          title: 'Item-wise Profit Report',
          summary: `${stmts.itemWiseProfit.length} items sold`,
          headers: ['Product', 'SKU', 'Qty Sold', 'Net Revenue', 'Cost (COGS)', 'Gross Profit', 'Margin %'],
          rows: stmts.itemWiseProfit.map((r) => [r.name, r.sku, r.qtySold, r.revenue, r.cost, r.profit, `${r.marginPct}%`]),
        };
      case 'gst_report':
        return {
          title: 'GST Summary Report',
          summary: `Output Tax: ${formatINR(gst.outwardTotalTax)} · ITC: ${formatINR(gst.inwardTotalItc)} · Net Payable: ${formatINR(gst.netGstPayable)}`,
          headers: ['HSN/SAC', 'Description', 'Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax'],
          rows: gst.hsnSummary.map((h) => [h.hsn, h.description, h.qty, h.taxable, h.cgst, h.sgst, h.igst, h.totalTax]),
        };
      case 'expense': {
        const list = state.data.expenses.filter((ex) => inDateRange(ex.date, s, e)).sort((a, b) => b.date.localeCompare(a.date));
        const tot = round2(list.reduce((sum, ex) => sum + ex.totalAmount, 0));
        return {
          title: 'Expense Report',
          summary: `${list.length} expenses · Total: ${formatINR(tot)}`,
          headers: ['Date', 'Category', 'Description', 'Mode', 'Base Amount', 'GST', 'Total'],
          rows: list.map((ex) => [formatDate(ex.date), ex.category, ex.description, ex.paymentMethod, ex.amount, ex.gstAmount || 0, ex.totalAmount]),
        };
      }
      case 'tax_report': {
        const list = activeInv.filter((i) => (i.taxTotal || 0) > 0);
        return {
          title: 'Tax Breakdown Report',
          summary: `${list.length} taxed documents`,
          headers: ['Date', 'Doc #', 'Type', 'Party', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total Tax'],
          rows: list.map((i) => [formatDate(i.date), i.invoiceNumber, i.docType, i.partyName, round2(i.taxableAmount || 0), round2(i.cgstTotal || 0), round2(i.sgstTotal || 0), round2(i.igstTotal || 0), round2(i.taxTotal || 0)]),
        };
      }
      case 'discount_report': {
        const list = activeInv.filter((i) => (i.discountTotal || 0) > 0);
        const totDisc = round2(list.reduce((sum, i) => sum + (i.discountTotal || 0), 0));
        return {
          title: 'Discount Report',
          summary: `Total Discounts Given/Received: ${formatINR(totDisc)}`,
          headers: ['Date', 'Invoice #', 'Party', 'Subtotal', 'Discount Allowed', 'Grand Total'],
          rows: list.map((i) => [formatDate(i.date), i.invoiceNumber, i.partyName, round2(i.subtotal || 0), round2(i.discountTotal || 0), round2(i.grandTotal)]),
        };
      }
      case 'bank_statement': {
        const list = state.data.bankTransactions
          .filter((t) => inDateRange(t.date, s, e))
          .filter((t) => (selectedAccountId === 'all' ? true : t.accountId === selectedAccountId || t.toAccountId === selectedAccountId))
          .sort((a, b) => b.date.localeCompare(a.date));
        return {
          title: 'Bank & Cash Statement',
          summary: `${list.length} transactions`,
          headers: ['Date', 'Account', 'Type', 'Cheque #', 'Description', 'Amount (₹)'],
          rows: list.map((t) => [formatDate(t.date), t.accountName, t.txType.toUpperCase(), t.chequeNumber || '—', t.description || '', round2(t.amount)]),
        };
      }
      case 'order_report': {
        const orders = state.data.invoices.filter((i) => (i.docType === 'sales_order' || i.docType === 'purchase_order') && inDateRange(i.date, s, e));
        return {
          title: 'Sales & Purchase Orders Report',
          summary: `${orders.length} orders`,
          headers: ['Date', 'Order #', 'Type', 'Party', 'Due Date', 'Status', 'Total (₹)'],
          rows: orders.map((o) => [formatDate(o.date), o.invoiceNumber, o.docType === 'sales_order' ? 'Sales Order' : 'Purchase Order', o.partyName, formatDate(o.dueDate), o.status.toUpperCase(), round2(o.grandTotal)]),
        };
      }
      case 'income_report': {
        const list = state.data.incomes.filter((inc) => inDateRange(inc.date, s, e)).sort((a, b) => b.date.localeCompare(a.date));
        const tot = round2(list.reduce((sum, inc) => sum + inc.amount, 0));
        return {
          title: 'Other Income Report',
          summary: `${list.length} records · Total: ${formatINR(tot)}`,
          headers: ['Date', 'Category', 'Description', 'Method', 'Amount (₹)'],
          rows: list.map((inc) => [formatDate(inc.date), inc.category, inc.description, inc.paymentMethod, round2(inc.amount)]),
        };
      }
      case 'trial_balance':
        return {
          title: 'Trial Balance',
          summary: `Total Debit: ${formatINR(stmts.totalTrialDebit)} · Total Credit: ${formatINR(stmts.totalTrialCredit)}`,
          headers: ['Account Head', 'Group', 'Debit (₹)', 'Credit (₹)', 'Net Balance (₹)'],
          rows: stmts.trialBalance.map((t) => [t.accountHead, t.accountGroup, t.debit, t.credit, t.netBalance]),
        };
    }
  };

  const draw = () => {
    const rep = buildReportData();

    container.innerHTML = `
      <div class="space-y-6 animate-fade-in">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 class="font-display font-semibold text-2xl sm:text-[28px] tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">Business Reports</h1>
            <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">All 18 live reports with Daily/Weekly/Monthly/Yearly filters, Excel, CSV, PDF &amp; Tally XML export</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="rep-tally" class="apple-btn-secondary px-3 py-1.5 text-xs cursor-pointer whitespace-nowrap">Tally XML</button>
            <button type="button" id="rep-excel" class="apple-btn-secondary px-3 py-1.5 text-xs cursor-pointer whitespace-nowrap">Export Excel</button>
            <button type="button" id="rep-csv" class="apple-btn-secondary px-3 py-1.5 text-xs cursor-pointer whitespace-nowrap">Export CSV</button>
            <button type="button" id="rep-print" class="apple-btn-primary px-4 py-1.5 text-xs cursor-pointer whitespace-nowrap">Print / PDF</button>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-4 gap-5">
          <!-- Report Selector Rail -->
          <div class="apple-card p-2 space-y-0.5 h-fit">
            ${REPORT_LIST.map(
              (r) => `
              <button type="button" data-rep-id="${r.id}" class="w-full text-left px-3 py-2 rounded-[10px] text-[12.5px] transition-colors cursor-pointer ${
                activeReport === r.id
                  ? 'bg-[#0071E3]/10 dark:bg-[#0A84FF]/18 text-[#0071E3] dark:text-[#0A84FF] font-semibold'
                  : 'text-[#515154] dark:text-[#C7C7CC] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] font-medium'
              }">
                ${r.label}
              </button>`
            ).join('')}
          </div>

          <!-- Active Report Viewport -->
          <div class="lg:col-span-3 space-y-4">
            <div class="apple-card p-4 flex flex-wrap items-center justify-between gap-3">
              <div class="apple-segmented">
                ${(
                  [
                    ['all', 'All Time'],
                    ['today', 'Daily'],
                    ['week', 'Weekly'],
                    ['month', 'Monthly'],
                    ['year', 'Yearly'],
                  ] as const
                )
                  .map(
                    ([k, lbl]) =>
                      `<button type="button" data-preset="${k}" class="cursor-pointer ${preset === k ? 'active' : ''}">${lbl}</button>`
                  )
                  .join('')}
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <input id="rep-start" type="date" value="${escapeHtml(startDate)}" class="apple-input px-2.5 py-1.5 text-xs tabular-nums" />
                <span class="text-xs text-[#86868B]">to</span>
                <input id="rep-end" type="date" value="${escapeHtml(endDate)}" class="apple-input px-2.5 py-1.5 text-xs tabular-nums" />
                ${
                  activeReport === 'party_statement'
                    ? `<select id="rep-party" class="apple-input px-2.5 py-1.5 text-xs">
                        ${state.data.parties.map((p) => `<option value="${p.id}" ${p.id === selectedPartyId ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
                      </select>`
                    : ''
                }
                ${
                  activeReport === 'bank_statement'
                    ? `<select id="rep-account" class="apple-input px-2.5 py-1.5 text-xs">
                        <option value="all">All Accounts</option>
                        ${state.data.accounts.map((a) => `<option value="${a.id}" ${a.id === selectedAccountId ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}
                      </select>`
                    : ''
                }
              </div>
            </div>

            <div class="apple-table-wrap">
              <div class="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 class="font-display font-semibold text-base text-[#1D1D1F] dark:text-[#F5F5F7]">${escapeHtml(rep.title)}</h2>
                  ${rep.summary ? `<div class="text-xs text-[#6E6E73] dark:text-[#A1A1A6] tabular-nums mt-0.5">${escapeHtml(rep.summary)}</div>` : ''}
                </div>
                <span class="text-xs text-[#86868B] tabular-nums">${rep.rows.length} rows</span>
              </div>
              <div class="overflow-x-auto">
                <table class="apple-table">
                  <thead>
                    <tr>
                      ${rep.headers.map((h, i) => `<th class="${i >= rep.headers.length - 3 && typeof rep.rows[0]?.[i] === 'number' ? 'text-right' : 'text-left'} whitespace-nowrap">${escapeHtml(h)}</th>`).join('')}
                    </tr>
                  </thead>
                  <tbody>
                    ${
                      rep.rows.length === 0
                        ? `<tr><td colspan="${rep.headers.length}" class="px-4 py-12 text-center text-xs text-[#6E6E73] dark:text-[#A1A1A6]">No data available for the selected report &amp; date range.</td></tr>`
                        : rep.rows
                            .map(
                              (row) => `
                          <tr>
                            ${row
                              .map((cell) =>
                                typeof cell === 'number'
                                  ? `<td class="text-right tabular-nums whitespace-nowrap font-medium">${formatINR(cell)}</td>`
                                  : `<td>${escapeHtml(cell)}</td>`
                              )
                              .join('')}
                          </tr>`
                            )
                            .join('')
                    }
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll<HTMLButtonElement>('[data-rep-id]').forEach((b) => {
      b.onclick = () => { activeReport = b.dataset.repId as ReportId; draw(); };
    });
    container.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) => {
      b.onclick = () => { applyPreset(b.dataset.preset as typeof preset); draw(); };
    });
    (container.querySelector('#rep-start') as HTMLInputElement).onchange = (e) => { preset = 'custom'; startDate = (e.target as HTMLInputElement).value; draw(); };
    (container.querySelector('#rep-end') as HTMLInputElement).onchange = (e) => { preset = 'custom'; endDate = (e.target as HTMLInputElement).value; draw(); };
    const pSel = container.querySelector('#rep-party') as HTMLSelectElement | null;
    if (pSel) pSel.onchange = () => { selectedPartyId = pSel.value; draw(); };
    const aSel = container.querySelector('#rep-account') as HTMLSelectElement | null;
    if (aSel) aSel.onchange = () => { selectedAccountId = aSel.value; draw(); };

    (container.querySelector('#rep-csv') as HTMLButtonElement).onclick = () => {
      exportRowsToCsv(`${rep.title.replace(/\s+/g, '_')}.csv`, rep.headers, rep.rows);
      showToast('CSV exported.');
    };
    (container.querySelector('#rep-excel') as HTMLButtonElement).onclick = () => {
      exportRowsToExcel(`${rep.title.replace(/\s+/g, '_')}.xls`, `${biz.name} — ${rep.title}`, rep.headers, rep.rows);
      showToast('Excel report downloaded.');
    };
    (container.querySelector('#rep-tally') as HTMLButtonElement).onclick = () => {
      const xml = buildTallyXml(biz, state.data.parties, state.data.products, state.data.invoices, state.data.payments, state.data.expenses, state.data.incomes);
      downloadFile(`Tally_Export_${biz.name.replace(/\s+/g, '_')}.xml`, xml, 'application/xml');
      showToast('Tally Prime / ERP 9 XML exported!');
    };
    (container.querySelector('#rep-print') as HTMLButtonElement).onclick = () => {
      const html = `
        <h2>${escapeHtml(biz.name)} — ${escapeHtml(rep.title)}</h2>
        ${rep.summary ? `<p class="muted">${escapeHtml(rep.summary)}</p>` : ''}
        <table>
          <thead><tr>${rep.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
          <tbody>${rep.rows.map((r) => `<tr>${r.map((c) => `<td>${typeof c === 'number' ? formatINR(c) : escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      `;
      printHtmlDocument(rep.title, html, false);
    };
  };

  draw();
}
