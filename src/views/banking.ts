import { deleteAccount, recordBankTransaction, saveAccount, updateBankChequeStatus } from '../services/db';
import { closeModal, getActiveBusiness, openConfirmModal, openModal, showToast, state } from '../store';
import { Account, AccountType, ChequeStatus } from '../types';
import { escapeHtml, exportRowsToCsv, formatDate, formatINR, printHtmlDocument, todayISO } from '../utils/format';

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: 'Cash Account',
  bank: 'Bank Account',
  credit_card: 'Credit Card',
  loan: 'Loan / Overdraft',
};

const TX_TYPE_LABELS: Record<string, string> = {
  deposit: 'Deposit',
  withdrawal: 'Withdrawal',
  transfer: 'Bank Transfer',
  cheque: 'Cheque Payment',
  loan_payment: 'Loan Repayment',
  sale: 'Sale Receipt',
  purchase: 'Purchase Payment',
  payment_in: 'Payment In',
  payment_out: 'Payment Out',
  expense: 'Expense',
  income: 'Other Income',
  reversal: 'Reversal',
};

export function renderBankingView(container: HTMLElement): void {
  const biz = getActiveBusiness();
  if (!biz) return;

  const activeTab = state.subTab || 'accounts';
  const accounts = [...state.data.accounts].sort((a, b) => a.name.localeCompare(b.name));
  const bankTxs = [...state.data.bankTransactions].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const cheques = bankTxs.filter((t) => t.chequeNumber || t.txType === 'cheque');

  const totalCash = accounts.filter((a) => a.accountType === 'cash').reduce((s, a) => s + a.currentBalance, 0);
  const totalBank = accounts.filter((a) => a.accountType === 'bank').reduce((s, a) => s + a.currentBalance, 0);
  const totalCreditLoan = accounts
    .filter((a) => a.accountType === 'loan' || a.accountType === 'credit_card')
    .reduce((s, a) => s + a.currentBalance, 0);
  const pendingChequesCount = cheques.filter((c) => c.chequeStatus === 'pending').length;

  const q = state.searchQuery.trim().toLowerCase();
  const filteredTxs = q
    ? bankTxs.filter(
        (t) =>
          (t.accountName || '').toLowerCase().includes(q) ||
          (t.description || '').toLowerCase().includes(q) ||
          (t.chequeNumber || '').toLowerCase().includes(q) ||
          (t.txType || '').toLowerCase().includes(q)
      )
    : bankTxs;

  container.innerHTML = `
    <div class="space-y-6 animate-fade-in">
      <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 class="font-display font-semibold text-2xl sm:text-[28px] tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">Banking &amp; Cash</h1>
          <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Manage cash drawers, bank accounts, contra transfers, cheque clearance, and loan repayments.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" id="btn-record-bank-tx" class="apple-btn-secondary px-3.5 py-2 text-[13px] whitespace-nowrap cursor-pointer">
            + Deposit / Transfer / Cheque
          </button>
          <button type="button" id="btn-add-account" class="apple-btn-primary px-4 py-2 text-[13px] whitespace-nowrap cursor-pointer">
            + Add Account
          </button>
        </div>
      </div>

      <!-- Summary Row -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="apple-card p-5">
          <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Cash in Hand</div>
          <div class="font-display font-semibold text-2xl text-[#1D8F4E] dark:text-[#32D74B] mt-1.5 tabular-nums">${formatINR(totalCash)}</div>
        </div>
        <div class="apple-card p-5">
          <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Bank Accounts Balance</div>
          <div class="font-display font-semibold text-2xl text-[#0071E3] dark:text-[#0A84FF] mt-1.5 tabular-nums">${formatINR(totalBank)}</div>
        </div>
        <div class="apple-card p-5">
          <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Loans &amp; Credit Cards</div>
          <div class="font-display font-semibold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] mt-1.5 tabular-nums">${formatINR(totalCreditLoan)}</div>
        </div>
        <div class="apple-card p-5">
          <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Pending Cheques</div>
          <div class="font-display font-semibold text-2xl ${pendingChequesCount > 0 ? 'text-[#B26A00] dark:text-[#FFD60A]' : 'text-[#1D1D1F] dark:text-[#F5F5F7]'} mt-1.5 tabular-nums">${pendingChequesCount}</div>
        </div>
      </div>

      <!-- Tabs -->
      <div class="apple-segmented overflow-x-auto max-w-full">
        ${[
          { key: 'accounts', label: `Accounts (${accounts.length})` },
          { key: 'transactions', label: `Transactions (${bankTxs.length})` },
          { key: 'cheques', label: `Cheque Register (${cheques.length})` },
        ]
          .map(
            (t) => `
          <button type="button" data-bank-tab="${t.key}" class="cursor-pointer whitespace-nowrap ${
              activeTab === t.key ? 'active' : ''
            }">${t.label}</button>
        `
          )
          .join('')}
      </div>

      <div id="banking-tab-content"></div>
    </div>
  `;

  container.querySelectorAll('[data-bank-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.subTab = (btn as HTMLElement).dataset.bankTab || 'accounts';
      renderBankingView(container);
    });
  });

  container.querySelector('#btn-add-account')?.addEventListener('click', () => openAccountModal(biz.id));
  container.querySelector('#btn-record-bank-tx')?.addEventListener('click', () => openBankTransactionModal(biz.id, accounts));

  const body = container.querySelector('#banking-tab-content') as HTMLElement;

  if (activeTab === 'accounts') {
    body.innerHTML = accounts.length === 0
      ? `<div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">No cash or bank accounts added yet.</div>`
      : `
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        ${accounts
          .map(
            (acc) => `
          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div>
              <div class="flex items-start justify-between gap-2">
                <div>
                  <div class="text-xs font-medium text-slate-500 dark:text-slate-400">${ACCOUNT_TYPE_LABELS[acc.accountType] || acc.accountType}</div>
                  <h3 class="font-display font-bold text-base text-slate-900 dark:text-slate-100 mt-0.5">${escapeHtml(acc.name)}</h3>
                </div>
                ${acc.isDefault ? `<span class="text-xs font-medium text-blue-600 dark:text-blue-400">Default</span>` : ''}
              </div>
              <div class="font-mono font-bold text-2xl mt-3 ${acc.currentBalance < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'}">
                ${formatINR(acc.currentBalance)}
              </div>
              <div class="mt-3 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                ${acc.bankName ? `<div>Bank: <span class="text-slate-700 dark:text-slate-300">${escapeHtml(acc.bankName)}</span></div>` : ''}
                ${acc.accountNumber ? `<div>A/C No: <span class="font-mono text-slate-700 dark:text-slate-300">${escapeHtml(acc.accountNumber)}</span></div>` : ''}
                ${acc.ifsc ? `<div>IFSC: <span class="font-mono text-slate-700 dark:text-slate-300">${escapeHtml(acc.ifsc)}</span></div>` : ''}
                ${acc.upiId ? `<div>UPI: <span class="font-mono text-slate-700 dark:text-slate-300">${escapeHtml(acc.upiId)}</span></div>` : ''}
                ${(acc.overdraftLimit || 0) > 0 ? `<div>Overdraft Limit: <span class="font-mono text-slate-700 dark:text-slate-300">${formatINR(acc.overdraftLimit || 0)}</span></div>` : ''}
                ${(acc.interestRate || 0) > 0 ? `<div>Interest Rate: <span class="font-mono text-slate-700 dark:text-slate-300">${acc.interestRate}% p.a.</span></div>` : ''}
              </div>
            </div>
            <div class="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 gap-2">
              <button type="button" data-acc-statement="${acc.id}" class="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">Statement</button>
              <div class="flex items-center gap-3">
                <button type="button" data-acc-edit="${acc.id}" class="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer">Edit</button>
                ${
                  !acc.isDefault
                    ? `<button type="button" data-acc-delete="${acc.id}" class="text-xs font-medium text-red-600 hover:text-red-700 cursor-pointer">Delete</button>`
                    : ''
                }
              </div>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    `;

    body.querySelectorAll('[data-acc-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const acc = accounts.find((a) => a.id === (btn as HTMLElement).dataset.accEdit);
        if (acc) openAccountModal(biz.id, acc);
      });
    });

    body.querySelectorAll('[data-acc-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const acc = accounts.find((a) => a.id === (btn as HTMLElement).dataset.accDelete);
        if (!acc) return;
        openConfirmModal('Delete Account', `Delete "${escapeHtml(acc.name)}"? Existing transaction history will remain in records.`, 'Delete Account', async () => {
          await deleteAccount(biz.id, acc.id);
          showToast('Account deleted.');
        });
      });
    });

    body.querySelectorAll('[data-acc-statement]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const acc = accounts.find((a) => a.id === (btn as HTMLElement).dataset.accStatement);
        if (acc) openAccountStatementModal(biz.name, acc, bankTxs);
      });
    });
  } else if (activeTab === 'transactions') {
    body.innerHTML = `
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div class="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div class="text-sm font-semibold text-slate-900 dark:text-slate-100">Cash &amp; Bank Transaction Ledger</div>
          <button type="button" id="btn-export-bank-csv" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">Export CSV</button>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th class="px-4 py-3">Date</th>
                <th class="px-4 py-3">Account</th>
                <th class="px-4 py-3">Type</th>
                <th class="px-4 py-3">Description / Cheque</th>
                <th class="px-4 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              ${
                filteredTxs.length === 0
                  ? `<tr><td colspan="5" class="px-4 py-10 text-center text-slate-500">No bank or cash transactions recorded yet.</td></tr>`
                  : filteredTxs
                      .map((t) => {
                        const isInflow = ['deposit', 'sale', 'payment_in', 'income'].includes(t.txType);
                        return `
                      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td class="px-4 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300">${formatDate(t.date)}</td>
                        <td class="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                          ${escapeHtml(t.accountName)}
                          ${t.toAccountName ? `<span class="text-xs text-slate-400"> → ${escapeHtml(t.toAccountName)}</span>` : ''}
                        </td>
                        <td class="px-4 py-3 text-slate-600 dark:text-slate-300">${escapeHtml(TX_TYPE_LABELS[t.txType] || t.txType)}</td>
                        <td class="px-4 py-3 text-slate-600 dark:text-slate-300">
                          ${escapeHtml(t.description || '—')}
                          ${t.chequeNumber ? `<div class="text-xs font-mono text-slate-400">Chq #${escapeHtml(t.chequeNumber)} (${escapeHtml(t.chequeStatus || 'pending')})</div>` : ''}
                        </td>
                        <td class="px-4 py-3 text-right font-mono font-semibold whitespace-nowrap ${
                          isInflow ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                        }">
                          ${isInflow ? '+' : '-'}${formatINR(t.amount)}
                        </td>
                      </tr>
                    `;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    body.querySelector('#btn-export-bank-csv')?.addEventListener('click', () => {
      exportRowsToCsv(
        `bank-transactions-${todayISO()}.csv`,
        ['Date', 'Account', 'To Account', 'Type', 'Cheque No', 'Cheque Status', 'Description', 'Amount'],
        filteredTxs.map((t) => [t.date, t.accountName, t.toAccountName || '', t.txType, t.chequeNumber || '', t.chequeStatus || '', t.description || '', t.amount])
      );
      showToast('Bank transactions exported to CSV.');
    });
  } else {
    // Cheque Register
    body.innerHTML = `
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div class="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div class="text-sm font-semibold text-slate-900 dark:text-slate-100">Cheque Tracking &amp; Clearance Register</div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th class="px-4 py-3">Date</th>
                <th class="px-4 py-3">Cheque #</th>
                <th class="px-4 py-3">Account</th>
                <th class="px-4 py-3">Particulars</th>
                <th class="px-4 py-3 text-right">Amount</th>
                <th class="px-4 py-3">Status</th>
                <th class="px-4 py-3 text-right">Update</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              ${
                cheques.length === 0
                  ? `<tr><td colspan="7" class="px-4 py-10 text-center text-slate-500">No cheque entries recorded yet. Record a Cheque payment or Cheque transaction to track clearance here.</td></tr>`
                  : cheques
                      .map((c) => {
                        const statusColor =
                          c.chequeStatus === 'cleared'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : c.chequeStatus === 'bounced'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-600 dark:text-amber-400';
                        return `
                      <tr>
                        <td class="px-4 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300">${formatDate(c.date)}</td>
                        <td class="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-slate-100">${escapeHtml(c.chequeNumber || 'N/A')}</td>
                        <td class="px-4 py-3 text-slate-700 dark:text-slate-300">${escapeHtml(c.accountName)}</td>
                        <td class="px-4 py-3 text-slate-600 dark:text-slate-300">${escapeHtml(c.description || '—')}</td>
                        <td class="px-4 py-3 text-right font-mono font-semibold">${formatINR(c.amount)}</td>
                        <td class="px-4 py-3 font-semibold capitalize ${statusColor}">${escapeHtml(c.chequeStatus || 'pending')}</td>
                        <td class="px-4 py-3 text-right whitespace-nowrap">
                          <select data-chq-status="${c.id}" class="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-slate-700 dark:text-slate-200">
                            <option value="pending" ${c.chequeStatus === 'pending' ? 'selected' : ''}>Pending</option>
                            <option value="cleared" ${c.chequeStatus === 'cleared' ? 'selected' : ''}>Cleared</option>
                            <option value="bounced" ${c.chequeStatus === 'bounced' ? 'selected' : ''}>Bounced</option>
                          </select>
                        </td>
                      </tr>
                    `;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-chq-status]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const selectEl = sel as HTMLSelectElement;
        const txId = selectEl.dataset.chqStatus!;
        try {
          await updateBankChequeStatus(biz.id, txId, selectEl.value as ChequeStatus);
          showToast(`Cheque status updated to ${selectEl.value}.`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to update cheque status', 'error');
        }
      });
    });
  }
}

function openAccountModal(businessId: string, existing?: Account): void {
  const uid = state.user?.uid;
  if (!uid) return;

  openModal(
    existing ? 'Edit Account' : 'Add Cash / Bank / Loan Account',
    `
      <form id="account-form" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Account Name *</label>
            <input name="name" required value="${escapeHtml(existing?.name || '')}" placeholder="e.g. SBI Current Account" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Account Type *</label>
            <select name="accountType" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100">
              <option value="bank" ${existing?.accountType === 'bank' || !existing ? 'selected' : ''}>Bank Account</option>
              <option value="cash" ${existing?.accountType === 'cash' ? 'selected' : ''}>Cash Account</option>
              <option value="credit_card" ${existing?.accountType === 'credit_card' ? 'selected' : ''}>Credit Card</option>
              <option value="loan" ${existing?.accountType === 'loan' ? 'selected' : ''}>Loan / Overdraft</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Bank / Institution Name</label>
            <input name="bankName" value="${escapeHtml(existing?.bankName || '')}" placeholder="HDFC / SBI / ICICI" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Account Number</label>
            <input name="accountNumber" value="${escapeHtml(existing?.accountNumber || '')}" placeholder="Account / Loan number" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">IFSC Code</label>
            <input name="ifsc" value="${escapeHtml(existing?.ifsc || '')}" placeholder="HDFC0001234" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">UPI ID</label>
            <input name="upiId" value="${escapeHtml(existing?.upiId || '')}" placeholder="business@upi" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">${existing ? 'Current Balance (₹)' : 'Opening Balance (₹)'}</label>
            <input name="openingBalance" type="number" step="0.01" value="${existing ? existing.currentBalance : 0}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Overdraft / Credit Limit (₹)</label>
            <input name="overdraftLimit" type="number" step="0.01" value="${existing?.overdraftLimit || 0}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Interest Rate (% p.a. for Loans)</label>
            <input name="interestRate" type="number" step="0.01" value="${existing?.interestRate || 0}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
          </div>
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <button type="button" data-close-modal class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer">${existing ? 'Update Account' : 'Create Account'}</button>
        </div>
      </form>
    `,
    (el) => {
      const form = el.querySelector('#account-form') as HTMLFormElement;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const bal = Number(fd.get('openingBalance') || 0);
        try {
          await saveAccount(uid, businessId, {
            id: existing?.id,
            name: String(fd.get('name') || ''),
            accountType: String(fd.get('accountType') || 'bank') as AccountType,
            bankName: String(fd.get('bankName') || ''),
            accountNumber: String(fd.get('accountNumber') || ''),
            ifsc: String(fd.get('ifsc') || ''),
            upiId: String(fd.get('upiId') || ''),
            openingBalance: existing ? existing.openingBalance : bal,
            currentBalance: bal,
            overdraftLimit: Number(fd.get('overdraftLimit') || 0),
            interestRate: Number(fd.get('interestRate') || 0),
            isDefault: existing?.isDefault || false,
          });
          closeModal();
          showToast(existing ? 'Account updated.' : 'Account created.');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to save account', 'error');
        }
      });
    }
  );
}

function openBankTransactionModal(businessId: string, accounts: Account[]): void {
  const uid = state.user?.uid;
  if (!uid) return;
  if (accounts.length === 0) {
    showToast('Create at least one Cash or Bank account first.', 'error');
    return;
  }

  const accOptions = accounts.map((a) => `<option value="${a.id}">${escapeHtml(a.name)} (${formatINR(a.currentBalance)})</option>`).join('');

  openModal(
    'Record Banking / Cash Transaction',
    `
      <form id="bank-tx-form" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Transaction Type *</label>
            <select name="txType" id="bank-tx-type" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100">
              <option value="deposit">Cash / Capital Deposit</option>
              <option value="withdrawal">Withdrawal / Owner Drawings</option>
              <option value="transfer">Inter-Account Transfer (Contra)</option>
              <option value="cheque">Cheque Issue</option>
              <option value="loan_payment">Loan EMI / Repayment</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Date *</label>
            <input name="date" type="date" required value="${todayISO()}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">From / Primary Account *</label>
            <select name="accountId" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100">${accOptions}</select>
          </div>
          <div id="to-account-wrap" class="hidden">
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Destination Account *</label>
            <select name="toAccountId" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100">${accOptions}</select>
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Amount (₹) *</label>
            <input name="amount" type="number" step="0.01" min="0.01" required placeholder="0.00" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
          </div>
          <div id="cheque-no-wrap" class="hidden">
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Cheque Number</label>
            <input name="chequeNumber" placeholder="6-digit cheque number" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Narration / Description</label>
          <input name="description" placeholder="e.g. Cash deposited to HDFC Bank" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <button type="button" data-close-modal class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer">Save Transaction</button>
        </div>
      </form>
    `,
    (el) => {
      const typeSel = el.querySelector('#bank-tx-type') as HTMLSelectElement;
      const toWrap = el.querySelector('#to-account-wrap') as HTMLElement;
      const chqWrap = el.querySelector('#cheque-no-wrap') as HTMLElement;
      const syncFields = () => {
        toWrap.classList.toggle('hidden', typeSel.value !== 'transfer');
        chqWrap.classList.toggle('hidden', typeSel.value !== 'cheque');
      };
      typeSel.addEventListener('change', syncFields);
      syncFields();

      const form = el.querySelector('#bank-tx-form') as HTMLFormElement;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        try {
          await recordBankTransaction(uid, businessId, accounts, {
            accountId: String(fd.get('accountId') || ''),
            toAccountId: String(fd.get('toAccountId') || ''),
            txType: String(fd.get('txType') || 'deposit') as 'deposit' | 'withdrawal' | 'transfer' | 'cheque' | 'loan_payment',
            amount: Number(fd.get('amount') || 0),
            date: String(fd.get('date') || todayISO()),
            chequeNumber: String(fd.get('chequeNumber') || ''),
            chequeStatus: fd.get('txType') === 'cheque' ? 'pending' : 'none',
            description: String(fd.get('description') || ''),
          });
          closeModal();
          showToast('Transaction recorded and books updated.');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to record transaction', 'error');
        }
      });
    }
  );
}

function openAccountStatementModal(bizName: string, acc: Account, allTxs: typeof state.data.bankTransactions): void {
  const rows = allTxs
    .filter((t) => t.accountId === acc.id || t.toAccountId === acc.id)
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  let running = acc.openingBalance;
  const computed = rows.map((t) => {
    const isCredit =
      t.toAccountId === acc.id ||
      (t.accountId === acc.id && ['deposit', 'sale', 'payment_in', 'income'].includes(t.txType));
    running = isCredit ? running + t.amount : running - t.amount;
    return { t, isCredit, balance: running };
  });

  openModal(
    `Account Statement — ${acc.name}`,
    `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div class="text-xs text-slate-500 dark:text-slate-400">
            Opening Balance: <span class="font-mono font-semibold text-slate-900 dark:text-slate-100">${formatINR(acc.openingBalance)}</span>
            · Closing Balance: <span class="font-mono font-semibold text-blue-600 dark:text-blue-400">${formatINR(acc.currentBalance)}</span>
          </div>
          <button type="button" id="btn-print-acc-stmt" class="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer">Print Statement</button>
        </div>
        <div class="overflow-x-auto max-h-[55vh]">
          <table class="w-full text-xs">
            <thead>
              <tr class="bg-slate-50 dark:bg-slate-800/60 text-left text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <th class="px-3 py-2">Date</th>
                <th class="px-3 py-2">Particulars</th>
                <th class="px-3 py-2 text-right">In (+)</th>
                <th class="px-3 py-2 text-right">Out (-)</th>
                <th class="px-3 py-2 text-right">Balance</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              ${
                computed.length === 0
                  ? `<tr><td colspan="5" class="px-3 py-8 text-center text-slate-500">No entries for this account.</td></tr>`
                  : computed
                      .map(
                        ({ t, isCredit, balance }) => `
                      <tr>
                        <td class="px-3 py-2 whitespace-nowrap">${formatDate(t.date)}</td>
                        <td class="px-3 py-2">${escapeHtml(t.description || t.txType)}</td>
                        <td class="px-3 py-2 text-right font-mono text-emerald-700 dark:text-emerald-400">${isCredit ? formatINR(t.amount) : '—'}</td>
                        <td class="px-3 py-2 text-right font-mono text-red-600 dark:text-red-400">${!isCredit ? formatINR(t.amount) : '—'}</td>
                        <td class="px-3 py-2 text-right font-mono font-semibold">${formatINR(balance)}</td>
                      </tr>
                    `
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `,
    (el) => {
      el.querySelector('#btn-print-acc-stmt')?.addEventListener('click', () => {
        const html = `
          <h2>${escapeHtml(bizName)} — Account Statement</h2>
          <p class="muted">${escapeHtml(acc.name)} ${acc.accountNumber ? `(${escapeHtml(acc.accountNumber)})` : ''} · Current Balance: ${formatINR(acc.currentBalance)}</p>
          <table class="mt-4">
            <thead><tr><th>Date</th><th>Particulars</th><th class="text-right">In (+)</th><th class="text-right">Out (-)</th><th class="text-right">Balance</th></tr></thead>
            <tbody>
              <tr><td colspan="4" class="font-bold">Opening Balance</td><td class="text-right font-mono font-bold">${formatINR(acc.openingBalance)}</td></tr>
              ${computed
                .map(
                  ({ t, isCredit, balance }) => `
                <tr>
                  <td>${formatDate(t.date)}</td>
                  <td>${escapeHtml(t.description || t.txType)}</td>
                  <td class="text-right font-mono">${isCredit ? formatINR(t.amount) : ''}</td>
                  <td class="text-right font-mono">${!isCredit ? formatINR(t.amount) : ''}</td>
                  <td class="text-right font-mono font-bold">${formatINR(balance)}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        `;
        printHtmlDocument(`Statement-${acc.name}`, html);
      });
    },
    'max-w-3xl'
  );
}
