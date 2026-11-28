import { reversePayment, savePayment } from '../services/db';
import { closeModal, getActiveBusiness, openConfirmModal, openModal, showToast, state } from '../store';
import { Invoice, PAYMENT_METHODS, Payment } from '../types';
import { renderEmptyState, renderPaginationBar, renderStatusText } from '../ui/components';
import { icon } from '../ui/icons';
import { attachPartyAutocomplete } from '../ui/smartSearch';
import { isSaleDoc } from '../utils/accounting';
import { escapeHtml, exportRowsToCsv, formatDate, formatINR, numberToIndianWords, printHtmlDocument, todayISO } from '../utils/format';

export function openRecordPaymentModal(type: 'payment_in' | 'payment_out', presetInvoice?: Invoice): void {
  const biz = getActiveBusiness();
  if (!biz || !state.user) return;

  const unpaidInvoices = state.data.invoices.filter(
    (i) => i.status !== 'cancelled' && i.balanceAmount > 0.01 && (type === 'payment_in' ? isSaleDoc(i.docType) : i.docType === 'purchase')
  );
  const partyRole: 'customer' | 'supplier' = type === 'payment_in' ? 'customer' : 'supplier';

  openModal(
    type === 'payment_in' ? 'Receive Payment (Payment-In)' : 'Make Payment (Payment-Out)',
    `
      <form id="payment-form" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div class="sm:col-span-2">
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Link to Unpaid Invoice (Optional)</label>
            <select id="pay-inv-select" name="invoiceId" class="apple-input w-full px-3 py-2 text-sm">
              <option value="">On-Account / General Payment</option>
              ${unpaidInvoices
                .map(
                  (i) =>
                    `<option value="${i.id}" ${presetInvoice?.id === i.id ? 'selected' : ''}>${escapeHtml(i.invoiceNumber)} · ${escapeHtml(i.partyName)} (Due ${formatINR(i.balanceAmount)})</option>`
                )
                .join('')}
            </select>
          </div>

          <div class="sm:col-span-2 relative">
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">${type === 'payment_in' ? 'Customer' : 'Supplier'} *</label>
            <input type="hidden" id="pay-party-id" name="partyId" value="${escapeHtml(presetInvoice?.partyId || '')}" />
            <div class="relative">
              <span class="absolute left-3 top-1/2 -translate-y-1/2 text-[#86868B] pointer-events-none">${icon('search', 'w-4 h-4')}</span>
              <input
                id="pay-party-name"
                name="partyName"
                required
                autocomplete="off"
                value="${escapeHtml(presetInvoice?.partyName || '')}"
                placeholder="Type name, phone, or GSTIN to search or create..."
                class="apple-input w-full pl-9 pr-3 py-2 text-sm"
              />
            </div>
            <div id="pay-party-dropdown" class="hidden absolute left-0 right-0 top-full mt-1.5 z-50"></div>
          </div>

          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Amount (₹) *</label>
            <input id="pay-amount" name="amount" type="number" step="0.01" min="0.01" required value="${presetInvoice?.balanceAmount ?? ''}" class="apple-input w-full px-3 py-2 text-sm font-semibold tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Payment Date *</label>
            <input name="date" type="date" required value="${todayISO()}" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Payment Method *</label>
            <select id="pay-method" name="method" class="apple-input w-full px-3 py-2 text-sm">
              ${PAYMENT_METHODS.map((m) => `<option value="${m}">${m}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Cash / Bank Account *</label>
            <select name="accountId" class="apple-input w-full px-3 py-2 text-sm">
              ${state.data.accounts.map((a) => `<option value="${a.id}">${escapeHtml(a.name)} (${formatINR(a.currentBalance, false)})</option>`).join('')}
            </select>
          </div>
          <div class="sm:col-span-2">
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Reference / UPI UTR / Cheque #</label>
            <input name="referenceNo" placeholder="UTR / Reference / Cheque Number" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Notes</label>
          <input name="notes" placeholder="Optional payment remark" class="apple-input w-full px-3 py-2 text-sm" />
        </div>
        <div class="flex justify-end gap-2.5 pt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
          <button type="button" data-close-modal class="apple-btn-secondary px-4 py-2 text-[13px] cursor-pointer">Cancel</button>
          <button type="submit" id="pay-submit-btn" class="apple-btn-primary px-5 py-2 text-[13px] cursor-pointer">Save Payment</button>
        </div>
      </form>
    `,
    (body) => {
      const invSel = body.querySelector('#pay-inv-select') as HTMLSelectElement;
      const partyIdInput = body.querySelector('#pay-party-id') as HTMLInputElement;
      const partyNameInput = body.querySelector('#pay-party-name') as HTMLInputElement;
      const partyDropdown = body.querySelector('#pay-party-dropdown') as HTMLElement;
      const amtInput = body.querySelector('#pay-amount') as HTMLInputElement;

      attachPartyAutocomplete({
        inputEl: partyNameInput,
        dropdownEl: partyDropdown,
        partyType: partyRole,
        onSelect: (party) => {
          partyIdInput.value = party.id;
          partyNameInput.value = party.name;
          if (!amtInput.value && Math.abs(party.currentBalance) > 0) {
            amtInput.value = String(Math.abs(party.currentBalance));
          }
        },
        onClearSelection: () => {
          partyIdInput.value = '';
        },
      });

      invSel.onchange = () => {
        const inv = unpaidInvoices.find((i) => i.id === invSel.value);
        if (inv) {
          partyIdInput.value = inv.partyId || '';
          partyNameInput.value = inv.partyName;
          amtInput.value = String(inv.balanceAmount);
        }
      };

      const form = body.querySelector('#payment-form') as HTMLFormElement;
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const method = String(fd.get('method') || 'Cash') as Payment['method'];
        const ref = String(fd.get('referenceNo') || '');
        const inv = unpaidInvoices.find((i) => i.id === String(fd.get('invoiceId') || ''));
        const btn = body.querySelector('#pay-submit-btn') as HTMLButtonElement;
        btn.disabled = true;
        btn.textContent = 'Recording...';
        try {
          await savePayment(state.user!.uid, biz.id, state.data, {
            paymentType: type,
            date: String(fd.get('date') || todayISO()),
            partyId: String(fd.get('partyId') || ''),
            partyName: String(fd.get('partyName') || ''),
            invoiceId: inv?.id || '',
            invoiceNumber: inv?.invoiceNumber || '',
            amount: Number(fd.get('amount') || 0),
            method,
            accountId: String(fd.get('accountId') || ''),
            referenceNo: ref,
            chequeNumber: method === 'Cheque' ? ref : '',
            notes: String(fd.get('notes') || ''),
          });
          closeModal();
          showToast('Payment recorded & balances updated.');
        } catch (err) {
          btn.disabled = false;
          btn.textContent = 'Save Payment';
          showToast(err instanceof Error ? err.message : 'Failed to save payment', 'error');
        }
      };
    },
    'max-w-xl'
  );
}

function printPaymentReceipt(pay: Payment): void {
  const biz = getActiveBusiness();
  if (!biz) return;
  const html = `
    <div class="box">
      <div class="flex">
        <div>
          <div class="font-bold" style="font-size:16px;">${escapeHtml(biz.name)}</div>
          <div class="muted">${escapeHtml([biz.address, biz.city, biz.state].filter(Boolean).join(', '))}</div>
          ${biz.gstin ? `<div class="muted">GSTIN: ${escapeHtml(biz.gstin)}</div>` : ''}
        </div>
        <div style="text-align:right;">
          <div class="font-bold" style="font-size:14px;">${pay.paymentType === 'payment_in' ? 'PAYMENT RECEIPT' : 'PAYMENT VOUCHER'}</div>
          <div class="font-mono"># ${escapeHtml(pay.receiptNumber)}</div>
          <div class="muted">Date: ${formatDate(pay.date)}</div>
        </div>
      </div>
      <hr/>
      <p>${pay.paymentType === 'payment_in' ? 'Received with thanks from' : 'Paid to'}: <strong>${escapeHtml(pay.partyName)}</strong></p>
      <p>Amount: <strong class="font-mono" style="font-size:15px;">${formatINR(pay.amount)}</strong> (${escapeHtml(numberToIndianWords(pay.amount))})</p>
      <p>Mode: <strong>${escapeHtml(pay.method)}</strong> · Account: ${escapeHtml(pay.accountName || '—')}${pay.referenceNo ? ` · Ref: ${escapeHtml(pay.referenceNo)}` : ''}</p>
      ${pay.invoiceNumber ? `<p>Against Invoice: <strong class="font-mono">${escapeHtml(pay.invoiceNumber)}</strong></p>` : ''}
      ${pay.notes ? `<p class="muted">Notes: ${escapeHtml(pay.notes)}</p>` : ''}
      <div style="text-align:right;margin-top:32px;" class="muted">Authorized Signatory — ${escapeHtml(biz.name)}</div>
    </div>
  `;
  printHtmlDocument(`Receipt ${pay.receiptNumber}`, html, false);
}

export function renderPaymentsView(container: HTMLElement): void {
  const biz = getActiveBusiness();
  if (!biz) return;

  let tab: 'history' | 'pending' = 'history';
  let typeFilter = 'all';
  let localQuery = '';
  let page = 1;
  let pageSize = 20;

  const draw = () => {
    const q = (localQuery || state.searchQuery).trim().toLowerCase();
    const payments = state.data.payments
      .filter((p) => (typeFilter === 'all' ? true : p.paymentType === typeFilter))
      .filter(
        (p) =>
          !q ||
          p.partyName.toLowerCase().includes(q) ||
          p.receiptNumber.toLowerCase().includes(q) ||
          (p.invoiceNumber || '').toLowerCase().includes(q) ||
          (p.referenceNo || '').toLowerCase().includes(q)
      )
      .sort((a, b) => b.date.localeCompare(a.date));

    const pendingInvoices = state.data.invoices
      .filter((i) => i.status !== 'cancelled' && i.balanceAmount > 0.01 && (isSaleDoc(i.docType) || i.docType === 'purchase'))
      .filter((i) => !q || i.partyName.toLowerCase().includes(q) || i.invoiceNumber.toLowerCase().includes(q))
      .sort((a, b) => b.date.localeCompare(a.date));

    const totalIn = state.data.payments.filter((p) => p.status !== 'reversed' && p.paymentType === 'payment_in').reduce((s, p) => s + p.amount, 0);
    const totalOut = state.data.payments.filter((p) => p.status !== 'reversed' && p.paymentType === 'payment_out').reduce((s, p) => s + p.amount, 0);
    const pendingSum = pendingInvoices.reduce((s, i) => s + i.balanceAmount, 0);

    const activeTotal = tab === 'history' ? payments.length : pendingInvoices.length;
    const totalPages = Math.max(1, Math.ceil(activeTotal / pageSize));
    if (page > totalPages) page = totalPages;
    const startIdx = (page - 1) * pageSize;
    const pagePayments = payments.slice(startIdx, startIdx + pageSize);
    const pagePending = pendingInvoices.slice(startIdx, startIdx + pageSize);

    container.innerHTML = `
      <div class="space-y-6 animate-fade-in">
        <!-- Header -->
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 class="font-display font-semibold text-2xl sm:text-[28px] tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">Payments</h1>
            <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Receive customer settlements, pay suppliers, track pending bills &amp; print receipts</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="btn-export-pay-csv" class="apple-btn-secondary px-3.5 py-2 text-[13px] inline-flex items-center gap-1.5 cursor-pointer">
              ${icon('download', 'w-4 h-4')}
              <span>Export CSV</span>
            </button>
            <button type="button" id="btn-pay-out" class="apple-btn-secondary px-3.5 py-2 text-[13px] whitespace-nowrap cursor-pointer">+ Make Payment</button>
            <button type="button" id="btn-pay-in" class="apple-btn-primary px-4 py-2 text-[13px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
              ${icon('plus', 'w-4 h-4')}
              <span>Receive Payment</span>
            </button>
          </div>
        </div>

        <!-- KPI Strip -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Total Payments Received (In)</div>
            <div class="font-display font-semibold text-2xl text-[#1D8F4E] dark:text-[#32D74B] mt-1.5 tabular-nums">${formatINR(totalIn)}</div>
          </div>
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Total Payments Made (Out)</div>
            <div class="font-display font-semibold text-2xl text-[#B26A00] dark:text-[#FFD60A] mt-1.5 tabular-nums">${formatINR(totalOut)}</div>
          </div>
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Pending Unpaid Bills (${pendingInvoices.length})</div>
            <div class="font-display font-semibold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] mt-1.5 tabular-nums">${formatINR(pendingSum)}</div>
          </div>
        </div>

        <!-- Controls -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="apple-segmented">
            <button type="button" data-ptab="history" class="cursor-pointer ${tab === 'history' ? 'active' : ''}">Payment History (${payments.length})</button>
            <button type="button" data-ptab="pending" class="cursor-pointer ${tab === 'pending' ? 'active' : ''}">Pending Bills (${pendingInvoices.length})</button>
          </div>
          <div class="flex flex-wrap items-center gap-2.5 flex-1 sm:flex-initial justify-end">
            <div class="relative flex-1 sm:w-60">
              <span class="absolute left-3 top-1/2 -translate-y-1/2 text-[#86868B] pointer-events-none">${icon('search', 'w-4 h-4')}</span>
              <input id="pay-local-search" type="search" value="${escapeHtml(localQuery)}" placeholder="Filter receipt, party, UTR..." class="apple-input w-full pl-9 pr-3 py-1.5 text-[13px]" />
            </div>
            ${
              tab === 'history'
                ? `<select id="pay-type-filter" class="apple-input px-3 py-1.5 text-[13px]">
                    <option value="all" ${typeFilter === 'all' ? 'selected' : ''}>All Types</option>
                    <option value="payment_in" ${typeFilter === 'payment_in' ? 'selected' : ''}>Payment-In</option>
                    <option value="payment_out" ${typeFilter === 'payment_out' ? 'selected' : ''}>Payment-Out</option>
                  </select>`
                : ''
            }
          </div>
        </div>

        <!-- Table -->
        ${
          tab === 'history'
            ? `
          <div class="apple-table-wrap">
            <div class="overflow-x-auto">
              <table class="apple-table">
                <thead>
                  <tr>
                    <th>Receipt &amp; Date</th>
                    <th>Type</th>
                    <th>Party &amp; Invoice</th>
                    <th>Method &amp; Account</th>
                    <th class="text-right">Amount</th>
                    <th class="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    pagePayments.length === 0
                      ? `<tr><td colspan="6">${renderEmptyState('payments', 'No payments recorded', 'Record a customer collection or supplier payout to keep your balances accurate.')}</td></tr>`
                      : pagePayments
                          .map(
                            (p) => `
                        <tr class="${p.status === 'reversed' ? 'opacity-50 line-through' : ''}">
                          <td class="whitespace-nowrap">
                            <div class="font-semibold text-[13px] text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">${escapeHtml(p.receiptNumber)}</div>
                            <div class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6] tabular-nums">${formatDate(p.date)}</div>
                          </td>
                          <td class="whitespace-nowrap">
                            ${renderStatusText(
                              p.status === 'reversed' ? 'Reversed' : p.paymentType === 'payment_in' ? 'Payment In' : 'Payment Out',
                              p.status === 'reversed' ? 'muted' : p.paymentType === 'payment_in' ? 'green' : 'amber'
                            )}
                          </td>
                          <td>
                            <div class="text-[13px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">${escapeHtml(p.partyName)}</div>
                            ${p.invoiceNumber ? `<div class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6] tabular-nums">Inv: ${escapeHtml(p.invoiceNumber)}</div>` : ''}
                          </td>
                          <td class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6]">
                            <div class="text-[#1D1D1F] dark:text-[#F5F5F7]">${escapeHtml(p.method)} · ${escapeHtml(p.accountName || '—')}</div>
                            ${p.referenceNo ? `<div class="text-[11.5px] tabular-nums">Ref: ${escapeHtml(p.referenceNo)}</div>` : ''}
                          </td>
                          <td class="text-right font-semibold text-[13px] text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums whitespace-nowrap">${formatINR(p.amount)}</td>
                          <td class="text-right whitespace-nowrap text-xs space-x-3">
                            <button type="button" data-print-pay="${p.id}" class="font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">Receipt</button>
                            ${p.status !== 'reversed' ? `<button type="button" data-rev-pay="${p.id}" class="font-medium text-[#D93025] dark:text-[#FF453A] hover:underline cursor-pointer">Reverse</button>` : ''}
                          </td>
                        </tr>`
                          )
                          .join('')
                  }
                </tbody>
              </table>
            </div>
            ${renderPaginationBar(activeTotal, page, pageSize, 'pay')}
          </div>`
            : `
          <div class="apple-table-wrap">
            <div class="overflow-x-auto">
              <table class="apple-table">
                <thead>
                  <tr>
                    <th>Invoice # &amp; Date</th>
                    <th>Party</th>
                    <th class="text-right">Total</th>
                    <th class="text-right">Paid</th>
                    <th class="text-right">Balance Due</th>
                    <th class="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    pagePending.length === 0
                      ? `<tr><td colspan="6">${renderEmptyState('check', 'All bills are settled', 'There are no pending receivables or payables right now.')}</td></tr>`
                      : pagePending
                          .map(
                            (inv) => `
                        <tr>
                          <td class="whitespace-nowrap">
                            <div class="font-semibold text-[13px] text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">${escapeHtml(inv.invoiceNumber)}</div>
                            <div class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6] tabular-nums">${formatDate(inv.date)}</div>
                          </td>
                          <td class="text-[13px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">${escapeHtml(inv.partyName)}</td>
                          <td class="text-right text-[13px] tabular-nums">${formatINR(inv.grandTotal)}</td>
                          <td class="text-right text-[13px] text-[#1D8F4E] dark:text-[#32D74B] tabular-nums">${formatINR(inv.paidAmount)}</td>
                          <td class="text-right text-[13px] font-semibold text-[#B26A00] dark:text-[#FFD60A] tabular-nums">${formatINR(inv.balanceAmount)}</td>
                          <td class="text-right whitespace-nowrap">
                            <button type="button" data-settle-inv="${inv.id}" class="apple-btn-primary px-3 py-1.5 text-xs cursor-pointer">
                              ${inv.docType === 'purchase' ? 'Pay Now' : 'Receive Now'}
                            </button>
                          </td>
                        </tr>`
                          )
                          .join('')
                  }
                </tbody>
              </table>
            </div>
            ${renderPaginationBar(activeTotal, page, pageSize, 'pay')}
          </div>`
        }
      </div>
    `;

    (container.querySelector('#btn-pay-in') as HTMLButtonElement).onclick = () => openRecordPaymentModal('payment_in');
    (container.querySelector('#btn-pay-out') as HTMLButtonElement).onclick = () => openRecordPaymentModal('payment_out');
    (container.querySelector('#btn-export-pay-csv') as HTMLButtonElement).onclick = () => {
      exportRowsToCsv(
        'payments.csv',
        ['Receipt #', 'Date', 'Type', 'Party', 'Invoice #', 'Method', 'Account', 'Reference', 'Amount', 'Status'],
        payments.map((p) => [
          p.receiptNumber,
          p.date,
          p.paymentType,
          p.partyName,
          p.invoiceNumber || '',
          p.method,
          p.accountName || '',
          p.referenceNo || '',
          p.amount,
          p.status,
        ])
      );
      showToast('Exported payments to CSV.');
    };

    container.querySelectorAll<HTMLButtonElement>('[data-ptab]').forEach((b) => {
      b.onclick = () => {
        tab = b.dataset.ptab as typeof tab;
        page = 1;
        draw();
      };
    });
    const searchEl = container.querySelector('#pay-local-search') as HTMLInputElement | null;
    if (searchEl) {
      searchEl.oninput = () => {
        localQuery = searchEl.value;
        page = 1;
        draw();
        const next = container.querySelector('#pay-local-search') as HTMLInputElement | null;
        if (next) {
          next.focus();
          next.setSelectionRange(localQuery.length, localQuery.length);
        }
      };
    }
    const filterSel = container.querySelector('#pay-type-filter') as HTMLSelectElement | null;
    if (filterSel) {
      filterSel.onchange = () => {
        typeFilter = filterSel.value;
        page = 1;
        draw();
      };
    }

    const prevBtn = container.querySelector('#pay-prev') as HTMLButtonElement | null;
    const nextBtn = container.querySelector('#pay-next') as HTMLButtonElement | null;
    const sizeSel = container.querySelector('#pay-pagesize') as HTMLSelectElement | null;
    if (prevBtn) prevBtn.onclick = () => { if (page > 1) { page -= 1; draw(); } };
    if (nextBtn) nextBtn.onclick = () => { if (page < totalPages) { page += 1; draw(); } };
    if (sizeSel) sizeSel.onchange = () => { pageSize = Number(sizeSel.value) || 20; page = 1; draw(); };

    container.querySelectorAll<HTMLButtonElement>('[data-print-pay]').forEach((b) => {
      b.onclick = () => {
        const pay = state.data.payments.find((p) => p.id === b.dataset.printPay);
        if (pay) printPaymentReceipt(pay);
      };
    });
    container.querySelectorAll<HTMLButtonElement>('[data-rev-pay]').forEach((b) => {
      b.onclick = () => {
        const pay = state.data.payments.find((p) => p.id === b.dataset.revPay);
        if (!pay) return;
        openConfirmModal(
          `Reverse Payment ${pay.receiptNumber}?`,
          'Reverses invoice settlement, party balance, account balance, and posts counter ledger entries.',
          'Reverse Payment',
          async () => {
            await reversePayment(state.user!.uid, biz.id, state.data, pay);
            showToast(`Payment ${pay.receiptNumber} reversed.`);
          }
        );
      };
    });
    container.querySelectorAll<HTMLButtonElement>('[data-settle-inv]').forEach((b) => {
      b.onclick = () => {
        const inv = state.data.invoices.find((i) => i.id === b.dataset.settleInv);
        if (inv) openRecordPaymentModal(inv.docType === 'purchase' ? 'payment_out' : 'payment_in', inv);
      };
    });
  };

  draw();
}
