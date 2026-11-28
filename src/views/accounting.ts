import { getActiveBusiness, state } from '../store';
import { computeFinancialStatements, inDateRange } from '../utils/accounting';
import {
  escapeHtml,
  exportRowsToCsv,
  formatDate,
  formatINR,
  printHtmlDocument,
  round2,
} from '../utils/format';

export function renderAccountingView(container: HTMLElement): void {
  const biz = getActiveBusiness();
  if (!biz) return;

  type AccTab = 'daybook' | 'cashbook' | 'ledger' | 'trial' | 'pnl' | 'balance_sheet' | 'cashflow';
  const subMap: Record<string, AccTab> = {
    pnl: 'pnl',
    bs: 'balance_sheet',
    balance_sheet: 'balance_sheet',
    trial: 'trial',
    cashflow: 'cashflow',
    daybook: 'daybook',
    cashbook: 'cashbook',
    ledger: 'ledger',
  };
  let tab: AccTab = subMap[state.subTab] || 'pnl';
  let startDate = '';
  let endDate = '';
  let ledgerHeadFilter = 'all';

  const draw = () => {
    const stmts = computeFinancialStatements(state.data, startDate || undefined, endDate || undefined);
    const ledgerEntries = state.data.ledgerEntries
      .filter((l) => inDateRange(l.date, startDate || undefined, endDate || undefined))
      .sort((a, b) => b.date.localeCompare(a.date));

    const cashAccounts = new Set(state.data.accounts.filter((a) => a.accountType === 'cash').map((a) => a.name));
    const cashBookRows = ledgerEntries.filter((l) => cashAccounts.has(l.accountHead) || l.accountHead.toLowerCase().includes('cash'));
    const ledgerHeads = Array.from(new Set(ledgerEntries.map((l) => l.accountHead))).sort();
    const filteredLedger = ledgerHeadFilter === 'all' ? ledgerEntries : ledgerEntries.filter((l) => l.accountHead === ledgerHeadFilter);

    const isBalanced = Math.abs(stmts.totalTrialDebit - stmts.totalTrialCredit) < 0.05;

    container.innerHTML = `
      <div class="space-y-6 animate-fade-in">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 class="font-display font-semibold text-2xl sm:text-[28px] tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">Accounting</h1>
            <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Profit &amp; Loss, Balance Sheet, Trial Balance, General Ledger, Cash Book, Day Book &amp; Cash Flow</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <input id="acc-start" type="date" value="${escapeHtml(startDate)}" class="apple-input px-2.5 py-1.5 text-xs tabular-nums" title="Start Date" />
            <span class="text-xs text-[#86868B]">to</span>
            <input id="acc-end" type="date" value="${escapeHtml(endDate)}" class="apple-input px-2.5 py-1.5 text-xs tabular-nums" title="End Date" />
            ${startDate || endDate ? `<button type="button" id="acc-clear-dates" class="apple-btn-secondary px-2.5 py-1.5 text-xs cursor-pointer">Reset</button>` : ''}
            <button type="button" id="acc-print" class="apple-btn-primary px-4 py-2 text-[13px] cursor-pointer">Print Statement</button>
          </div>
        </div>

        <div class="apple-segmented overflow-x-auto max-w-full">
          ${(
            [
              ['pnl', 'Profit & Loss'],
              ['balance_sheet', 'Balance Sheet'],
              ['trial', 'Trial Balance'],
              ['cashflow', 'Cash Flow'],
              ['daybook', 'Day Book'],
              ['cashbook', 'Cash Book'],
              ['ledger', 'General Ledger'],
            ] as const
          )
            .map(
              ([k, lbl]) =>
                `<button type="button" data-acc-tab="${k}" class="cursor-pointer whitespace-nowrap ${tab === k ? 'active' : ''}">${lbl}</button>`
            )
            .join('')}
        </div>

        <div id="acc-print-area">
          ${
            tab === 'pnl'
              ? `
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <h2 class="font-display font-bold text-base text-slate-900 dark:text-slate-100 pb-2 border-b border-slate-200 dark:border-slate-800">Trading &amp; Income Summary</h2>
                <div class="flex justify-between text-sm"><span>Gross Sales Revenue (Ex-GST)</span><span class="font-mono font-semibold">${formatINR(stmts.pnl.salesRevenue)}</span></div>
                <div class="flex justify-between text-sm text-red-600 dark:text-red-400"><span>Less: Sales Returns (Credit Notes)</span><span class="font-mono">-${formatINR(stmts.pnl.salesReturns)}</span></div>
                <div class="flex justify-between text-sm font-semibold pt-2 border-t border-slate-100 dark:border-slate-800"><span>Net Sales</span><span class="font-mono">${formatINR(stmts.pnl.netSales)}</span></div>
                <div class="flex justify-between text-sm text-slate-600 dark:text-slate-400"><span>Less: Cost of Goods Sold (COGS)</span><span class="font-mono">-${formatINR(stmts.pnl.cogs)}</span></div>
                <div class="flex justify-between text-sm font-bold pt-2 border-t border-slate-200 dark:border-slate-800"><span>Gross Profit</span><span class="font-mono ${stmts.pnl.grossProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600'}">${formatINR(stmts.pnl.grossProfit)}</span></div>
                <div class="flex justify-between text-sm"><span>Add: Other Business Income</span><span class="font-mono text-emerald-600 dark:text-emerald-400">+${formatINR(stmts.pnl.otherIncome)}</span></div>
              </div>

              <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <h2 class="font-display font-bold text-base text-slate-900 dark:text-slate-100 pb-2 border-b border-slate-200 dark:border-slate-800">Operating Expenses &amp; Net Profit</h2>
                ${
                  stmts.pnl.expensesByCategory.length === 0
                    ? `<p class="text-xs text-slate-500">No operating expenses recorded in this period.</p>`
                    : stmts.pnl.expensesByCategory
                        .map(
                          (e) => `<div class="flex justify-between text-sm"><span class="text-slate-600 dark:text-slate-300">${escapeHtml(e.category)}</span><span class="font-mono">${formatINR(e.amount)}</span></div>`
                        )
                        .join('')
                }
                <div class="flex justify-between text-sm font-semibold pt-2 border-t border-slate-100 dark:border-slate-800"><span>Total Operating Expenses</span><span class="font-mono text-red-600 dark:text-red-400">${formatINR(stmts.pnl.totalExpenses)}</span></div>
                <div class="flex justify-between text-base font-bold pt-3 border-t-2 border-slate-200 dark:border-slate-700">
                  <span>Net Profit / (Loss)</span>
                  <span class="font-mono ${stmts.pnl.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}">${formatINR(stmts.pnl.netProfit)}</span>
                </div>
              </div>
            </div>`
              : tab === 'balance_sheet'
              ? `
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <h2 class="font-display font-bold text-base text-slate-900 dark:text-slate-100 pb-2 border-b border-slate-200 dark:border-slate-800">Assets</h2>
                ${stmts.balanceSheet.assets
                  .map((a) => `<div class="flex justify-between text-sm"><span>${escapeHtml(a.label)}</span><span class="font-mono font-medium">${formatINR(a.amount)}</span></div>`)
                  .join('')}
                <div class="flex justify-between text-base font-bold pt-3 border-t-2 border-slate-200 dark:border-slate-700">
                  <span>Total Assets</span>
                  <span class="font-mono text-blue-600 dark:text-blue-400">${formatINR(stmts.balanceSheet.totalAssets)}</span>
                </div>
              </div>

              <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <h2 class="font-display font-bold text-base text-slate-900 dark:text-slate-100 pb-2 border-b border-slate-200 dark:border-slate-800">Liabilities &amp; Owner's Equity</h2>
                <div class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Liabilities</div>
                ${stmts.balanceSheet.liabilities
                  .map((l) => `<div class="flex justify-between text-sm"><span>${escapeHtml(l.label)}</span><span class="font-mono">${formatINR(l.amount)}</span></div>`)
                  .join('')}
                <div class="flex justify-between text-sm font-semibold pt-2 border-t border-slate-100 dark:border-slate-800"><span>Total Liabilities</span><span class="font-mono">${formatINR(stmts.balanceSheet.totalLiabilities)}</span></div>
                <div class="text-xs font-semibold text-slate-500 uppercase tracking-wider pt-2">Capital &amp; Equity</div>
                ${stmts.balanceSheet.equity
                  .map((eq) => `<div class="flex justify-between text-sm"><span>${escapeHtml(eq.label)}</span><span class="font-mono">${formatINR(eq.amount)}</span></div>`)
                  .join('')}
                <div class="flex justify-between text-base font-bold pt-3 border-t-2 border-slate-200 dark:border-slate-700">
                  <span>Total Liabilities + Equity</span>
                  <span class="font-mono text-blue-600 dark:text-blue-400">${formatINR(round2(stmts.balanceSheet.totalLiabilities + stmts.balanceSheet.totalEquity))}</span>
                </div>
              </div>
            </div>`
              : tab === 'trial'
              ? `
            <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span class="font-semibold text-slate-900 dark:text-slate-100">Double-Entry Trial Balance</span>
                <span class="font-mono font-semibold ${isBalanced ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600'}">
                  ${isBalanced ? 'Balanced (Debits = Credits)' : `Difference: ${formatINR(stmts.totalTrialDebit - stmts.totalTrialCredit)}`}
                </span>
              </div>
              <div class="overflow-x-auto">
                <table class="w-full text-sm">
                  <thead>
                    <tr class="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 bg-slate-50 dark:bg-slate-950/60">
                      <th class="text-left font-semibold px-4 py-3">Account Head</th>
                      <th class="text-left font-semibold px-4 py-3">Group</th>
                      <th class="text-right font-semibold px-4 py-3">Total Debit (₹)</th>
                      <th class="text-right font-semibold px-4 py-3">Total Credit (₹)</th>
                      <th class="text-right font-semibold px-4 py-3">Closing Balance</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                    ${
                      stmts.trialBalance.length === 0
                        ? `<tr><td colspan="5" class="px-4 py-10 text-center text-xs text-slate-500">No ledger entries posted yet.</td></tr>`
                        : stmts.trialBalance
                            .map(
                              (r) => `
                          <tr>
                            <td class="px-4 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100">${escapeHtml(r.accountHead)}</td>
                            <td class="px-4 py-2.5 text-xs text-slate-500">${escapeHtml(r.accountGroup)}</td>
                            <td class="px-4 py-2.5 text-right font-mono text-xs">${formatINR(r.debit)}</td>
                            <td class="px-4 py-2.5 text-right font-mono text-xs">${formatINR(r.credit)}</td>
                            <td class="px-4 py-2.5 text-right font-mono text-xs font-semibold">${formatINR(Math.abs(r.netBalance))} ${r.netBalance >= 0 ? 'Dr' : 'Cr'}</td>
                          </tr>`
                            )
                            .join('')
                    }
                  </tbody>
                  <tfoot>
                    <tr class="bg-slate-50 dark:bg-slate-950 font-bold text-xs border-t-2 border-slate-200 dark:border-slate-700">
                      <td colspan="2" class="px-4 py-3">TOTAL</td>
                      <td class="px-4 py-3 text-right font-mono">${formatINR(stmts.totalTrialDebit)}</td>
                      <td class="px-4 py-3 text-right font-mono">${formatINR(stmts.totalTrialCredit)}</td>
                      <td class="px-4 py-3 text-right font-mono">${formatINR(round2(stmts.totalTrialDebit - stmts.totalTrialCredit))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>`
              : tab === 'cashflow'
              ? `
            <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 max-w-2xl space-y-3">
              <h2 class="font-display font-bold text-base pb-2 border-b border-slate-200 dark:border-slate-800">Cash Flow Statement</h2>
              <div class="text-xs font-semibold text-slate-500 uppercase">Operating Inflows</div>
              <div class="flex justify-between text-sm"><span>Cash Received at Billing (Sales)</span><span class="font-mono text-emerald-600">${formatINR(stmts.cashFlow.cashFromSales)}</span></div>
              <div class="flex justify-between text-sm"><span>Customer Payment Receipts (Payment-In)</span><span class="font-mono text-emerald-600">${formatINR(stmts.cashFlow.cashFromReceipts)}</span></div>
              <div class="flex justify-between text-sm"><span>Other Business Income</span><span class="font-mono text-emerald-600">${formatINR(stmts.cashFlow.cashFromOtherIncome)}</span></div>
              <div class="text-xs font-semibold text-slate-500 uppercase pt-2">Operating Outflows</div>
              <div class="flex justify-between text-sm"><span>Cash Paid at Purchase Billing</span><span class="font-mono text-red-600">-${formatINR(stmts.cashFlow.cashToPurchases)}</span></div>
              <div class="flex justify-between text-sm"><span>Supplier Payments (Payment-Out)</span><span class="font-mono text-red-600">-${formatINR(stmts.cashFlow.cashToPaymentsOut)}</span></div>
              <div class="flex justify-between text-sm"><span>Operating Expenses Paid</span><span class="font-mono text-red-600">-${formatINR(stmts.cashFlow.cashToExpenses)}</span></div>
              <div class="flex justify-between text-sm font-bold pt-2 border-t border-slate-200 dark:border-slate-800"><span>Net Operating Cash Flow</span><span class="font-mono">${formatINR(stmts.cashFlow.netOperatingCashFlow)}</span></div>
              <div class="flex justify-between text-sm"><span>Capital / Bank Deposits</span><span class="font-mono text-emerald-600">+${formatINR(stmts.cashFlow.bankDeposits)}</span></div>
              <div class="flex justify-between text-sm"><span>Drawings / Loan Repayments</span><span class="font-mono text-red-600">-${formatINR(stmts.cashFlow.bankWithdrawals)}</span></div>
              <div class="flex justify-between text-base font-bold pt-3 border-t-2 border-slate-200 dark:border-slate-700">
                <span>Closing Cash &amp; Bank Balance</span>
                <span class="font-mono text-blue-600 dark:text-blue-400">${formatINR(stmts.cashFlow.closingCashAndBank)}</span>
              </div>
            </div>`
              : `
            <div class="space-y-3">
              ${
                tab === 'ledger'
                  ? `<div class="flex items-center justify-between gap-3">
                      <select id="acc-head-filter" class="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                        <option value="all">All Account Heads (${ledgerHeads.length})</option>
                        ${ledgerHeads.map((h) => `<option value="${escapeHtml(h)}" ${h === ledgerHeadFilter ? 'selected' : ''}>${escapeHtml(h)}</option>`).join('')}
                      </select>
                      <button type="button" id="acc-export-csv" class="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">Export CSV</button>
                    </div>`
                  : ''
              }
              <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div class="overflow-x-auto">
                  <table class="w-full text-sm">
                    <thead>
                      <tr class="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 bg-slate-50 dark:bg-slate-950/60">
                        <th class="text-left font-semibold px-4 py-3">Date</th>
                        <th class="text-left font-semibold px-4 py-3">Voucher</th>
                        <th class="text-left font-semibold px-4 py-3">Account Head</th>
                        <th class="text-left font-semibold px-4 py-3">Narration</th>
                        <th class="text-right font-semibold px-4 py-3">Debit (₹)</th>
                        <th class="text-right font-semibold px-4 py-3">Credit (₹)</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                      ${
                        (tab === 'cashbook' ? cashBookRows : filteredLedger).length === 0
                          ? `<tr><td colspan="6" class="px-4 py-10 text-center text-xs text-slate-500">No entries recorded for this book.</td></tr>`
                          : (tab === 'cashbook' ? cashBookRows : filteredLedger)
                              .slice(0, 200)
                              .map(
                                (le) => `
                            <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td class="px-4 py-2.5 font-mono text-xs whitespace-nowrap">${formatDate(le.date)}</td>
                              <td class="px-4 py-2.5 font-mono text-xs whitespace-nowrap">${escapeHtml(le.voucherType)} · ${escapeHtml(le.voucherNumber || '—')}</td>
                              <td class="px-4 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100">${escapeHtml(le.accountHead)} <span class="font-normal text-slate-400">(${escapeHtml(le.accountGroup)})</span></td>
                              <td class="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">${escapeHtml(le.narration || '—')}</td>
                              <td class="px-4 py-2.5 text-right font-mono text-xs">${le.debit > 0 ? formatINR(le.debit) : '—'}</td>
                              <td class="px-4 py-2.5 text-right font-mono text-xs">${le.credit > 0 ? formatINR(le.credit) : '—'}</td>
                            </tr>`
                              )
                              .join('')
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            </div>`
          }
        </div>
      </div>
    `;

    container.querySelectorAll<HTMLButtonElement>('[data-acc-tab]').forEach((b) => {
      b.onclick = () => { tab = b.dataset.accTab as AccTab; draw(); };
    });
    (container.querySelector('#acc-start') as HTMLInputElement).onchange = (e) => { startDate = (e.target as HTMLInputElement).value; draw(); };
    (container.querySelector('#acc-end') as HTMLInputElement).onchange = (e) => { endDate = (e.target as HTMLInputElement).value; draw(); };
    const clr = container.querySelector('#acc-clear-dates') as HTMLButtonElement | null;
    if (clr) clr.onclick = () => { startDate = ''; endDate = ''; draw(); };
    const headSel = container.querySelector('#acc-head-filter') as HTMLSelectElement | null;
    if (headSel) headSel.onchange = () => { ledgerHeadFilter = headSel.value; draw(); };
    const csvBtn = container.querySelector('#acc-export-csv') as HTMLButtonElement | null;
    if (csvBtn) {
      csvBtn.onclick = () => {
        exportRowsToCsv(
          `General_Ledger_${biz.name.replace(/\s+/g, '_')}.csv`,
          ['Date', 'Voucher', 'Number', 'Account Head', 'Group', 'Narration', 'Debit', 'Credit'],
          filteredLedger.map((l) => [l.date, l.voucherType, l.voucherNumber || '', l.accountHead, l.accountGroup, l.narration || '', l.debit, l.credit])
        );
      };
    }
    (container.querySelector('#acc-print') as HTMLButtonElement).onclick = () => {
      const area = container.querySelector('#acc-print-area')?.innerHTML || '';
      printHtmlDocument(`${biz.name} - Accounting Statement`, `<h2>${escapeHtml(biz.name)} — ${tab.toUpperCase()}</h2>${area}`, false);
    };
  };

  draw();
}
