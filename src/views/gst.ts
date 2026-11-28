import { getActiveBusiness, showToast, state } from '../store';
import { computeGstReports } from '../utils/accounting';
import {
  downloadFile,
  escapeHtml,
  exportRowsToCsv,
  formatDate,
  formatINR,
  printHtmlDocument,
} from '../utils/format';
import { openInvoicePreviewModal } from './billing';

export function renderGstView(container: HTMLElement): void {
  const biz = getActiveBusiness();
  if (!biz) return;

  type GstTab = 'gstr1' | 'gstr2' | 'gstr3b' | 'gstr9' | 'hsn' | 'einvoice';
  const validGstTabs: GstTab[] = ['gstr1', 'gstr2', 'gstr3b', 'gstr9', 'hsn', 'einvoice'];
  let tab: GstTab = validGstTabs.includes(state.subTab as GstTab) ? (state.subTab as GstTab) : 'gstr3b';
  let startDate = '';
  let endDate = '';

  const draw = () => {
    const gst = computeGstReports(state.data, startDate || undefined, endDate || undefined);
    const eInvoiceEligible = state.data.invoices.filter((i) => i.status !== 'cancelled' && i.docType === 'sale_gst');

    container.innerHTML = `
      <div class="space-y-6 animate-fade-in">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 class="font-display font-semibold text-2xl sm:text-[28px] tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">GST &amp; Returns</h1>
            <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">
              GSTIN: <span class="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">${escapeHtml(biz.gstin || 'Not Configured')}</span> · Prepared for GSTN portal upload &amp; reconciliation
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <input id="gst-start" type="date" value="${escapeHtml(startDate)}" class="apple-input px-2.5 py-1.5 text-xs tabular-nums" />
            <input id="gst-end" type="date" value="${escapeHtml(endDate)}" class="apple-input px-2.5 py-1.5 text-xs tabular-nums" />
            <button type="button" id="gst-export-json" class="apple-btn-secondary px-3 py-1.5 text-xs cursor-pointer">Export JSON</button>
            <button type="button" id="gst-export-csv" class="apple-btn-secondary px-3 py-1.5 text-xs cursor-pointer">Export CSV</button>
            <button type="button" id="gst-print" class="apple-btn-primary px-4 py-1.5 text-xs cursor-pointer">Print</button>
          </div>
        </div>

        <!-- GST Tax Collected vs ITC Paid KPI Strip -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Outward Tax Collected</div>
            <div class="font-display font-semibold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] mt-1.5 tabular-nums">${formatINR(gst.outwardTotalTax)}</div>
            <div class="text-[11.5px] tabular-nums text-[#6E6E73] dark:text-[#A1A1A6] mt-1">Taxable: ${formatINR(gst.outwardTaxable, false)}</div>
          </div>
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Input Tax Credit (ITC)</div>
            <div class="font-display font-semibold text-2xl text-[#1D8F4E] dark:text-[#32D74B] mt-1.5 tabular-nums">${formatINR(gst.inwardTotalItc)}</div>
            <div class="text-[11.5px] tabular-nums text-[#6E6E73] dark:text-[#A1A1A6] mt-1">Inward: ${formatINR(gst.inwardTaxable, false)}</div>
          </div>
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Net GST Payable / (Credit)</div>
            <div class="font-display font-semibold text-2xl ${gst.netGstPayable >= 0 ? 'text-[#B26A00] dark:text-[#FFD60A]' : 'text-[#1D8F4E] dark:text-[#32D74B]'} mt-1.5 tabular-nums">${formatINR(gst.netGstPayable)}</div>
            <div class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6] mt-1">${gst.netGstPayable >= 0 ? 'Payable via Cash Ledger' : 'Carry-forward ITC'}</div>
          </div>
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">B2B / B2C Invoices</div>
            <div class="font-display font-semibold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] mt-1.5 tabular-nums">${gst.b2bSales.length} / ${gst.b2cLargeSales.length + gst.b2cSmallSales.length}</div>
            <div class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6] mt-1">${gst.hsnSummary.length} unique HSN codes</div>
          </div>
        </div>

        <div class="apple-segmented overflow-x-auto max-w-full">
          ${(
            [
              ['gstr3b', 'GSTR-3B Summary'],
              ['gstr1', 'GSTR-1 (Outward)'],
              ['gstr2', 'GSTR-2 (Inward ITC)'],
              ['gstr9', 'GSTR-9 (Annual)'],
              ['hsn', 'HSN/SAC Summary'],
              ['einvoice', 'E-Invoice & E-Way Bill'],
            ] as const
          )
            .map(
              ([k, lbl]) =>
                `<button type="button" data-gst-tab="${k}" class="cursor-pointer whitespace-nowrap ${tab === k ? 'active' : ''}">${lbl}</button>`
            )
            .join('')}
        </div>

        <div id="gst-print-area">
          ${
            tab === 'gstr3b'
              ? `
            <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
                GSTR-3B Tax Liability vs Eligible Input Tax Credit (Prepared for GSTN Portal Verification)
              </div>
              <div class="overflow-x-auto">
                <table class="w-full text-sm">
                  <thead>
                    <tr class="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 bg-slate-50 dark:bg-slate-950/60">
                      <th class="text-left font-semibold px-4 py-3">Table Section</th>
                      <th class="text-right font-semibold px-4 py-3">Taxable Value</th>
                      <th class="text-right font-semibold px-4 py-3">IGST</th>
                      <th class="text-right font-semibold px-4 py-3">CGST</th>
                      <th class="text-right font-semibold px-4 py-3">SGST</th>
                      <th class="text-right font-semibold px-4 py-3">Total Tax</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    <tr>
                      <td class="px-4 py-3 font-semibold">3.1(a) Outward Taxable Supplies (Net of Credit Notes)</td>
                      <td class="px-4 py-3 text-right font-mono">${formatINR(gst.outwardTaxable)}</td>
                      <td class="px-4 py-3 text-right font-mono">${formatINR(gst.outwardIgst)}</td>
                      <td class="px-4 py-3 text-right font-mono">${formatINR(gst.outwardCgst)}</td>
                      <td class="px-4 py-3 text-right font-mono">${formatINR(gst.outwardSgst)}</td>
                      <td class="px-4 py-3 text-right font-mono font-bold">${formatINR(gst.outwardTotalTax)}</td>
                    </tr>
                    <tr>
                      <td class="px-4 py-3 font-semibold">4(A) Eligible ITC (Purchases + ITC Expenses - Debit Notes)</td>
                      <td class="px-4 py-3 text-right font-mono">${formatINR(gst.inwardTaxable)}</td>
                      <td class="px-4 py-3 text-right font-mono text-emerald-600">${formatINR(gst.inwardIgst)}</td>
                      <td class="px-4 py-3 text-right font-mono text-emerald-600">${formatINR(gst.inwardCgst)}</td>
                      <td class="px-4 py-3 text-right font-mono text-emerald-600">${formatINR(gst.inwardSgst)}</td>
                      <td class="px-4 py-3 text-right font-mono font-bold text-emerald-600">${formatINR(gst.inwardTotalItc)}</td>
                    </tr>
                    <tr class="bg-slate-50 dark:bg-slate-950 font-bold">
                      <td class="px-4 py-3">6.1 Net Tax Payable / (Excess ITC Credit)</td>
                      <td class="px-4 py-3 text-right font-mono">—</td>
                      <td class="px-4 py-3 text-right font-mono">${formatINR(gst.netIgstPayable)}</td>
                      <td class="px-4 py-3 text-right font-mono">${formatINR(gst.netCgstPayable)}</td>
                      <td class="px-4 py-3 text-right font-mono">${formatINR(gst.netSgstPayable)}</td>
                      <td class="px-4 py-3 text-right font-mono text-amber-600 dark:text-amber-400">${formatINR(gst.netGstPayable)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>`
              : tab === 'gstr1'
              ? `
            <div class="space-y-4">
              <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">B2B Registered Supplies (${gst.b2bSales.length})</div>
                <div class="overflow-x-auto">
                  <table class="w-full text-xs">
                    <thead>
                      <tr class="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th class="text-left px-4 py-2.5">Receiver GSTIN</th>
                        <th class="text-left px-4 py-2.5">Party Name</th>
                        <th class="text-left px-4 py-2.5">Invoice # &amp; Date</th>
                        <th class="text-right px-4 py-2.5">Taxable</th>
                        <th class="text-right px-4 py-2.5">CGST</th>
                        <th class="text-right px-4 py-2.5">SGST</th>
                        <th class="text-right px-4 py-2.5">IGST</th>
                        <th class="text-right px-4 py-2.5">Total</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                      ${
                        gst.b2bSales.length === 0
                          ? `<tr><td colspan="8" class="px-4 py-6 text-center text-slate-500">No B2B GST sales invoices in this period.</td></tr>`
                          : gst.b2bSales
                              .map(
                                (i) => `
                            <tr>
                              <td class="px-4 py-2.5 font-mono font-semibold">${escapeHtml(i.partyGstin)}</td>
                              <td class="px-4 py-2.5">${escapeHtml(i.partyName)}</td>
                              <td class="px-4 py-2.5 font-mono">${escapeHtml(i.invoiceNumber)} · ${formatDate(i.date)}</td>
                              <td class="px-4 py-2.5 text-right font-mono">${formatINR(i.taxableAmount || 0)}</td>
                              <td class="px-4 py-2.5 text-right font-mono">${formatINR(i.cgstTotal || 0)}</td>
                              <td class="px-4 py-2.5 text-right font-mono">${formatINR(i.sgstTotal || 0)}</td>
                              <td class="px-4 py-2.5 text-right font-mono">${formatINR(i.igstTotal || 0)}</td>
                              <td class="px-4 py-2.5 text-right font-mono font-bold">${formatINR(i.grandTotal)}</td>
                            </tr>`
                              )
                              .join('')
                      }
                    </tbody>
                  </table>
                </div>
              </div>

              <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">B2C Unregistered Supplies (${gst.b2cLargeSales.length + gst.b2cSmallSales.length}) &amp; Credit/Debit Notes (${gst.creditDebitNotes.length})</div>
                <div class="overflow-x-auto">
                  <table class="w-full text-xs">
                    <thead>
                      <tr class="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th class="text-left px-4 py-2.5">Invoice #</th>
                        <th class="text-left px-4 py-2.5">Party</th>
                        <th class="text-left px-4 py-2.5">Place of Supply</th>
                        <th class="text-right px-4 py-2.5">Taxable</th>
                        <th class="text-right px-4 py-2.5">GST</th>
                        <th class="text-right px-4 py-2.5">Total</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                      ${
                        gst.b2cLargeSales.length + gst.b2cSmallSales.length === 0
                          ? `<tr><td colspan="6" class="px-4 py-6 text-center text-slate-500">No B2C sales in this period.</td></tr>`
                          : [...gst.b2cLargeSales, ...gst.b2cSmallSales]
                              .map(
                                (i) => `
                            <tr>
                              <td class="px-4 py-2.5 font-mono">${escapeHtml(i.invoiceNumber)}</td>
                              <td class="px-4 py-2.5">${escapeHtml(i.partyName)}</td>
                              <td class="px-4 py-2.5">${escapeHtml(i.placeOfSupply || biz.state)}</td>
                              <td class="px-4 py-2.5 text-right font-mono">${formatINR(i.taxableAmount || 0)}</td>
                              <td class="px-4 py-2.5 text-right font-mono">${formatINR(i.taxTotal || 0)}</td>
                              <td class="px-4 py-2.5 text-right font-mono font-bold">${formatINR(i.grandTotal)}</td>
                            </tr>`
                              )
                              .join('')
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            </div>`
              : tab === 'gstr2'
              ? `
            <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">GSTR-2 Inward Purchases &amp; ITC Register (${gst.inwardPurchases.length} bills, ${gst.itcExpenses.length} ITC expenses)</div>
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead>
                    <tr class="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th class="text-left px-4 py-2.5">Supplier GSTIN</th>
                      <th class="text-left px-4 py-2.5">Supplier / Vendor</th>
                      <th class="text-left px-4 py-2.5">Bill # &amp; Date</th>
                      <th class="text-right px-4 py-2.5">Taxable</th>
                      <th class="text-right px-4 py-2.5">Eligible ITC</th>
                      <th class="text-right px-4 py-2.5">Total</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                    ${
                      gst.inwardPurchases.length === 0 && gst.itcExpenses.length === 0
                        ? `<tr><td colspan="6" class="px-4 py-8 text-center text-slate-500">No inward purchase bills or ITC expenses recorded.</td></tr>`
                        : [
                            ...gst.inwardPurchases.map(
                              (p) => `<tr>
                                <td class="px-4 py-2.5 font-mono">${escapeHtml(p.partyGstin || 'Unregistered')}</td>
                                <td class="px-4 py-2.5">${escapeHtml(p.partyName)}</td>
                                <td class="px-4 py-2.5 font-mono">${escapeHtml(p.invoiceNumber)} · ${formatDate(p.date)}</td>
                                <td class="px-4 py-2.5 text-right font-mono">${formatINR(p.taxableAmount || 0)}</td>
                                <td class="px-4 py-2.5 text-right font-mono text-emerald-600 font-semibold">${formatINR(p.taxTotal || 0)}</td>
                                <td class="px-4 py-2.5 text-right font-mono font-bold">${formatINR(p.grandTotal)}</td>
                              </tr>`
                            ),
                            ...gst.itcExpenses.map(
                              (e) => `<tr>
                                <td class="px-4 py-2.5 font-mono">${escapeHtml(e.vendorGstin || '—')}</td>
                                <td class="px-4 py-2.5">${escapeHtml(e.vendorName || e.category)} (Expense ITC)</td>
                                <td class="px-4 py-2.5 font-mono">${formatDate(e.date)}</td>
                                <td class="px-4 py-2.5 text-right font-mono">${formatINR(e.amount)}</td>
                                <td class="px-4 py-2.5 text-right font-mono text-emerald-600 font-semibold">${formatINR(e.gstAmount || 0)}</td>
                                <td class="px-4 py-2.5 text-right font-mono font-bold">${formatINR(e.totalAmount)}</td>
                              </tr>`
                            ),
                          ].join('')
                    }
                  </tbody>
                </table>
              </div>
            </div>`
              : tab === 'gstr9'
              ? `
            <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 max-w-3xl">
              <div class="pb-3 border-b border-slate-200 dark:border-slate-800">
                <h2 class="font-display font-bold text-base">GSTR-9 Annual Return Consolidation — FY ${escapeHtml(biz.financialYear)}</h2>
                <p class="text-xs text-slate-500 mt-0.5">Consolidated annual outward turnover, tax liability, ITC availed, and net balance for Chartered Accountant review.</p>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div class="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div class="text-xs font-bold uppercase text-slate-500">Part II — Outward Supplies</div>
                  <div class="flex justify-between"><span>Annual Taxable Turnover</span><span class="font-mono font-semibold">${formatINR(gst.outwardTaxable)}</span></div>
                  <div class="flex justify-between"><span>Total CGST Collected</span><span class="font-mono">${formatINR(gst.outwardCgst)}</span></div>
                  <div class="flex justify-between"><span>Total SGST Collected</span><span class="font-mono">${formatINR(gst.outwardSgst)}</span></div>
                  <div class="flex justify-between"><span>Total IGST Collected</span><span class="font-mono">${formatINR(gst.outwardIgst)}</span></div>
                  <div class="flex justify-between font-bold pt-2 border-t border-slate-200 dark:border-slate-800"><span>Gross Output GST</span><span class="font-mono">${formatINR(gst.outwardTotalTax)}</span></div>
                </div>
                <div class="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div class="text-xs font-bold uppercase text-slate-500">Part III — Input Tax Credit</div>
                  <div class="flex justify-between"><span>Annual Inward Taxable Value</span><span class="font-mono font-semibold">${formatINR(gst.inwardTaxable)}</span></div>
                  <div class="flex justify-between"><span>CGST ITC Availed</span><span class="font-mono">${formatINR(gst.inwardCgst)}</span></div>
                  <div class="flex justify-between"><span>SGST ITC Availed</span><span class="font-mono">${formatINR(gst.inwardSgst)}</span></div>
                  <div class="flex justify-between"><span>IGST ITC Availed</span><span class="font-mono">${formatINR(gst.inwardIgst)}</span></div>
                  <div class="flex justify-between font-bold pt-2 border-t border-slate-200 dark:border-slate-800"><span>Total Eligible ITC</span><span class="font-mono text-emerald-600">${formatINR(gst.inwardTotalItc)}</span></div>
                </div>
              </div>
              <div class="p-4 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex items-center justify-between text-sm font-bold">
                <span>Part IV — Net Annual GST Payable / (Credit)</span>
                <span class="font-mono text-base">${formatINR(gst.netGstPayable)}</span>
              </div>
            </div>`
              : tab === 'hsn'
              ? `
            <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead>
                    <tr class="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th class="text-left px-4 py-3">HSN/SAC</th>
                      <th class="text-left px-4 py-3">Description</th>
                      <th class="text-left px-4 py-3">UQC</th>
                      <th class="text-right px-4 py-3">Total Qty</th>
                      <th class="text-right px-4 py-3">Taxable Value</th>
                      <th class="text-right px-4 py-3">CGST</th>
                      <th class="text-right px-4 py-3">SGST</th>
                      <th class="text-right px-4 py-3">IGST</th>
                      <th class="text-right px-4 py-3">Total Value</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                    ${
                      gst.hsnSummary.length === 0
                        ? `<tr><td colspan="9" class="px-4 py-8 text-center text-slate-500">No HSN-coded sales recorded yet.</td></tr>`
                        : gst.hsnSummary
                            .map(
                              (h) => `
                          <tr>
                            <td class="px-4 py-2.5 font-mono font-semibold">${escapeHtml(h.hsn)}</td>
                            <td class="px-4 py-2.5">${escapeHtml(h.description)}</td>
                            <td class="px-4 py-2.5 font-mono">${escapeHtml(h.uqc)}</td>
                            <td class="px-4 py-2.5 text-right font-mono">${h.qty}</td>
                            <td class="px-4 py-2.5 text-right font-mono">${formatINR(h.taxable)}</td>
                            <td class="px-4 py-2.5 text-right font-mono">${formatINR(h.cgst)}</td>
                            <td class="px-4 py-2.5 text-right font-mono">${formatINR(h.sgst)}</td>
                            <td class="px-4 py-2.5 text-right font-mono">${formatINR(h.igst)}</td>
                            <td class="px-4 py-2.5 text-right font-mono font-bold">${formatINR(h.totalValue)}</td>
                          </tr>`
                            )
                            .join('')
                    }
                  </tbody>
                </table>
              </div>
            </div>`
              : `
            <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                Track E-Invoice IRN &amp; E-Way Bill numbers on your GST tax invoices (click "Manage" on any row to attach IRN/EWB generated from NIC portal).
              </div>
              <div class="overflow-x-auto">
                <table class="w-full text-xs">
                  <thead>
                    <tr class="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th class="text-left px-4 py-3">Invoice #</th>
                      <th class="text-left px-4 py-3">Party &amp; GSTIN</th>
                      <th class="text-right px-4 py-3">Grand Total</th>
                      <th class="text-left px-4 py-3">IRN Status</th>
                      <th class="text-left px-4 py-3">E-Way Bill</th>
                      <th class="text-right px-4 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                    ${
                      eInvoiceEligible.length === 0
                        ? `<tr><td colspan="6" class="px-4 py-8 text-center text-slate-500">No GST invoices available.</td></tr>`
                        : eInvoiceEligible
                            .map(
                              (i) => `
                          <tr>
                            <td class="px-4 py-2.5 font-mono font-semibold">${escapeHtml(i.invoiceNumber)} <span class="text-slate-400 font-normal">· ${formatDate(i.date)}</span></td>
                            <td class="px-4 py-2.5">${escapeHtml(i.partyName)} <span class="font-mono text-slate-500">${escapeHtml(i.partyGstin || '')}</span></td>
                            <td class="px-4 py-2.5 text-right font-mono font-semibold">${formatINR(i.grandTotal)}</td>
                            <td class="px-4 py-2.5 font-mono">${i.irnNumber ? `<span class="text-emerald-600">${escapeHtml(i.irnNumber)}</span>` : '<span class="text-slate-400">Not Recorded</span>'}</td>
                            <td class="px-4 py-2.5 font-mono">${i.ewayBillNo ? escapeHtml(i.ewayBillNo) : i.grandTotal >= 50000 ? '<span class="text-amber-600">Recommended (&ge;₹50k)</span>' : '—'}</td>
                            <td class="px-4 py-2.5 text-right"><button type="button" data-open-einvoice="${i.id}" class="font-semibold text-blue-600 hover:underline cursor-pointer">Manage</button></td>
                          </tr>`
                            )
                            .join('')
                    }
                  </tbody>
                </table>
              </div>
            </div>`
          }
        </div>
      </div>
    `;

    container.querySelectorAll<HTMLButtonElement>('[data-gst-tab]').forEach((b) => {
      b.onclick = () => { tab = b.dataset.gstTab as typeof tab; draw(); };
    });
    (container.querySelector('#gst-start') as HTMLInputElement).onchange = (e) => { startDate = (e.target as HTMLInputElement).value; draw(); };
    (container.querySelector('#gst-end') as HTMLInputElement).onchange = (e) => { endDate = (e.target as HTMLInputElement).value; draw(); };

    (container.querySelector('#gst-export-json') as HTMLButtonElement).onclick = () => {
      const gstrPayload = {
        gstin: biz.gstin || '',
        fp: biz.financialYear,
        status: 'DRAFT_PREPARED_FOR_PORTAL_UPLOAD',
        gstr1: { b2bCount: gst.b2bSales.length, b2b: gst.b2bSales, hsn: gst.hsnSummary },
        gstr3b: {
          outwardTaxable: gst.outwardTaxable,
          outwardCgst: gst.outwardCgst,
          outwardSgst: gst.outwardSgst,
          outwardIgst: gst.outwardIgst,
          eligibleItc: gst.inwardTotalItc,
          netPayable: gst.netGstPayable,
        },
      };
      downloadFile(`GSTR_${biz.gstin || biz.name}_${biz.financialYear}.json`, JSON.stringify(gstrPayload, null, 2), 'application/json');
      showToast('GST Offline JSON exported.');
    };

    (container.querySelector('#gst-export-csv') as HTMLButtonElement).onclick = () => {
      exportRowsToCsv(
        `HSN_GST_Summary_${biz.financialYear}.csv`,
        ['HSN', 'Description', 'UQC', 'Qty', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total Value'],
        gst.hsnSummary.map((h) => [h.hsn, h.description, h.uqc, h.qty, h.taxable, h.cgst, h.sgst, h.igst, h.totalValue])
      );
    };

    (container.querySelector('#gst-print') as HTMLButtonElement).onclick = () => {
      const area = container.querySelector('#gst-print-area')?.innerHTML || '';
      printHtmlDocument(`${biz.name} - ${tab.toUpperCase()}`, `<h2>${escapeHtml(biz.name)} — ${tab.toUpperCase()} (GSTIN: ${escapeHtml(biz.gstin || 'N/A')})</h2>${area}`, false);
    };

    container.querySelectorAll<HTMLButtonElement>('[data-open-einvoice]').forEach((b) => {
      b.onclick = () => {
        const inv = state.data.invoices.find((x) => x.id === b.dataset.openEinvoice);
        if (inv) openInvoicePreviewModal(inv);
      };
    });
  };

  draw();
}
