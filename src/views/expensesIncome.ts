import { deleteExpense, deleteIncome, saveExpense, saveIncome } from '../services/db';
import { closeModal, getActiveBusiness, openConfirmModal, openModal, showToast, state } from '../store';
import { EXPENSE_CATEGORIES, Expense, GST_RATES, INCOME_CATEGORIES, Income, PAYMENT_METHODS } from '../types';
import { renderEmptyState, renderPaginationBar } from '../ui/components';
import { icon } from '../ui/icons';
import { escapeHtml, exportRowsToCsv, formatDate, formatINR, round2, todayISO } from '../utils/format';

export function openExpenseModal(existing?: Expense): void {
  const biz = getActiveBusiness();
  if (!biz || !state.user) return;
  openModal(
    existing ? 'Edit Expense' : 'Record Business Expense',
    `
      <form id="expense-form" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Expense Category *</label>
            <select name="category" class="apple-input w-full px-3 py-2 text-sm">
              ${EXPENSE_CATEGORIES.map((c) => `<option value="${c}" ${existing?.category === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Date *</label>
            <input name="date" type="date" required value="${escapeHtml(existing?.date || todayISO())}" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Description *</label>
            <input name="description" required maxlength="300" value="${escapeHtml(existing?.description || '')}" placeholder="e.g. Monthly shop rent / Staff salary" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Base Amount (₹) *</label>
            <input name="amount" type="number" step="0.01" min="0" required value="${existing?.amount ?? ''}" class="apple-input w-full px-3 py-2 text-sm font-semibold tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">GST Rate % (If applicable)</label>
            <select name="gstRate" class="apple-input w-full px-3 py-2 text-sm tabular-nums">
              ${GST_RATES.map((g) => `<option value="${g}" ${(existing?.gstRate || 0) === g ? 'selected' : ''}>${g}%</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Payment Method</label>
            <select name="paymentMethod" class="apple-input w-full px-3 py-2 text-sm">
              ${PAYMENT_METHODS.map((m) => `<option value="${m}" ${existing?.paymentMethod === m ? 'selected' : ''}>${m}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Paid From Account</label>
            <select name="accountId" class="apple-input w-full px-3 py-2 text-sm">
              ${state.data.accounts.map((a) => `<option value="${a.id}" ${existing?.accountId === a.id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Vendor Name (Optional)</label>
            <input name="vendorName" value="${escapeHtml(existing?.vendorName || '')}" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Vendor GSTIN (For ITC)</label>
            <input name="vendorGstin" maxlength="15" value="${escapeHtml(existing?.vendorGstin || '')}" class="apple-input w-full px-3 py-2 text-sm uppercase tabular-nums" />
          </div>
        </div>
        <label class="flex items-center gap-2 text-xs text-[#6E6E73] dark:text-[#A1A1A6] cursor-pointer">
          <input type="checkbox" name="itcEligible" ${existing?.itcEligible ? 'checked' : ''} class="rounded border-black/20 dark:border-white/20 accent-[#0071E3]" />
          <span>Eligible for GST Input Tax Credit (ITC) in GSTR-2 / GSTR-3B</span>
        </label>
        <div class="flex justify-end gap-2.5 pt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
          <button type="button" data-close-modal class="apple-btn-secondary px-4 py-2 text-[13px] cursor-pointer">Cancel</button>
          <button type="submit" class="apple-btn-primary px-5 py-2 text-[13px] cursor-pointer">Save Expense</button>
        </div>
      </form>
    `,
    (body) => {
      const form = body.querySelector('#expense-form') as HTMLFormElement;
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const amount = Number(fd.get('amount') || 0);
        const gstRate = Number(fd.get('gstRate') || 0);
        const gstAmount = round2((amount * gstRate) / 100);
        await saveExpense(state.user!.uid, biz.id, state.data, {
          id: existing?.id,
          category: String(fd.get('category') || 'Other Expenses'),
          description: String(fd.get('description') || ''),
          amount,
          gstRate,
          gstAmount,
          totalAmount: round2(amount + gstAmount),
          itcEligible: fd.get('itcEligible') === 'on',
          vendorName: String(fd.get('vendorName') || ''),
          vendorGstin: String(fd.get('vendorGstin') || ''),
          date: String(fd.get('date') || todayISO()),
          paymentMethod: String(fd.get('paymentMethod') || 'Cash'),
          accountId: String(fd.get('accountId') || ''),
          referenceNo: '',
        });
        closeModal();
        showToast('Expense saved & accounts updated.');
      };
    },
    'max-w-xl'
  );
}

export function openIncomeModal(existing?: Income): void {
  const biz = getActiveBusiness();
  if (!biz || !state.user) return;
  openModal(
    existing ? 'Edit Other Income' : 'Record Other Income',
    `
      <form id="income-form" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Income Category *</label>
            <select name="category" class="apple-input w-full px-3 py-2 text-sm">
              ${INCOME_CATEGORIES.map((c) => `<option value="${c}" ${existing?.category === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Date *</label>
            <input name="date" type="date" required value="${escapeHtml(existing?.date || todayISO())}" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Description *</label>
            <input name="description" required maxlength="300" value="${escapeHtml(existing?.description || '')}" placeholder="e.g. FD Interest / Brand Incentive" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Amount (₹) *</label>
            <input name="amount" type="number" step="0.01" min="0.01" required value="${existing?.amount ?? ''}" class="apple-input w-full px-3 py-2 text-sm font-semibold tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Payment Method</label>
            <select name="paymentMethod" class="apple-input w-full px-3 py-2 text-sm">
              ${PAYMENT_METHODS.map((m) => `<option value="${m}" ${existing?.paymentMethod === m ? 'selected' : ''}>${m}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Deposit To Account</label>
            <select name="accountId" class="apple-input w-full px-3 py-2 text-sm">
              ${state.data.accounts.map((a) => `<option value="${a.id}" ${existing?.accountId === a.id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Reference No</label>
            <input name="referenceNo" value="${escapeHtml(existing?.referenceNo || '')}" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
        </div>
        <div class="flex justify-end gap-2.5 pt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
          <button type="button" data-close-modal class="apple-btn-secondary px-4 py-2 text-[13px] cursor-pointer">Cancel</button>
          <button type="submit" class="apple-btn-primary px-5 py-2 text-[13px] cursor-pointer">Save Income</button>
        </div>
      </form>
    `,
    (body) => {
      const form = body.querySelector('#income-form') as HTMLFormElement;
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        await saveIncome(state.user!.uid, biz.id, state.data, {
          id: existing?.id,
          category: String(fd.get('category') || 'Miscellaneous Income'),
          description: String(fd.get('description') || ''),
          amount: Number(fd.get('amount') || 0),
          date: String(fd.get('date') || todayISO()),
          paymentMethod: String(fd.get('paymentMethod') || 'Cash'),
          accountId: String(fd.get('accountId') || ''),
          referenceNo: String(fd.get('referenceNo') || ''),
        });
        closeModal();
        showToast('Other income recorded.');
      };
    },
    'max-w-xl'
  );
}

export function renderExpensesView(container: HTMLElement): void {
  const biz = getActiveBusiness();
  if (!biz) return;

  let catFilter = 'all';
  let localQuery = '';
  let page = 1;
  let pageSize = 20;

  const draw = () => {
    const today = todayISO();
    const monthPrefix = today.slice(0, 7);
    const q = (localQuery || state.searchQuery).trim().toLowerCase();
    const list = state.data.expenses
      .filter((e) => (catFilter === 'all' ? true : e.category === catFilter))
      .filter(
        (e) =>
          !q ||
          e.description.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          (e.vendorName || '').toLowerCase().includes(q)
      )
      .sort((a, b) => b.date.localeCompare(a.date));

    const totalAll = round2(list.reduce((s, e) => s + e.totalAmount, 0));
    const todaySum = round2(state.data.expenses.filter((e) => e.date === today).reduce((s, e) => s + e.totalAmount, 0));
    const monthSum = round2(state.data.expenses.filter((e) => e.date.startsWith(monthPrefix)).reduce((s, e) => s + e.totalAmount, 0));
    const itcTotal = round2(state.data.expenses.filter((e) => e.itcEligible).reduce((s, e) => s + (e.gstAmount || 0), 0));

    const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
    if (page > totalPages) page = totalPages;
    const pageRows = list.slice((page - 1) * pageSize, page * pageSize);

    container.innerHTML = `
      <div class="space-y-6 animate-fade-in">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 class="font-display font-semibold text-2xl sm:text-[28px] tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">Expenses</h1>
            <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Track Rent, Electricity, Salaries, Transport, GST ITC &amp; Category spending</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="btn-export-exp-csv" class="apple-btn-secondary px-3.5 py-2 text-[13px] inline-flex items-center gap-1.5 cursor-pointer">
              ${icon('download', 'w-4 h-4')}
              <span>Export CSV</span>
            </button>
            <button type="button" id="btn-add-expense" class="apple-btn-primary px-4 py-2 text-[13px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
              ${icon('plus', 'w-4 h-4')}
              <span>Add Expense</span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Filtered Total</div>
            <div class="font-display font-semibold text-2xl text-[#D93025] dark:text-[#FF453A] mt-1.5 tabular-nums">${formatINR(totalAll)}</div>
          </div>
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Today's Expenses</div>
            <div class="font-display font-semibold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] mt-1.5 tabular-nums">${formatINR(todaySum)}</div>
          </div>
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">This Month</div>
            <div class="font-display font-semibold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] mt-1.5 tabular-nums">${formatINR(monthSum)}</div>
          </div>
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Eligible GST ITC</div>
            <div class="font-display font-semibold text-2xl text-[#1D8F4E] dark:text-[#32D74B] mt-1.5 tabular-nums">${formatINR(itcTotal)}</div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="relative flex-1 sm:max-w-xs">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-[#86868B] pointer-events-none">${icon('search', 'w-4 h-4')}</span>
            <input id="exp-local-search" type="search" value="${escapeHtml(localQuery)}" placeholder="Search description, vendor..." class="apple-input w-full pl-9 pr-3 py-1.5 text-[13px]" />
          </div>
          <select id="exp-cat-filter" class="apple-input px-3 py-1.5 text-[13px]">
            <option value="all">All Categories</option>
            ${EXPENSE_CATEGORIES.map((c) => `<option value="${c}" ${catFilter === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>

        <div class="apple-table-wrap">
          <div class="overflow-x-auto">
            <table class="apple-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Category</th>
                  <th>Description &amp; Vendor</th>
                  <th>Mode</th>
                  <th class="text-right">GST</th>
                  <th class="text-right">Total</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${
                  pageRows.length === 0
                    ? `<tr><td colspan="7">${renderEmptyState('expenses', 'No expenses recorded', 'Log operating costs like rent, electricity, salaries, and freight to calculate true net profit.')}</td></tr>`
                    : pageRows
                        .map(
                          (e) => `
                      <tr>
                        <td class="tabular-nums text-[13px] whitespace-nowrap">${formatDate(e.date)}</td>
                        <td class="text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap">${escapeHtml(e.category)}</td>
                        <td class="text-[13px] text-[#1D1D1F] dark:text-[#F5F5F7]">
                          <div>${escapeHtml(e.description)}</div>
                          ${e.vendorName ? `<div class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6]">${escapeHtml(e.vendorName)}${e.vendorGstin ? ` · ${escapeHtml(e.vendorGstin)}` : ''}</div>` : ''}
                        </td>
                        <td class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] whitespace-nowrap">${escapeHtml(e.paymentMethod)}</td>
                        <td class="text-right tabular-nums text-[13px] text-[#6E6E73] dark:text-[#A1A1A6]">${e.gstAmount ? `${formatINR(e.gstAmount)}${e.itcEligible ? ' (ITC)' : ''}` : '—'}</td>
                        <td class="text-right tabular-nums text-[13px] font-semibold text-[#D93025] dark:text-[#FF453A] whitespace-nowrap">${formatINR(e.totalAmount)}</td>
                        <td class="text-right whitespace-nowrap text-xs space-x-3">
                          <button type="button" data-edit-exp="${e.id}" class="font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">Edit</button>
                          <button type="button" data-del-exp="${e.id}" class="font-medium text-[#D93025] dark:text-[#FF453A] hover:underline cursor-pointer">Delete</button>
                        </td>
                      </tr>`
                        )
                        .join('')
                }
              </tbody>
            </table>
          </div>
          ${renderPaginationBar(list.length, page, pageSize, 'exp')}
        </div>
      </div>
    `;

    (container.querySelector('#btn-add-expense') as HTMLButtonElement).onclick = () => openExpenseModal();
    (container.querySelector('#btn-export-exp-csv') as HTMLButtonElement).onclick = () => {
      exportRowsToCsv(
        'expenses.csv',
        ['Date', 'Category', 'Description', 'Vendor', 'Vendor GSTIN', 'Mode', 'Base Amount', 'GST', 'ITC Eligible', 'Total'],
        list.map((e) => [e.date, e.category, e.description, e.vendorName || '', e.vendorGstin || '', e.paymentMethod, e.amount, e.gstAmount || 0, e.itcEligible ? 'Yes' : 'No', e.totalAmount])
      );
      showToast('Exported expenses to CSV.');
    };
    const searchEl = container.querySelector('#exp-local-search') as HTMLInputElement;
    searchEl.oninput = () => {
      localQuery = searchEl.value;
      page = 1;
      draw();
      const next = container.querySelector('#exp-local-search') as HTMLInputElement | null;
      if (next) {
        next.focus();
        next.setSelectionRange(localQuery.length, localQuery.length);
      }
    };
    (container.querySelector('#exp-cat-filter') as HTMLSelectElement).onchange = (e) => {
      catFilter = (e.target as HTMLSelectElement).value;
      page = 1;
      draw();
    };
    const prevBtn = container.querySelector('#exp-prev') as HTMLButtonElement | null;
    const nextBtn = container.querySelector('#exp-next') as HTMLButtonElement | null;
    const sizeSel = container.querySelector('#exp-pagesize') as HTMLSelectElement | null;
    if (prevBtn) prevBtn.onclick = () => { if (page > 1) { page -= 1; draw(); } };
    if (nextBtn) nextBtn.onclick = () => { if (page < totalPages) { page += 1; draw(); } };
    if (sizeSel) sizeSel.onchange = () => { pageSize = Number(sizeSel.value) || 20; page = 1; draw(); };
    container.querySelectorAll<HTMLButtonElement>('[data-edit-exp]').forEach((b) => {
      b.onclick = () => {
        const exp = state.data.expenses.find((x) => x.id === b.dataset.editExp);
        if (exp) openExpenseModal(exp);
      };
    });
    container.querySelectorAll<HTMLButtonElement>('[data-del-exp]').forEach((b) => {
      b.onclick = () => {
        const exp = state.data.expenses.find((x) => x.id === b.dataset.delExp);
        if (!exp) return;
        openConfirmModal('Delete Expense?', 'Deletes this expense and posts a reversal entry to restore the account balance and ledger.', 'Delete & Reverse', async () => {
          await deleteExpense(state.user!.uid, biz.id, state.data, exp);
          showToast('Expense deleted & reversed.');
        });
      };
    });
  };
  draw();
}

export function renderIncomesView(container: HTMLElement): void {
  const biz = getActiveBusiness();
  if (!biz) return;

  const today = todayISO();
  const monthPrefix = today.slice(0, 7);
  const list = [...state.data.incomes].sort((a, b) => b.date.localeCompare(a.date));
  const totalAll = round2(list.reduce((s, i) => s + i.amount, 0));
  const todaySum = round2(list.filter((i) => i.date === today).reduce((s, i) => s + i.amount, 0));
  const monthSum = round2(list.filter((i) => i.date.startsWith(monthPrefix)).reduce((s, i) => s + i.amount, 0));

  container.innerHTML = `
    <div class="space-y-6 animate-fade-in">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="font-display font-semibold text-2xl sm:text-[28px] tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">Other Income</h1>
          <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Track Interest, Commission, Rental &amp; Miscellaneous business incomes</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" id="btn-export-inc-csv" class="apple-btn-secondary px-3.5 py-2 text-[13px] inline-flex items-center gap-1.5 cursor-pointer">
            ${icon('download', 'w-4 h-4')}
            <span>Export CSV</span>
          </button>
          <button type="button" id="btn-add-income" class="apple-btn-primary px-4 py-2 text-[13px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
            ${icon('plus', 'w-4 h-4')}
            <span>Add Other Income</span>
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div class="apple-card p-5">
          <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Total Other Income</div>
          <div class="font-display font-semibold text-2xl text-[#1D8F4E] dark:text-[#32D74B] mt-1.5 tabular-nums">${formatINR(totalAll)}</div>
        </div>
        <div class="apple-card p-5">
          <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Today's Other Income</div>
          <div class="font-display font-semibold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] mt-1.5 tabular-nums">${formatINR(todaySum)}</div>
        </div>
        <div class="apple-card p-5">
          <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">This Month</div>
          <div class="font-display font-semibold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] mt-1.5 tabular-nums">${formatINR(monthSum)}</div>
        </div>
      </div>

      <div class="apple-table-wrap">
        <div class="overflow-x-auto">
          <table class="apple-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Category</th>
                <th>Description</th>
                <th>Mode</th>
                <th class="text-right">Amount</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${
                list.length === 0
                  ? `<tr><td colspan="6">${renderEmptyState('incomes', 'No other income recorded', 'Record commissions, interest, rental receipts, or brand incentives here.')}</td></tr>`
                  : list
                      .map(
                        (inc) => `
                    <tr>
                      <td class="tabular-nums text-[13px] whitespace-nowrap">${formatDate(inc.date)}</td>
                      <td class="text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap">${escapeHtml(inc.category)}</td>
                      <td class="text-[13px] text-[#1D1D1F] dark:text-[#F5F5F7]">${escapeHtml(inc.description)}</td>
                      <td class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] whitespace-nowrap">${escapeHtml(inc.paymentMethod)}</td>
                      <td class="text-right tabular-nums text-[13px] font-semibold text-[#1D8F4E] dark:text-[#32D74B] whitespace-nowrap">${formatINR(inc.amount)}</td>
                      <td class="text-right whitespace-nowrap text-xs space-x-3">
                        <button type="button" data-edit-inc="${inc.id}" class="font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">Edit</button>
                        <button type="button" data-del-inc="${inc.id}" class="font-medium text-[#D93025] dark:text-[#FF453A] hover:underline cursor-pointer">Delete</button>
                      </td>
                    </tr>`
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  (container.querySelector('#btn-add-income') as HTMLButtonElement).onclick = () => openIncomeModal();
  (container.querySelector('#btn-export-inc-csv') as HTMLButtonElement).onclick = () => {
    exportRowsToCsv(
      'other-income.csv',
      ['Date', 'Category', 'Description', 'Mode', 'Reference', 'Amount'],
      list.map((i) => [i.date, i.category, i.description, i.paymentMethod, i.referenceNo || '', i.amount])
    );
    showToast('Exported other income to CSV.');
  };
  container.querySelectorAll<HTMLButtonElement>('[data-edit-inc]').forEach((b) => {
    b.onclick = () => {
      const inc = state.data.incomes.find((x) => x.id === b.dataset.editInc);
      if (inc) openIncomeModal(inc);
    };
  });
  container.querySelectorAll<HTMLButtonElement>('[data-del-inc]').forEach((b) => {
    b.onclick = () => {
      const inc = state.data.incomes.find((x) => x.id === b.dataset.delInc);
      if (!inc) return;
      openConfirmModal('Delete Income Entry?', 'Removes this income entry and posts a ledger reversal.', 'Delete & Reverse', async () => {
        await deleteIncome(state.user!.uid, biz.id, state.data, inc);
        showToast('Income deleted & reversed.');
      });
    };
  });
}
