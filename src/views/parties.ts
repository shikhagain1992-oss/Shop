import { deleteParty, saveParty } from '../services/db';
import { closeModal, getActiveBusiness, navigate, openConfirmModal, openModal, showToast, state } from '../store';
import { DOC_TYPE_LABELS, INDIAN_STATES, Party } from '../types';
import { mountInteractiveBarChart } from '../ui/charts';
import {
  avatarTone,
  getInitials,
  highlightMatch,
  renderEmptyState,
  renderPaginationBar,
  renderStatusText,
} from '../ui/components';
import { icon } from '../ui/icons';
import { computePartyLedger, isSaleDoc } from '../utils/accounting';
import {
  escapeHtml,
  exportRowsToCsv,
  formatDate,
  formatINR,
  isValidGSTIN,
  printHtmlDocument,
  round2,
} from '../utils/format';
import { openInvoiceBuilderModal, openInvoicePreviewModal } from './billing';

export function openPartyFormModal(defaultType: 'customer' | 'supplier', existing?: Party): void {
  const biz = getActiveBusiness();
  if (!biz || !state.user) return;

  openModal(
    existing ? `Edit ${existing.name}` : `Add New ${defaultType === 'supplier' ? 'Supplier' : 'Customer'}`,
    `
      <form id="party-form" class="space-y-4">
        <div id="party-dup-alert" class="hidden p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200"></div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Party Name *</label>
            <input name="name" required maxlength="160" value="${escapeHtml(existing?.name || '')}" placeholder="e.g. Shree Ganesh Traders" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Party Type</label>
            <select name="partyType" class="apple-input w-full px-3 py-2 text-sm">
              <option value="customer" ${(existing?.partyType || defaultType) === 'customer' ? 'selected' : ''}>Customer</option>
              <option value="supplier" ${(existing?.partyType || defaultType) === 'supplier' ? 'selected' : ''}>Supplier / Vendor</option>
              <option value="both" ${existing?.partyType === 'both' ? 'selected' : ''}>Both Customer &amp; Supplier</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Phone Number</label>
            <input name="phone" maxlength="30" value="${escapeHtml(existing?.phone || '')}" placeholder="98XXXXXXXX" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Email</label>
            <input name="email" type="email" maxlength="200" value="${escapeHtml(existing?.email || '')}" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">GSTIN (Optional)</label>
            <input name="gstin" maxlength="15" value="${escapeHtml(existing?.gstin || '')}" placeholder="27ABCDE1234F1Z5" class="apple-input w-full px-3 py-2 text-sm uppercase tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">State</label>
            <select name="stateCode" class="apple-input w-full px-3 py-2 text-sm">
              ${INDIAN_STATES.map((s) => `<option value="${s.code}" ${(existing?.stateCode || biz.stateCode) === s.code ? 'selected' : ''}>${s.code} - ${escapeHtml(s.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Opening Balance (₹)</label>
            <input name="openingBalance" type="number" step="0.01" min="0" value="${existing?.openingBalance ?? 0}" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Opening Balance Type</label>
            <select name="balanceType" class="apple-input w-full px-3 py-2 text-sm">
              <option value="receivable" ${(existing?.balanceType || (defaultType === 'supplier' ? 'payable' : 'receivable')) === 'receivable' ? 'selected' : ''}>To Receive (Receivable)</option>
              <option value="payable" ${(existing?.balanceType || (defaultType === 'supplier' ? 'payable' : 'receivable')) === 'payable' ? 'selected' : ''}>To Pay (Payable)</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Credit Limit (₹)</label>
            <input name="creditLimit" type="number" step="0.01" min="0" value="${existing?.creditLimit ?? 0}" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Notes</label>
            <input name="notes" maxlength="400" value="${escapeHtml(existing?.notes || '')}" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Billing Address</label>
            <textarea name="address" rows="2" maxlength="400" class="apple-input w-full px-3 py-2 text-sm">${escapeHtml(existing?.address || '')}</textarea>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Shipping Address</label>
            <textarea name="shippingAddress" rows="2" maxlength="400" class="apple-input w-full px-3 py-2 text-sm">${escapeHtml(existing?.shippingAddress || '')}</textarea>
          </div>
        </div>

        <div class="flex justify-end gap-2.5 pt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
          <button type="button" data-close-modal class="apple-btn-secondary px-4 py-2 text-xs cursor-pointer">Cancel</button>
          <button type="submit" id="party-save-btn" class="apple-btn-primary px-5 py-2 text-xs cursor-pointer">${existing ? 'Update Party' : 'Save Party'}</button>
        </div>
      </form>
    `,
    (body) => {
      const form = body.querySelector('#party-form') as HTMLFormElement;
      const nameEl = form.querySelector('[name="name"]') as HTMLInputElement;
      const phoneEl = form.querySelector('[name="phone"]') as HTMLInputElement;
      const dupEl = body.querySelector('#party-dup-alert') as HTMLElement;

      const checkDup = () => {
        const n = nameEl.value.trim().toLowerCase();
        const ph = phoneEl.value.replace(/\D/g, '');
        const match = state.data.parties.find(
          (p) =>
            p.id !== existing?.id &&
            ((n.length >= 2 && p.name.toLowerCase() === n) ||
              (ph.length >= 7 && p.phone && p.phone.replace(/\D/g, '') === ph))
        );
        if (match) {
          dupEl.classList.remove('hidden');
          dupEl.innerHTML = `Duplicate check: <strong>${escapeHtml(match.name)}</strong> ${match.phone ? `(${escapeHtml(match.phone)})` : ''} already exists in your directory.`;
        } else {
          dupEl.classList.add('hidden');
        }
      };
      nameEl.addEventListener('input', checkDup);
      phoneEl.addEventListener('input', checkDup);

      form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const gstin = String(fd.get('gstin') || '').trim().toUpperCase();
        if (gstin && !isValidGSTIN(gstin)) {
          showToast('Invalid GSTIN format. Must be 15 characters (e.g. 27ABCDE1234F1Z5).', 'error');
          return;
        }
        const stateCode = String(fd.get('stateCode') || biz.stateCode);
        const stateObj = INDIAN_STATES.find((s) => s.code === stateCode);
        const btn = body.querySelector('#party-save-btn') as HTMLButtonElement;
        btn.disabled = true;
        btn.textContent = 'Saving...';
        try {
          await saveParty(state.user!.uid, biz.id, {
            id: existing?.id,
            partyType: String(fd.get('partyType') || defaultType) as Party['partyType'],
            name: String(fd.get('name') || ''),
            phone: String(fd.get('phone') || ''),
            email: String(fd.get('email') || ''),
            address: String(fd.get('address') || ''),
            shippingAddress: String(fd.get('shippingAddress') || ''),
            state: stateObj?.name || biz.state,
            stateCode,
            gstin,
            openingBalance: Number(fd.get('openingBalance') || 0),
            balanceType: String(fd.get('balanceType') || 'receivable') as 'receivable' | 'payable',
            currentBalance: existing?.currentBalance,
            creditLimit: Number(fd.get('creditLimit') || 0),
            notes: String(fd.get('notes') || ''),
          });
          closeModal();
          showToast(existing ? 'Party updated.' : 'Party saved.');
        } catch (err) {
          btn.disabled = false;
          btn.textContent = existing ? 'Update Party' : 'Save Party';
          showToast(err instanceof Error ? err.message : 'Failed to save party', 'error');
        }
      };
    },
    'max-w-2xl'
  );
}

/** Advanced CRM Customer / Supplier Profile Modal (also exported as openPartyLedgerModal for compatibility) */
export function openPartyCrmModal(party: Party, initialTab: 'overview' | 'invoices' | 'payments' | 'ledger' = 'overview'): void {
  const biz = getActiveBusiness();
  if (!biz) return;

  const isSup = party.partyType === 'supplier';
  const ledgerRows = computePartyLedger(state.data, party.id);
  const partyInvoices = state.data.invoices
    .filter((i) => i.partyId === party.id && i.status !== 'cancelled')
    .sort((a, b) => b.date.localeCompare(a.date));
  const partyPayments = state.data.payments
    .filter((p) => p.partyId === party.id && p.status !== 'reversed')
    .sort((a, b) => b.date.localeCompare(a.date));

  const totalBilled = round2(
    partyInvoices
      .filter((i) => (isSup ? i.docType === 'purchase' : isSaleDoc(i.docType)))
      .reduce((s, i) => s + i.grandTotal, 0)
  );
  const totalPaid = round2(
    partyInvoices.reduce((s, i) => s + i.paidAmount, 0) +
      partyPayments.reduce((s, p) => s + p.amount, 0)
  );
  const avgBill = partyInvoices.length > 0 ? round2(totalBilled / partyInvoices.length) : 0;
  const lastActivityDate = partyInvoices[0]?.date || partyPayments[0]?.date || '';

  // Credit Limit Utilization
  const creditLimit = party.creditLimit || 0;
  const creditUsed = !isSup && party.currentBalance > 0 ? party.currentBalance : 0;
  const creditPct = creditLimit > 0 ? Math.min(100, Math.round((creditUsed / creditLimit) * 100)) : 0;
  const overLimit = creditLimit > 0 && creditUsed > creditLimit;

  // Build 6-month volume series for this party
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const now = new Date();
  const monthlyPoints = Array.from({ length: 6 }, (_, idx) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - idx), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const billed = round2(
      partyInvoices.filter((inv) => inv.date.startsWith(key)).reduce((s, inv) => s + inv.grandTotal, 0)
    );
    const paid = round2(
      partyInvoices.filter((inv) => inv.date.startsWith(key)).reduce((s, inv) => s + inv.paidAmount, 0) +
        partyPayments.filter((pay) => pay.date.startsWith(key)).reduce((s, pay) => s + pay.amount, 0)
    );
    return { label: monthNames[d.getMonth()], values: [billed, paid] };
  });

  let activeTab = initialTab;

  openModal(
    `${isSup ? 'Supplier' : 'Customer'} Profile`,
    `<div id="crm-profile-host"></div>`,
    (body) => {
      const host = body.querySelector('#crm-profile-host') as HTMLElement;

      const drawProfile = () => {
        host.innerHTML = `
          <div class="space-y-5">
            <!-- Profile Hero Header -->
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-black/[0.06] dark:border-white/[0.08]">
              <div class="flex items-start gap-3.5 min-w-0">
                <div class="w-12 h-12 rounded-2xl text-base font-bold flex items-center justify-center shrink-0 ${avatarTone(party.name)}">
                  ${getInitials(party.name)}
                </div>
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <h2 class="font-display font-bold text-lg text-[#1D1D1F] dark:text-[#F5F5F7] truncate">${escapeHtml(party.name)}</h2>
                    <span class="text-[11px] font-medium text-[#6E6E73] dark:text-[#A1A1A6]">· ${party.partyType === 'both' ? 'Customer & Supplier' : isSup ? 'Supplier' : 'Customer'}</span>
                  </div>
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6E6E73] dark:text-[#A1A1A6] mt-1">
                    ${party.phone ? `<span class="inline-flex items-center gap-1">${icon('phone', 'w-3.5 h-3.5')} ${escapeHtml(party.phone)}</span>` : ''}
                    ${party.email ? `<span class="inline-flex items-center gap-1">${icon('mail', 'w-3.5 h-3.5')} ${escapeHtml(party.email)}</span>` : ''}
                    ${party.gstin ? `<span class="tabular-nums">GSTIN: <strong class="text-[#1D1D1F] dark:text-[#F5F5F7]">${escapeHtml(party.gstin)}</strong></span>` : '<span>Unregistered (B2C)</span>'}
                  </div>
                  ${party.address ? `<div class="text-xs text-[#86868B] mt-1 flex items-center gap-1">${icon('map_pin', 'w-3.5 h-3.5')} ${escapeHtml(party.address)}${party.state ? `, ${escapeHtml(party.state)}` : ''}</div>` : ''}
                </div>
              </div>

              <div class="sm:text-right shrink-0">
                <div class="text-[11px] font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Current Balance</div>
                <div class="font-display font-bold text-2xl tabular-nums ${
                  party.currentBalance > 0
                    ? 'text-[#0071E3] dark:text-[#0A84FF]'
                    : party.currentBalance < 0
                    ? 'text-[#C97A00] dark:text-[#FFD60A]'
                    : 'text-[#1D8F4E] dark:text-[#32D74B]'
                }">
                  ${formatINR(Math.abs(party.currentBalance))}
                </div>
                <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">
                  ${party.currentBalance > 0 ? 'Receivable (Dr)' : party.currentBalance < 0 ? 'Payable (Cr)' : 'Settled'}
                </div>
              </div>
            </div>

            <!-- Quick Actions Bar -->
            <div class="flex flex-wrap items-center justify-between gap-2.5">
              <div class="apple-segmented overflow-x-auto max-w-full">
                ${(
                  [
                    ['overview', 'Overview'],
                    ['invoices', `Bills (${partyInvoices.length})`],
                    ['payments', `Payments (${partyPayments.length})`],
                    ['ledger', `Ledger (${ledgerRows.length})`],
                  ] as const
                )
                  .map(
                    ([k, lbl]) =>
                      `<button type="button" data-crm-tab="${k}" class="apple-segmented-btn ${activeTab === k ? 'is-active' : ''}">${lbl}</button>`
                  )
                  .join('')}
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <button type="button" id="crm-btn-new-bill" class="apple-btn-primary px-3 py-1.5 text-xs cursor-pointer">+ New ${isSup ? 'Purchase' : 'Invoice'}</button>
                <button type="button" id="crm-btn-pay" class="apple-btn-secondary px-3 py-1.5 text-xs cursor-pointer">Record Payment</button>
                <button type="button" id="crm-btn-remind" class="apple-btn-secondary px-3 py-1.5 text-xs cursor-pointer">Reminder</button>
                <button type="button" id="crm-btn-edit" class="apple-btn-secondary px-3 py-1.5 text-xs cursor-pointer">Edit</button>
              </div>
            </div>

            <!-- Tab Content -->
            ${
              activeTab === 'overview'
                ? `
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div class="p-3.5 rounded-2xl bg-[#F9F9FB] dark:bg-[#1C1D21] border border-black/[0.05] dark:border-white/[0.06]">
                  <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">Total ${isSup ? 'Purchased' : 'Billed'}</div>
                  <div class="font-display font-bold text-base tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] mt-1">${formatINR(totalBilled)}</div>
                </div>
                <div class="p-3.5 rounded-2xl bg-[#F9F9FB] dark:bg-[#1C1D21] border border-black/[0.05] dark:border-white/[0.06]">
                  <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">Total Settled</div>
                  <div class="font-display font-bold text-base tabular-nums text-[#1D8F4E] dark:text-[#32D74B] mt-1">${formatINR(totalPaid)}</div>
                </div>
                <div class="p-3.5 rounded-2xl bg-[#F9F9FB] dark:bg-[#1C1D21] border border-black/[0.05] dark:border-white/[0.06]">
                  <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">Avg Bill Value</div>
                  <div class="font-display font-bold text-base tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] mt-1">${formatINR(avgBill)}</div>
                </div>
                <div class="p-3.5 rounded-2xl bg-[#F9F9FB] dark:bg-[#1C1D21] border border-black/[0.05] dark:border-white/[0.06]">
                  <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">Last Activity</div>
                  <div class="font-display font-bold text-sm tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] mt-1">${lastActivityDate ? formatDate(lastActivityDate) : 'None yet'}</div>
                </div>
              </div>

              ${
                creditLimit > 0
                  ? `
                <div class="p-4 rounded-2xl bg-[#F9F9FB] dark:bg-[#1C1D21] border border-black/[0.05] dark:border-white/[0.06]">
                  <div class="flex items-center justify-between text-xs mb-2">
                    <span class="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">Credit Limit Utilization</span>
                    <span class="tabular-nums font-semibold ${overLimit ? 'text-[#D93025] dark:text-[#FF453A]' : 'text-[#6E6E73] dark:text-[#A1A1A6]'}">
                      ${formatINR(creditUsed)} / ${formatINR(creditLimit)} (${creditPct}%)${overLimit ? ' · Exceeded' : ''}
                    </span>
                  </div>
                  <div class="h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.1] overflow-hidden">
                    <div class="h-full rounded-full ${overLimit ? 'bg-[#D93025]' : 'bg-[#0071E3]'}" style="width:${creditPct}%"></div>
                  </div>
                </div>`
                  : ''
              }

              <div class="p-4 rounded-2xl bg-[#F9F9FB] dark:bg-[#1C1D21] border border-black/[0.05] dark:border-white/[0.06]">
                <div class="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-3">6-Month Billing vs Settlements</div>
                <div id="crm-mini-chart"></div>
              </div>

              ${
                party.notes
                  ? `<div class="p-3.5 rounded-xl bg-[#F9F9FB] dark:bg-[#1C1D21] text-xs text-[#6E6E73] dark:text-[#A1A1A6]"><strong class="text-[#1D1D1F] dark:text-[#F5F5F7]">Notes:</strong> ${escapeHtml(party.notes)}</div>`
                  : ''
              }
            `
                : activeTab === 'invoices'
                ? `
              <div class="apple-table-wrap">
                <div class="overflow-x-auto">
                  <table class="w-full text-xs apple-table">
                    <thead>
                      <tr>
                        <th class="text-left px-4 py-2.5">Date</th>
                        <th class="text-left px-4 py-2.5">Bill #</th>
                        <th class="text-left px-4 py-2.5">Type</th>
                        <th class="text-right px-4 py-2.5">Total</th>
                        <th class="text-right px-4 py-2.5">Balance</th>
                        <th class="text-right px-4 py-2.5">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${
                        partyInvoices.length === 0
                          ? `<tr><td colspan="6" class="px-4 py-8 text-center text-[#6E6E73]">No invoices recorded for this party yet.</td></tr>`
                          : partyInvoices
                              .map(
                                (inv) => `
                            <tr>
                              <td class="px-4 py-2.5 tabular-nums whitespace-nowrap">${formatDate(inv.date)}</td>
                              <td class="px-4 py-2.5 font-semibold text-[#0071E3] dark:text-[#0A84FF] tabular-nums whitespace-nowrap">${escapeHtml(inv.invoiceNumber)}</td>
                              <td class="px-4 py-2.5">${escapeHtml(DOC_TYPE_LABELS[inv.docType])}</td>
                              <td class="px-4 py-2.5 text-right font-semibold tabular-nums">${formatINR(inv.grandTotal)}</td>
                              <td class="px-4 py-2.5 text-right tabular-nums ${inv.balanceAmount > 0 ? 'text-[#C97A00] dark:text-[#FFD60A] font-semibold' : 'text-[#1D8F4E] dark:text-[#32D74B]'}">${inv.balanceAmount > 0 ? formatINR(inv.balanceAmount) : 'Paid'}</td>
                              <td class="px-4 py-2.5 text-right"><button type="button" data-crm-inv="${inv.id}" class="text-[#0071E3] dark:text-[#0A84FF] font-semibold hover:underline cursor-pointer">View / Print</button></td>
                            </tr>`
                              )
                              .join('')
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            `
                : activeTab === 'payments'
                ? `
              <div class="apple-table-wrap">
                <div class="overflow-x-auto">
                  <table class="w-full text-xs apple-table">
                    <thead>
                      <tr>
                        <th class="text-left px-4 py-2.5">Date</th>
                        <th class="text-left px-4 py-2.5">Receipt #</th>
                        <th class="text-left px-4 py-2.5">Method</th>
                        <th class="text-left px-4 py-2.5">Ref / Invoice</th>
                        <th class="text-right px-4 py-2.5">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${
                        partyPayments.length === 0
                          ? `<tr><td colspan="5" class="px-4 py-8 text-center text-[#6E6E73]">No standalone payment entries yet.</td></tr>`
                          : partyPayments
                              .map(
                                (pay) => `
                            <tr>
                              <td class="px-4 py-2.5 tabular-nums whitespace-nowrap">${formatDate(pay.date)}</td>
                              <td class="px-4 py-2.5 font-semibold tabular-nums">${escapeHtml(pay.receiptNumber)}</td>
                              <td class="px-4 py-2.5">${escapeHtml(pay.method)}</td>
                              <td class="px-4 py-2.5 text-[#6E6E73] dark:text-[#A1A1A6]">${escapeHtml(pay.invoiceNumber || pay.referenceNo || 'On Account')}</td>
                              <td class="px-4 py-2.5 text-right font-semibold tabular-nums ${pay.paymentType === 'payment_in' ? 'text-[#1D8F4E] dark:text-[#32D74B]' : 'text-[#D93025] dark:text-[#FF453A]'}">${formatINR(pay.amount)}</td>
                            </tr>`
                              )
                              .join('')
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            `
                : `
              <div class="space-y-3">
                <div class="flex justify-end gap-2">
                  <button type="button" id="crm-csv-ledger" class="apple-btn-secondary px-3 py-1.5 text-xs cursor-pointer">Export CSV</button>
                  <button type="button" id="crm-print-ledger" class="apple-btn-primary px-3 py-1.5 text-xs cursor-pointer">Print Statement</button>
                </div>
                <div class="apple-table-wrap">
                  <div class="overflow-x-auto">
                    <table class="w-full text-xs apple-table">
                      <thead>
                        <tr>
                          <th class="text-left px-3 py-2.5">Date</th>
                          <th class="text-left px-3 py-2.5">Voucher</th>
                          <th class="text-left px-3 py-2.5">Ref #</th>
                          <th class="text-left px-3 py-2.5">Narration</th>
                          <th class="text-right px-3 py-2.5">Debit</th>
                          <th class="text-right px-3 py-2.5">Credit</th>
                          <th class="text-right px-3 py-2.5">Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${
                          ledgerRows.length === 0
                            ? `<tr><td colspan="7" class="px-4 py-8 text-center text-[#6E6E73]">No ledger transactions yet.</td></tr>`
                            : ledgerRows
                                .map(
                                  (r) => `
                              <tr>
                                <td class="px-3 py-2 tabular-nums whitespace-nowrap">${r.date === 'Opening' ? 'Opening' : formatDate(r.date)}</td>
                                <td class="px-3 py-2 font-medium whitespace-nowrap">${escapeHtml(r.voucherType)}</td>
                                <td class="px-3 py-2 tabular-nums whitespace-nowrap">${escapeHtml(r.refNumber)}</td>
                                <td class="px-3 py-2 text-[#6E6E73] dark:text-[#A1A1A6]">${escapeHtml(r.narration)}</td>
                                <td class="px-3 py-2 text-right tabular-nums">${r.debit > 0 ? formatINR(r.debit) : '—'}</td>
                                <td class="px-3 py-2 text-right tabular-nums">${r.credit > 0 ? formatINR(r.credit) : '—'}</td>
                                <td class="px-3 py-2 text-right tabular-nums font-semibold whitespace-nowrap">${formatINR(Math.abs(r.runningBalance))} ${r.runningBalance >= 0 ? 'Dr' : 'Cr'}</td>
                              </tr>`
                                )
                                .join('')
                        }
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            `
            }
          </div>
        `;

        if (activeTab === 'overview') {
          const chartHost = host.querySelector('#crm-mini-chart') as HTMLElement | null;
          if (chartHost) {
            mountInteractiveBarChart(
              chartHost,
              monthlyPoints,
              [
                { name: isSup ? 'Purchased' : 'Billed', color: '#0071E3' },
                { name: 'Settled', color: '#34C759' },
              ],
              185
            );
          }
        }

        host.querySelectorAll<HTMLButtonElement>('[data-crm-tab]').forEach((b) => {
          b.onclick = () => {
            activeTab = b.dataset.crmTab as typeof activeTab;
            drawProfile();
          };
        });

        host.querySelector('#crm-btn-new-bill')?.addEventListener('click', () => {
          closeModal();
          openInvoiceBuilderModal(isSup ? 'purchase' : 'sale_gst');
        });
        host.querySelector('#crm-btn-pay')?.addEventListener('click', () => {
          closeModal();
          navigate('payments');
        });
        host.querySelector('#crm-btn-edit')?.addEventListener('click', () => {
          openPartyFormModal(isSup ? 'supplier' : 'customer', party);
        });
        host.querySelector('#crm-btn-remind')?.addEventListener('click', async () => {
          const msg = `Dear ${party.name}, this is a gentle payment reminder from ${biz.name}. Your current outstanding balance is ${formatINR(Math.abs(party.currentBalance))}.${biz.upiId ? ` You can pay easily via UPI: ${biz.upiId}.` : ''} Thank you!`;
          await navigator.clipboard?.writeText(msg).catch(() => {});
          showToast('Payment reminder copied to clipboard!');
        });

        host.querySelectorAll<HTMLButtonElement>('[data-crm-inv]').forEach((b) => {
          b.onclick = () => {
            const inv = state.data.invoices.find((i) => i.id === b.dataset.crmInv);
            if (inv) openInvoicePreviewModal(inv);
          };
        });

        host.querySelector('#crm-csv-ledger')?.addEventListener('click', () => {
          exportRowsToCsv(
            `Statement_${party.name.replace(/\s+/g, '_')}.csv`,
            ['Date', 'Voucher', 'Reference', 'Narration', 'Debit', 'Credit', 'Balance'],
            ledgerRows.map((r) => [r.date, r.voucherType, r.refNumber, r.narration, r.debit, r.credit, r.runningBalance])
          );
        });
        host.querySelector('#crm-print-ledger')?.addEventListener('click', () => {
          const tbl = `
            <h2>${escapeHtml(biz.name)} — Party Statement</h2>
            <p class="muted">Party: <strong>${escapeHtml(party.name)}</strong> | Phone: ${escapeHtml(party.phone || '—')} | GSTIN: ${escapeHtml(party.gstin || '—')}</p>
            <table>
              <thead><tr><th>Date</th><th>Voucher</th><th>Ref</th><th>Narration</th><th class="text-right">Debit</th><th class="text-right">Credit</th><th class="text-right">Balance</th></tr></thead>
              <tbody>${ledgerRows.map((r) => `<tr><td>${escapeHtml(r.date)}</td><td>${escapeHtml(r.voucherType)}</td><td>${escapeHtml(r.refNumber)}</td><td>${escapeHtml(r.narration)}</td><td class="text-right font-numeric">${formatINR(r.debit)}</td><td class="text-right font-numeric">${formatINR(r.credit)}</td><td class="text-right font-numeric">${formatINR(r.runningBalance)}</td></tr>`).join('')}</tbody>
            </table>
          `;
          printHtmlDocument(`Statement - ${party.name}`, tbl, false);
        });
      };

      drawProfile();
    },
    'max-w-4xl'
  );
}

export function openPartyLedgerModal(party: Party): void {
  openPartyCrmModal(party, 'ledger');
}

export function renderPartiesView(container: HTMLElement, mode: 'customers' | 'suppliers'): void {
  const biz = getActiveBusiness();
  if (!biz) return;

  const isSupplier = mode === 'suppliers';
  let localQuery = '';
  let balanceFilter: 'all' | 'due' | 'settled' | 'gst' = 'all';
  let sortBy: 'name' | 'balance' | 'credit' = 'name';
  let sortDir: 'asc' | 'desc' = 'asc';
  let page = 1;
  let pageSize = 20;

  const draw = () => {
    const q = (localQuery || state.searchQuery).trim().toLowerCase();
    const baseList = state.data.parties.filter((p) =>
      isSupplier ? p.partyType === 'supplier' || p.partyType === 'both' : p.partyType === 'customer' || p.partyType === 'both'
    );

    const filtered = baseList
      .filter((p) => {
        if (balanceFilter === 'due') return isSupplier ? p.currentBalance < -0.01 : p.currentBalance > 0.01;
        if (balanceFilter === 'settled') return Math.abs(p.currentBalance) <= 0.01;
        if (balanceFilter === 'gst') return Boolean(p.gstin && p.gstin.trim().length > 0);
        return true;
      })
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q) ||
          (p.gstin || '').toLowerCase().includes(q) ||
          (p.email || '').toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const mult = sortDir === 'asc' ? 1 : -1;
        if (sortBy === 'balance') return (Math.abs(a.currentBalance) - Math.abs(b.currentBalance)) * mult;
        if (sortBy === 'credit') return ((a.creditLimit || 0) - (b.creditLimit || 0)) * mult;
        return a.name.localeCompare(b.name) * mult;
      });

    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    if (page > totalPages) page = totalPages;
    const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

    const totalOutstanding = baseList.reduce(
      (s, p) => s + (isSupplier ? (p.currentBalance < 0 ? Math.abs(p.currentBalance) : 0) : p.currentBalance > 0 ? p.currentBalance : 0),
      0
    );
    const gstCount = baseList.filter((p) => Boolean(p.gstin)).length;
    const dueCount = baseList.filter((p) => (isSupplier ? p.currentBalance < -0.01 : p.currentBalance > 0.01)).length;

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 class="font-display font-bold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight">${isSupplier ? 'Suppliers & Vendors' : 'Customers & CRM'}</h1>
            <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">${isSupplier ? 'Vendor profiles, purchase analytics, GSTIN & payable statements' : 'Customer profiles, credit monitoring, invoices & receivable statements'}</p>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" id="btn-export-parties" class="apple-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              ${icon('download', 'w-3.5 h-3.5')}
              <span>Export CSV</span>
            </button>
            <button type="button" id="btn-add-party" class="apple-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
              ${icon('user_plus', 'w-3.5 h-3.5')}
              <span>Add ${isSupplier ? 'Supplier' : 'Customer'}</span>
            </button>
          </div>
        </div>

        <!-- CRM Summary Cards -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="apple-card p-4">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Total ${isSupplier ? 'Suppliers' : 'Customers'}</div>
            <div class="font-display font-bold text-2xl tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] mt-1">${baseList.length}</div>
            <div class="text-[11px] text-[#86868B] mt-1">${dueCount} with open balance</div>
          </div>
          <div class="apple-card p-4">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">${isSupplier ? 'Total Payable to Suppliers' : 'Total Receivable from Customers'}</div>
            <div class="font-display font-bold text-2xl tabular-nums ${isSupplier ? 'text-[#C97A00] dark:text-[#FFD60A]' : 'text-[#0071E3] dark:text-[#0A84FF]'} mt-1">${formatINR(totalOutstanding)}</div>
            <div class="text-[11px] text-[#86868B] mt-1">Real-time ledger balance</div>
          </div>
          <div class="apple-card p-4">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">GST Registered Parties</div>
            <div class="font-display font-bold text-2xl tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] mt-1">${gstCount}</div>
            <div class="text-[11px] text-[#86868B] mt-1">${baseList.length - gstCount} unregistered / B2C</div>
          </div>
        </div>

        <!-- Enterprise Table Toolbar -->
        <div class="apple-table-wrap">
          <div class="p-4 border-b border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div class="relative flex-1 min-w-[220px] max-w-sm">
              <span class="absolute left-3 top-1/2 -translate-y-1/2 text-[#86868B] pointer-events-none">${icon('search', 'w-4 h-4')}</span>
              <input id="party-local-search" type="search" value="${escapeHtml(localQuery)}" placeholder="Filter by name, phone, GSTIN..." class="apple-input w-full pl-9 pr-3 py-1.5 text-xs" />
            </div>
            <div class="apple-segmented">
              ${(
                [
                  ['all', 'All'],
                  ['due', isSupplier ? 'Payable' : 'Receivable'],
                  ['settled', 'Settled'],
                  ['gst', 'GSTIN'],
                ] as const
              )
                .map(([k, lbl]) => `<button type="button" data-pfilter="${k}" class="apple-segmented-btn !py-1 !px-2.5 !text-xs ${balanceFilter === k ? 'is-active' : ''}">${lbl}</button>`)
                .join('')}
            </div>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-sm apple-table">
              <thead>
                <tr>
                  <th class="text-left px-4 py-3">
                    <button type="button" data-psort="name" class="inline-flex items-center gap-1 cursor-pointer hover:text-[#1D1D1F] dark:hover:text-white">
                      Party Name &amp; Contact ${icon('sort', 'w-3 h-3')}
                    </button>
                  </th>
                  <th class="text-left px-4 py-3">GSTIN &amp; State</th>
                  <th class="text-right px-4 py-3">
                    <button type="button" data-psort="credit" class="inline-flex items-center gap-1 cursor-pointer hover:text-[#1D1D1F] dark:hover:text-white">
                      Credit Limit ${icon('sort', 'w-3 h-3')}
                    </button>
                  </th>
                  <th class="text-right px-4 py-3">
                    <button type="button" data-psort="balance" class="inline-flex items-center gap-1 cursor-pointer hover:text-[#1D1D1F] dark:hover:text-white">
                      Balance ${icon('sort', 'w-3 h-3')}
                    </button>
                  </th>
                  <th class="text-right px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${
                  paged.length === 0
                    ? `<tr><td colspan="5">${renderEmptyState(isSupplier ? 'suppliers' : 'customers', `No ${isSupplier ? 'suppliers' : 'customers'} found`, 'Add your first business contact to track ledgers, GSTIN, and statements.')}</td></tr>`
                    : paged
                        .map((p) => {
                          const overLimit = !isSupplier && p.creditLimit && p.creditLimit > 0 && p.currentBalance > p.creditLimit;
                          const balNode =
                            p.currentBalance > 0.01
                              ? renderStatusText(`${formatINR(p.currentBalance)} Dr`, 'blue')
                              : p.currentBalance < -0.01
                              ? renderStatusText(`${formatINR(Math.abs(p.currentBalance))} Cr`, 'amber')
                              : renderStatusText('Settled', 'green');
                          return `
                            <tr>
                              <td class="px-4 py-3">
                                <button type="button" data-open-crm="${p.id}" class="flex items-center gap-3 text-left group cursor-pointer">
                                  <div class="w-9 h-9 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${avatarTone(p.name)}">${getInitials(p.name)}</div>
                                  <div class="min-w-0">
                                    <div class="text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#0071E3] dark:group-hover:text-[#0A84FF] transition-colors truncate">${highlightMatch(p.name, q)}</div>
                                    <div class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6] truncate">${highlightMatch(p.phone || 'No phone', q)}${p.email ? ` · ${escapeHtml(p.email)}` : ''}</div>
                                  </div>
                                </button>
                              </td>
                              <td class="px-4 py-3">
                                <div class="text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">${highlightMatch(p.gstin || 'Unregistered', q)}</div>
                                <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">${escapeHtml(p.state || biz.state)}</div>
                              </td>
                              <td class="px-4 py-3 text-right tabular-nums text-xs ${overLimit ? 'text-[#D93025] dark:text-[#FF453A] font-semibold' : 'text-[#6E6E73] dark:text-[#A1A1A6]'}">
                                ${p.creditLimit ? formatINR(p.creditLimit, false) : '—'}${overLimit ? ' · Over' : ''}
                              </td>
                              <td class="px-4 py-3 text-right whitespace-nowrap tabular-nums">${balNode}</td>
                              <td class="px-4 py-3 text-right whitespace-nowrap text-xs space-x-2.5">
                                <button type="button" data-open-crm="${p.id}" class="font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">Profile &amp; Ledger</button>
                                <button type="button" data-edit-party="${p.id}" class="text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white cursor-pointer">Edit</button>
                                <button type="button" data-del-party="${p.id}" class="text-[#D93025] dark:text-[#FF453A] hover:underline cursor-pointer">Delete</button>
                              </td>
                            </tr>`;
                        })
                        .join('')
                }
              </tbody>
            </table>
          </div>
          ${renderPaginationBar(filtered.length, page, pageSize, 'party-pg')}
        </div>
      </div>
    `;

    // Wire events
    (container.querySelector('#btn-add-party') as HTMLButtonElement).onclick = () =>
      openPartyFormModal(isSupplier ? 'supplier' : 'customer');

    (container.querySelector('#btn-export-parties') as HTMLButtonElement).onclick = () => {
      exportRowsToCsv(
        `${isSupplier ? 'Suppliers' : 'Customers'}_${biz.name.replace(/\s+/g, '_')}.csv`,
        ['Name', 'Type', 'Phone', 'Email', 'GSTIN', 'State', 'Credit Limit', 'Current Balance'],
        filtered.map((p) => [p.name, p.partyType, p.phone || '', p.email || '', p.gstin || '', p.state || '', p.creditLimit || 0, p.currentBalance])
      );
      showToast(`Exported ${filtered.length} ${isSupplier ? 'suppliers' : 'customers'} to CSV.`);
    };

    const searchInput = container.querySelector('#party-local-search') as HTMLInputElement;
    searchInput.addEventListener('input', () => {
      localQuery = searchInput.value;
      page = 1;
      const pos = searchInput.selectionStart;
      draw();
      const next = container.querySelector('#party-local-search') as HTMLInputElement | null;
      if (next) {
        next.focus();
        if (pos !== null) next.setSelectionRange(pos, pos);
      }
    });

    container.querySelectorAll<HTMLButtonElement>('[data-pfilter]').forEach((b) => {
      b.onclick = () => {
        balanceFilter = b.dataset.pfilter as typeof balanceFilter;
        page = 1;
        draw();
      };
    });

    container.querySelectorAll<HTMLButtonElement>('[data-psort]').forEach((b) => {
      b.onclick = () => {
        const key = b.dataset.psort as typeof sortBy;
        if (sortBy === key) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        else {
          sortBy = key;
          sortDir = 'asc';
        }
        draw();
      };
    });

    container.querySelectorAll<HTMLElement>('[data-open-crm]').forEach((b) => {
      b.onclick = () => {
        const p = state.data.parties.find((x) => x.id === b.dataset.openCrm);
        if (p) openPartyCrmModal(p, 'overview');
      };
    });

    container.querySelectorAll<HTMLButtonElement>('[data-edit-party]').forEach((b) => {
      b.onclick = () => {
        const p = state.data.parties.find((x) => x.id === b.dataset.editParty);
        if (p) openPartyFormModal(isSupplier ? 'supplier' : 'customer', p);
      };
    });

    container.querySelectorAll<HTMLButtonElement>('[data-del-party]').forEach((b) => {
      b.onclick = () => {
        const p = state.data.parties.find((x) => x.id === b.dataset.delParty);
        if (!p) return;
        openConfirmModal(`Delete "${p.name}"?`, 'Removes this party from the directory. Past invoices remain archived.', 'Delete Party', async () => {
          await deleteParty(biz.id, p.id);
          showToast('Party deleted.');
        });
      };
    });

    container.querySelector('#party-pg-prev')?.addEventListener('click', () => {
      if (page > 1) {
        page--;
        draw();
      }
    });
    container.querySelector('#party-pg-next')?.addEventListener('click', () => {
      if (page < totalPages) {
        page++;
        draw();
      }
    });
    container.querySelector('#party-pg-pagesize')?.addEventListener('change', (e) => {
      pageSize = Number((e.target as HTMLSelectElement).value) || 20;
      page = 1;
      draw();
    });
  };

  draw();
}
