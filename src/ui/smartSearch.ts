import { saveParty, saveProduct } from '../services/db';
import { closeSubModal, getActiveBusiness, navigate, openSubModal, showToast, state } from '../store';
import {
  ALL_MODULES,
  DOC_TYPE_LABELS,
  GST_RATES,
  INDIAN_STATES,
  ModuleKey,
  Party,
  Product,
  PRODUCT_UNITS,
} from '../types';
import { escapeHtml, formatDate, formatINR } from '../utils/format';
import { avatarTone, getInitials, highlightMatch } from './components';
import { icon } from './icons';

export interface SearchHit {
  category: 'Customers' | 'Suppliers' | 'Products' | 'Invoices' | 'Payments' | 'Expenses' | 'Accounts' | 'Reports & Pages';
  id: string;
  title: string;
  subtitle: string;
  metaRight?: string;
  metaTone?: 'green' | 'red' | 'blue' | 'muted';
  iconName: string;
  actionType: 'invoice' | 'party' | 'product' | 'route';
  route?: ModuleKey;
  subTab?: string;
  recordId?: string;
}

const REPORT_SHORTCUTS: Array<{ title: string; subtitle: string; route: ModuleKey; subTab: string; keywords: string }> = [
  { title: 'Profit & Loss Statement', subtitle: 'Accounting · Financial Report', route: 'accounting', subTab: 'pnl', keywords: 'pnl profit loss income statement' },
  { title: 'Balance Sheet', subtitle: 'Accounting · Assets & Liabilities', route: 'accounting', subTab: 'bs', keywords: 'balance sheet assets equity' },
  { title: 'GSTR-1 Outward Supplies', subtitle: 'GST Compliance · B2B & B2C', route: 'gst', subTab: 'gstr1', keywords: 'gst gstr1 tax return' },
  { title: 'GSTR-3B Summary', subtitle: 'GST Compliance · Net Tax Payable', route: 'gst', subTab: 'gstr3b', keywords: 'gst gstr3b itc payable' },
  { title: 'Quotations & Estimates', subtitle: 'Sales · Quotes & Proforma', route: 'billing', subTab: 'quotation', keywords: 'quotation estimate proforma quote' },
  { title: 'Low Stock & Inventory Alerts', subtitle: 'Inventory · Reorder Monitor', route: 'inventory', subTab: 'products', keywords: 'low stock reorder inventory alert' },
  { title: 'Cash Flow Statement', subtitle: 'Accounting · Operating Cash', route: 'accounting', subTab: 'cashflow', keywords: 'cash flow statement liquidity' },
  { title: 'Business Reports Hub', subtitle: '18 Exportable Business Reports', route: 'reports', subTab: '', keywords: 'reports export csv excel sales report' },
];

export function runGlobalSearch(rawQuery: string): SearchHit[] {
  const q = rawQuery.trim().toLowerCase();
  const hits: SearchHit[] = [];

  if (!q) {
    // Quick jump suggestions when empty
    for (const r of REPORT_SHORTCUTS.slice(0, 5)) {
      hits.push({
        category: 'Reports & Pages',
        id: `rep_${r.title}`,
        title: r.title,
        subtitle: r.subtitle,
        iconName: r.route,
        actionType: 'route',
        route: r.route,
        subTab: r.subTab,
      });
    }
    return hits;
  }

  // 1. Customers & Suppliers
  let custCount = 0;
  let supCount = 0;
  for (const p of state.data.parties) {
    const match =
      p.name.toLowerCase().includes(q) ||
      (p.phone || '').toLowerCase().includes(q) ||
      (p.gstin || '').toLowerCase().includes(q) ||
      (p.email || '').toLowerCase().includes(q);
    if (!match) continue;
    const isSup = p.partyType === 'supplier';
    if (isSup && supCount >= 5) continue;
    if (!isSup && custCount >= 5) continue;
    if (isSup) supCount++;
    else custCount++;
    hits.push({
      category: isSup ? 'Suppliers' : 'Customers',
      id: `party_${p.id}`,
      title: p.name,
      subtitle: [p.phone, p.gstin, p.state].filter(Boolean).join(' · ') || (isSup ? 'Supplier' : 'Customer'),
      metaRight: p.currentBalance !== 0 ? formatINR(Math.abs(p.currentBalance)) : 'Settled',
      metaTone: p.currentBalance > 0 ? 'green' : p.currentBalance < 0 ? 'red' : 'muted',
      iconName: isSup ? 'suppliers' : 'customers',
      actionType: 'party',
      route: isSup ? 'suppliers' : 'customers',
      recordId: p.id,
    });
  }

  // 2. Products & Services
  let prodCount = 0;
  for (const pr of state.data.products) {
    if (prodCount >= 6) break;
    const match =
      pr.name.toLowerCase().includes(q) ||
      (pr.sku || '').toLowerCase().includes(q) ||
      (pr.barcode || '').toLowerCase().includes(q) ||
      (pr.hsnCode || '').toLowerCase().includes(q) ||
      (pr.brand || '').toLowerCase().includes(q) ||
      (pr.category || '').toLowerCase().includes(q);
    if (!match) continue;
    prodCount++;
    hits.push({
      category: 'Products',
      id: `prod_${pr.id}`,
      title: pr.name,
      subtitle: [pr.sku ? `SKU ${pr.sku}` : '', pr.hsnCode ? `HSN ${pr.hsnCode}` : '', pr.category].filter(Boolean).join(' · ') || 'Product',
      metaRight: `${formatINR(pr.sellingPrice)} · ${pr.itemType === 'service' ? 'Service' : `${pr.currentStock} ${pr.unit}`}`,
      metaTone: pr.itemType !== 'service' && pr.currentStock <= pr.minStock ? 'red' : 'muted',
      iconName: 'inventory',
      actionType: 'product',
      route: 'inventory',
      recordId: pr.id,
    });
  }

  // 3. Invoices & Bills
  let invCount = 0;
  for (const inv of state.data.invoices) {
    if (invCount >= 6) break;
    const match =
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.partyName.toLowerCase().includes(q) ||
      (inv.partyGstin || '').toLowerCase().includes(q) ||
      (inv.partyPhone || '').toLowerCase().includes(q) ||
      DOC_TYPE_LABELS[inv.docType].toLowerCase().includes(q);
    if (!match) continue;
    invCount++;
    hits.push({
      category: 'Invoices',
      id: `inv_${inv.id}`,
      title: `${inv.invoiceNumber} · ${inv.partyName}`,
      subtitle: `${DOC_TYPE_LABELS[inv.docType]} · ${formatDate(inv.date)}`,
      metaRight: formatINR(inv.grandTotal),
      metaTone: inv.balanceAmount > 0 ? 'red' : 'green',
      iconName: inv.docType === 'purchase' ? 'purchases' : 'billing',
      actionType: 'invoice',
      route: inv.docType === 'purchase' || inv.docType === 'debit_note' ? 'purchases' : 'billing',
      recordId: inv.id,
    });
  }

  // 4. Payments
  let payCount = 0;
  for (const pay of state.data.payments) {
    if (payCount >= 4) break;
    const match =
      pay.receiptNumber.toLowerCase().includes(q) ||
      pay.partyName.toLowerCase().includes(q) ||
      pay.method.toLowerCase().includes(q) ||
      (pay.invoiceNumber || '').toLowerCase().includes(q);
    if (!match) continue;
    payCount++;
    hits.push({
      category: 'Payments',
      id: `pay_${pay.id}`,
      title: `${pay.receiptNumber} · ${pay.partyName}`,
      subtitle: `${pay.paymentType === 'payment_in' ? 'Payment In' : 'Payment Out'} · ${pay.method} · ${formatDate(pay.date)}`,
      metaRight: formatINR(pay.amount),
      metaTone: pay.paymentType === 'payment_in' ? 'green' : 'red',
      iconName: 'payments',
      actionType: 'route',
      route: 'payments',
    });
  }

  // 5. Expenses
  let expCount = 0;
  for (const exp of state.data.expenses) {
    if (expCount >= 4) break;
    const match =
      exp.description.toLowerCase().includes(q) ||
      exp.category.toLowerCase().includes(q) ||
      (exp.vendorName || '').toLowerCase().includes(q);
    if (!match) continue;
    expCount++;
    hits.push({
      category: 'Expenses',
      id: `exp_${exp.id}`,
      title: exp.description,
      subtitle: `${exp.category} · ${formatDate(exp.date)}`,
      metaRight: formatINR(exp.totalAmount),
      metaTone: 'red',
      iconName: 'expenses',
      actionType: 'route',
      route: 'expenses',
    });
  }

  // 6. Bank & Cash Accounts
  for (const acc of state.data.accounts) {
    const match =
      acc.name.toLowerCase().includes(q) ||
      (acc.bankName || '').toLowerCase().includes(q) ||
      (acc.accountNumber || '').toLowerCase().includes(q);
    if (!match) continue;
    hits.push({
      category: 'Accounts',
      id: `acc_${acc.id}`,
      title: acc.name,
      subtitle: [acc.bankName, acc.accountType.toUpperCase()].filter(Boolean).join(' · '),
      metaRight: formatINR(acc.currentBalance),
      metaTone: 'blue',
      iconName: 'banking',
      actionType: 'route',
      route: 'banking',
    });
  }

  // 7. Reports & Modules
  for (const r of REPORT_SHORTCUTS) {
    if (r.title.toLowerCase().includes(q) || r.keywords.includes(q)) {
      hits.push({
        category: 'Reports & Pages',
        id: `rep_${r.title}`,
        title: r.title,
        subtitle: r.subtitle,
        iconName: r.route,
        actionType: 'route',
        route: r.route,
        subTab: r.subTab,
      });
    }
  }
  for (const mod of ALL_MODULES) {
    if (mod.label.toLowerCase().includes(q) || mod.key.includes(q)) {
      if (!hits.some((h) => h.actionType === 'route' && h.route === mod.key && !h.subTab)) {
        hits.push({
          category: 'Reports & Pages',
          id: `mod_${mod.key}`,
          title: mod.label,
          subtitle: 'Go to Module',
          iconName: mod.key,
          actionType: 'route',
          route: mod.key,
        });
      }
    }
  }

  return hits;
}

export interface GlobalSearchCallbacks {
  onOpenInvoice: (invoiceId: string) => void;
  onOpenParty: (partyId: string) => void;
  onOpenProduct: (productId: string) => void;
  onCreateInvoice: () => void;
}

/** Spotlight Global Search Modal (Cmd/Ctrl + K or Search trigger) */
export function openGlobalSearchModal(callbacks: GlobalSearchCallbacks, initialQuery = ''): void {
  const existing = document.getElementById('spotlight-search-overlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'spotlight-search-overlay';
  overlay.className =
    'fixed inset-0 z-[85] bg-black/45 dark:bg-black/65 backdrop-blur-sm flex items-start justify-center pt-12 sm:pt-20 px-3 sm:px-6';

  overlay.innerHTML = `
    <div class="animate-modal-in w-full max-w-2xl bg-white dark:bg-[#16171A] border border-black/10 dark:border-white/12 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[76vh]" role="dialog" aria-modal="true" aria-label="Global Smart Search">
      <div class="flex items-center gap-3 px-4 py-3.5 border-b border-black/[0.07] dark:border-white/[0.08]">
        <span class="text-[#0071E3] dark:text-[#0A84FF]">${icon('search', 'w-5 h-5')}</span>
        <input
          id="spotlight-input"
          type="text"
          value="${escapeHtml(initialQuery)}"
          placeholder="Search customers, suppliers, products, invoices, payments, expenses, reports..."
          autocomplete="off"
          class="flex-1 bg-transparent text-[15px] text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#86868B] outline-none border-none focus:ring-0 focus:shadow-none"
        />
        <kbd class="hidden sm:inline-flex items-center px-2 py-0.5 text-[11px] font-medium text-[#6E6E73] dark:text-[#A1A1A6] bg-black/[0.04] dark:bg-white/[0.08] rounded-md">ESC</kbd>
      </div>
      <div id="spotlight-results" class="overflow-y-auto flex-1 p-2"></div>
      <div class="px-4 py-2.5 border-t border-black/[0.06] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-[#1C1D21] flex items-center justify-between text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">
        <div class="flex items-center gap-3">
          <span><strong class="text-[#1D1D1F] dark:text-[#F5F5F7]">↑↓</strong> Navigate</span>
          <span><strong class="text-[#1D1D1F] dark:text-[#F5F5F7]">↵</strong> Open</span>
          <span><strong class="text-[#1D1D1F] dark:text-[#F5F5F7]">Esc</strong> Close</span>
        </div>
        <button type="button" id="spotlight-new-inv" class="text-[#0071E3] dark:text-[#0A84FF] font-semibold hover:underline cursor-pointer">+ New Sale Invoice</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const input = overlay.querySelector('#spotlight-input') as HTMLInputElement;
  const resultsEl = overlay.querySelector('#spotlight-results') as HTMLElement;
  let currentHits: SearchHit[] = [];
  let activeIdx = 0;

  const close = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };

  const triggerHit = (hit: SearchHit) => {
    close();
    if (hit.actionType === 'invoice' && hit.recordId) {
      callbacks.onOpenInvoice(hit.recordId);
    } else if (hit.actionType === 'party' && hit.recordId) {
      callbacks.onOpenParty(hit.recordId);
    } else if (hit.actionType === 'product' && hit.recordId) {
      callbacks.onOpenProduct(hit.recordId);
    } else if (hit.route) {
      navigate(hit.route, hit.subTab || '');
    }
  };

  const renderResults = () => {
    const q = input.value;
    currentHits = runGlobalSearch(q);
    activeIdx = Math.min(activeIdx, Math.max(0, currentHits.length - 1));

    if (currentHits.length === 0) {
      resultsEl.innerHTML = `
        <div class="py-10 px-4 text-center">
          <p class="text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">No matches for "${escapeHtml(q)}"</p>
          <p class="text-xs text-[#6E6E73] dark:text-[#A1A1A6] mt-1">Try searching by phone number, GSTIN, SKU, HSN, or invoice number.</p>
          <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button type="button" id="sp-quick-cust" class="apple-btn-secondary px-3 py-1.5 text-xs cursor-pointer">+ Create Customer "${escapeHtml(q.slice(0, 20))}"</button>
            <button type="button" id="sp-quick-prod" class="apple-btn-secondary px-3 py-1.5 text-xs cursor-pointer">+ Add Product "${escapeHtml(q.slice(0, 20))}"</button>
          </div>
        </div>
      `;
      resultsEl.querySelector('#sp-quick-cust')?.addEventListener('click', () => {
        close();
        openQuickPartySubModal('customer', q, () => navigate('customers'));
      });
      resultsEl.querySelector('#sp-quick-prod')?.addEventListener('click', () => {
        close();
        openQuickProductSubModal(q, () => navigate('inventory'));
      });
      return;
    }

    // Group by category
    const groups = new Map<string, Array<{ hit: SearchHit; flatIdx: number }>>();
    currentHits.forEach((hit, idx) => {
      const list = groups.get(hit.category) || [];
      list.push({ hit, flatIdx: idx });
      groups.set(hit.category, list);
    });

    resultsEl.innerHTML = Array.from(groups.entries())
      .map(
        ([cat, items]) => `
        <div class="mb-2 last:mb-0">
          <div class="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">${escapeHtml(cat)}</div>
          <div class="space-y-0.5">
            ${items
              .map(({ hit, flatIdx }) => {
                const isSelected = flatIdx === activeIdx;
                const metaCls =
                  hit.metaTone === 'green'
                    ? 'text-[#1D8F4E] dark:text-[#32D74B]'
                    : hit.metaTone === 'red'
                    ? 'text-[#D93025] dark:text-[#FF453A]'
                    : hit.metaTone === 'blue'
                    ? 'text-[#0071E3] dark:text-[#0A84FF]'
                    : 'text-[#6E6E73] dark:text-[#A1A1A6]';
                return `
                  <button
                    type="button"
                    data-hit-idx="${flatIdx}"
                    class="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#0071E3]/10 dark:bg-[#0A84FF]/20 text-[#1D1D1F] dark:text-white'
                        : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#1D1D1F] dark:text-[#F5F5F7]'
                    }"
                  >
                    <div class="flex items-center gap-3 min-w-0">
                      <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-[#0071E3] text-white'
                          : 'bg-black/[0.05] dark:bg-white/[0.08] text-[#6E6E73] dark:text-[#A1A1A6]'
                      }">
                        ${icon(hit.iconName, 'w-4 h-4')}
                      </div>
                      <div class="min-w-0">
                        <div class="text-[13.5px] font-medium truncate">${highlightMatch(hit.title, q)}</div>
                        <div class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6] truncate">${highlightMatch(hit.subtitle, q)}</div>
                      </div>
                    </div>
                    ${hit.metaRight ? `<span class="text-xs font-semibold tabular-nums shrink-0 ${metaCls}">${escapeHtml(hit.metaRight)}</span>` : ''}
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      `
      )
      .join('');

    resultsEl.querySelectorAll('[data-hit-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number((btn as HTMLElement).dataset.hitIdx);
        if (currentHits[idx]) triggerHit(currentHits[idx]);
      });
      btn.addEventListener('mouseenter', () => {
        const idx = Number((btn as HTMLElement).dataset.hitIdx);
        if (idx !== activeIdx) {
          activeIdx = idx;
          resultsEl.querySelectorAll('[data-hit-idx]').forEach((el, i) => {
            el.classList.toggle('bg-[#0071E3]/10', i === activeIdx);
            el.classList.toggle('dark:bg-[#0A84FF]/20', i === activeIdx);
          });
        }
      });
    });
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (currentHits.length > 0) {
        activeIdx = (activeIdx + 1) % currentHits.length;
        renderResults();
        resultsEl.querySelector(`[data-hit-idx="${activeIdx}"]`)?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (currentHits.length > 0) {
        activeIdx = (activeIdx - 1 + currentHits.length) % currentHits.length;
        renderResults();
        resultsEl.querySelector(`[data-hit-idx="${activeIdx}"]`)?.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (currentHits[activeIdx]) {
        triggerHit(currentHits[activeIdx]);
      }
    }
  };

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  overlay.querySelector('#spotlight-new-inv')?.addEventListener('click', () => {
    close();
    callbacks.onCreateInvoice();
  });

  document.addEventListener('keydown', onKey);
  input.addEventListener('input', () => {
    activeIdx = 0;
    renderResults();
  });

  renderResults();
  requestAnimationFrame(() => input.focus());
}

// ==================== INLINE QUICK-CREATE SUB-MODALS ====================

/** Opens inline "+ Create New Customer / Supplier" dialog without leaving Billing/Payments */
export function openQuickPartySubModal(
  partyType: 'customer' | 'supplier',
  prefillName: string,
  onCreated: (party: Party) => void
): void {
  const biz = getActiveBusiness();
  if (!biz || !state.user) return;
  const label = partyType === 'supplier' ? 'Supplier' : 'Customer';

  openSubModal(
    `Create New ${label}`,
    `
      <form id="quick-party-form" class="space-y-3.5">
        <div id="qp-dup-warn" class="hidden p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200"></div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="sm:col-span-2">
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">${label} Name *</label>
            <input name="name" required value="${escapeHtml(prefillName)}" placeholder="Full Name or Firm Name" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Phone Number</label>
            <input name="phone" placeholder="10-digit mobile" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">GSTIN (Optional)</label>
            <input name="gstin" maxlength="15" placeholder="27AAAAA0000A1Z5" class="apple-input w-full px-3 py-2 text-sm uppercase" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">State (Place of Supply)</label>
            <select name="stateCode" class="apple-input w-full px-3 py-2 text-sm">
              ${INDIAN_STATES.map(
                (st) => `<option value="${st.code}" ${st.code === biz.stateCode ? 'selected' : ''}>${st.code} — ${st.name}</option>`
              ).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Opening Balance (₹)</label>
            <input name="openingBalance" type="number" step="0.01" value="0" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Billing Address</label>
            <input name="address" placeholder="Shop/Building, Street, City" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
        </div>
        <div class="flex items-center justify-end gap-2 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
          <button type="button" data-close-submodal class="apple-btn-secondary px-4 py-2 text-xs cursor-pointer">Cancel</button>
          <button type="submit" id="qp-submit-btn" class="apple-btn-primary px-4 py-2 text-xs cursor-pointer">Save &amp; Select ${label}</button>
        </div>
      </form>
    `,
    (el) => {
      const form = el.querySelector('#quick-party-form') as HTMLFormElement;
      const nameInput = form.querySelector('[name="name"]') as HTMLInputElement;
      const phoneInput = form.querySelector('[name="phone"]') as HTMLInputElement;
      const dupWarn = el.querySelector('#qp-dup-warn') as HTMLElement;

      const checkDup = () => {
        const n = nameInput.value.trim().toLowerCase();
        const ph = phoneInput.value.trim();
        const match = state.data.parties.find(
          (p) =>
            (n.length >= 2 && p.name.toLowerCase() === n) ||
            (ph.length >= 7 && p.phone && p.phone.replace(/\D/g, '') === ph.replace(/\D/g, ''))
        );
        if (match) {
          dupWarn.classList.remove('hidden');
          dupWarn.innerHTML = `Possible duplicate: <strong>${escapeHtml(match.name)}</strong> ${match.phone ? `(${escapeHtml(match.phone)})` : ''} already exists. <button type="button" id="qp-use-existing" class="underline font-semibold ml-1 cursor-pointer">Use existing</button>`;
          dupWarn.querySelector('#qp-use-existing')?.addEventListener('click', () => {
            closeSubModal();
            onCreated(match);
          });
        } else {
          dupWarn.classList.add('hidden');
        }
      };

      nameInput.addEventListener('input', checkDup);
      phoneInput.addEventListener('input', checkDup);
      checkDup();

      form.onsubmit = async (ev) => {
        ev.preventDefault();
        if (!state.user) return;
        const btn = form.querySelector('#qp-submit-btn') as HTMLButtonElement;
        btn.disabled = true;
        btn.textContent = 'Saving...';
        try {
          const fd = new FormData(form);
          const stateCode = String(fd.get('stateCode') || biz.stateCode);
          const stObj = INDIAN_STATES.find((s) => s.code === stateCode);
          const openBal = Math.max(0, Number(fd.get('openingBalance') || 0));
          const balType = partyType === 'supplier' ? 'payable' : 'receivable';
          const signedBal = balType === 'payable' ? -openBal : openBal;

          const createdId = await saveParty(state.user.uid, biz.id, {
            partyType,
            name: String(fd.get('name') || '').trim(),
            phone: String(fd.get('phone') || '').trim(),
            gstin: String(fd.get('gstin') || '').trim().toUpperCase(),
            address: String(fd.get('address') || '').trim(),
            state: stObj?.name || biz.state,
            stateCode,
            openingBalance: openBal,
            balanceType: balType,
          });
          const newParty: Party = {
            id: createdId,
            ownerId: state.user.uid,
            businessId: biz.id,
            partyType,
            name: String(fd.get('name') || '').trim(),
            phone: String(fd.get('phone') || '').trim(),
            gstin: String(fd.get('gstin') || '').trim().toUpperCase(),
            address: String(fd.get('address') || '').trim(),
            state: stObj?.name || biz.state,
            stateCode,
            openingBalance: openBal,
            balanceType: balType,
            currentBalance: signedBal,
          };
          if (!state.data.parties.some((p) => p.id === newParty.id)) {
            state.data.parties = [newParty, ...state.data.parties];
          }
          closeSubModal();
          showToast(`${label} "${newParty.name}" created & selected.`);
          onCreated(newParty);
        } catch (err) {
          btn.disabled = false;
          btn.textContent = `Save & Select ${label}`;
          showToast(err instanceof Error ? err.message : `Failed to create ${label}`, 'error');
        }
      };

      requestAnimationFrame(() => nameInput.focus());
    },
    'max-w-lg'
  );
}

/** Opens inline "+ Quick Add Product" dialog without leaving Billing */
export function openQuickProductSubModal(prefillName: string, onCreated: (product: Product) => void): void {
  const biz = getActiveBusiness();
  if (!biz || !state.user) return;

  openSubModal(
    'Quick Add Product / Service',
    `
      <form id="quick-prod-form" class="space-y-3.5">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="sm:col-span-2">
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Item Name *</label>
            <input name="name" required value="${escapeHtml(prefillName)}" placeholder="e.g. Basmati Rice 5kg" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Type</label>
            <select name="itemType" class="apple-input w-full px-3 py-2 text-sm">
              <option value="product">Product (Track Stock)</option>
              <option value="service">Service (No Stock)</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Unit</label>
            <select name="unit" class="apple-input w-full px-3 py-2 text-sm">
              ${PRODUCT_UNITS.map((u) => `<option value="${u}">${u}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Selling Price (₹) *</label>
            <input name="sellingPrice" type="number" step="0.01" min="0" required placeholder="0.00" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Purchase Price (₹)</label>
            <input name="purchasePrice" type="number" step="0.01" min="0" value="0" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">GST Rate (%)</label>
            <select name="gstRate" class="apple-input w-full px-3 py-2 text-sm tabular-nums">
              ${GST_RATES.map((g) => `<option value="${g}" ${g === 18 ? 'selected' : ''}>${g}%</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Opening Stock</label>
            <input name="currentStock" type="number" step="0.01" min="0" value="10" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">HSN / SAC Code</label>
            <input name="hsnCode" placeholder="e.g. 1006" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">SKU / Barcode</label>
            <input name="sku" placeholder="Optional code" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
        </div>
        <div class="flex items-center justify-end gap-2 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
          <button type="button" data-close-submodal class="apple-btn-secondary px-4 py-2 text-xs cursor-pointer">Cancel</button>
          <button type="submit" id="qpr-submit-btn" class="apple-btn-primary px-4 py-2 text-xs cursor-pointer">Save &amp; Add to Bill</button>
        </div>
      </form>
    `,
    (el) => {
      const form = el.querySelector('#quick-prod-form') as HTMLFormElement;
      const nameInput = form.querySelector('[name="name"]') as HTMLInputElement;
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        if (!state.user) return;
        const btn = form.querySelector('#qpr-submit-btn') as HTMLButtonElement;
        btn.disabled = true;
        btn.textContent = 'Saving...';
        try {
          const fd = new FormData(form);
          const stock = Number(fd.get('currentStock') || 0);
          const itemType = String(fd.get('itemType') || 'product') as 'product' | 'service';
          const skuVal = String(fd.get('sku') || '').trim();
          const createdId = await saveProduct(state.user.uid, biz.id, {
            name: String(fd.get('name') || '').trim(),
            itemType,
            unit: String(fd.get('unit') || 'PCS'),
            sellingPrice: Math.max(0, Number(fd.get('sellingPrice') || 0)),
            purchasePrice: Math.max(0, Number(fd.get('purchasePrice') || 0)),
            gstRate: Number(fd.get('gstRate') || 0),
            hsnCode: String(fd.get('hsnCode') || '').trim(),
            sku: skuVal,
            barcode: skuVal,
            openingStock: itemType === 'service' ? 0 : stock,
            currentStock: itemType === 'service' ? 0 : stock,
            minStock: 5,
            showInStore: true,
          });
          const newProd: Product = {
            id: createdId,
            ownerId: state.user.uid,
            businessId: biz.id,
            name: String(fd.get('name') || '').trim(),
            itemType,
            unit: String(fd.get('unit') || 'PCS'),
            sellingPrice: Math.max(0, Number(fd.get('sellingPrice') || 0)),
            purchasePrice: Math.max(0, Number(fd.get('purchasePrice') || 0)),
            gstRate: Number(fd.get('gstRate') || 0),
            hsnCode: String(fd.get('hsnCode') || '').trim(),
            sku: skuVal,
            barcode: skuVal || createdId.slice(-8).toUpperCase(),
            openingStock: itemType === 'service' ? 0 : stock,
            currentStock: itemType === 'service' ? 0 : stock,
            minStock: 5,
            showInStore: true,
          };
          if (!state.data.products.some((p) => p.id === newProd.id)) {
            state.data.products = [newProd, ...state.data.products];
          }
          closeSubModal();
          showToast(`Item "${newProd.name}" added & selected.`);
          onCreated(newProd);
        } catch (err) {
          btn.disabled = false;
          btn.textContent = 'Save & Add to Bill';
          showToast(err instanceof Error ? err.message : 'Failed to create item', 'error');
        }
      };
      requestAnimationFrame(() => nameInput.focus());
    },
    'max-w-lg'
  );
}

// ==================== CONTEXTUAL AUTOCOMPLETE WIDGETS ====================

export interface PartyAutocompleteOptions {
  inputEl: HTMLInputElement;
  dropdownEl: HTMLElement;
  partyType: 'customer' | 'supplier';
  onSelect: (party: Party) => void;
  onClearSelection?: () => void;
}

/** Smart Customer / Supplier Autocomplete with 1-char instant match, keyboard nav, duplicate warning & inline Create */
export function attachPartyAutocomplete(opts: PartyAutocompleteOptions): () => void {
  const { inputEl, dropdownEl, partyType, onSelect, onClearSelection } = opts;
  let activeIdx = 0;
  let currentMatches: Party[] = [];
  let isOpen = false;

  const getFiltered = (raw: string): Party[] => {
    const q = raw.trim().toLowerCase();
    const eligible = state.data.parties.filter((p) =>
      partyType === 'supplier' ? p.partyType !== 'customer' : p.partyType !== 'supplier'
    );
    if (!q) return eligible.slice(0, 8);
    return eligible
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q) ||
          (p.gstin || '').toLowerCase().includes(q) ||
          (p.email || '').toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        return aStarts - bStarts || a.name.localeCompare(b.name);
      })
      .slice(0, 8);
  };

  const close = () => {
    isOpen = false;
    dropdownEl.classList.add('hidden');
  };

  const render = () => {
    const q = inputEl.value.trim();
    currentMatches = getFiltered(q);
    activeIdx = Math.min(activeIdx, Math.max(0, currentMatches.length - 1));
    isOpen = true;
    dropdownEl.classList.remove('hidden');

    const label = partyType === 'supplier' ? 'Supplier' : 'Customer';
    dropdownEl.innerHTML = `
      <div class="apple-popover overflow-hidden max-h-80 flex flex-col">
        <div class="overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.05]">
          ${
            currentMatches.length === 0
              ? `<div class="px-3.5 py-4 text-xs text-[#6E6E73] dark:text-[#A1A1A6] text-center">No matching ${label.toLowerCase()} found for "${escapeHtml(q)}"</div>`
              : currentMatches
                  .map((p, idx) => {
                    const selected = idx === activeIdx;
                    const balLabel =
                      p.currentBalance > 0
                        ? `Rec ${formatINR(p.currentBalance)}`
                        : p.currentBalance < 0
                        ? `Pay ${formatINR(Math.abs(p.currentBalance))}`
                        : 'Settled';
                    const balTone =
                      p.currentBalance > 0
                        ? 'text-[#1D8F4E] dark:text-[#32D74B]'
                        : p.currentBalance < 0
                        ? 'text-[#D93025] dark:text-[#FF453A]'
                        : 'text-[#86868B]';
                    return `
                      <button
                        type="button"
                        data-ac-idx="${idx}"
                        class="w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#0071E3]/10 dark:bg-[#0A84FF]/20'
                            : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.05]'
                        }"
                      >
                        <div class="flex items-center gap-2.5 min-w-0">
                          <div class="w-8 h-8 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${avatarTone(p.name)}">${getInitials(p.name)}</div>
                          <div class="min-w-0">
                            <div class="text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">${highlightMatch(p.name, q)}</div>
                            <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6] truncate">${highlightMatch([p.phone, p.gstin, p.state].filter(Boolean).join(' · ') || 'No phone/GSTIN', q)}</div>
                          </div>
                        </div>
                        <span class="text-[11px] font-semibold tabular-nums shrink-0 ${balTone}">${balLabel}</span>
                      </button>
                    `;
                  })
                  .join('')
          }
        </div>
        <button
          type="button"
          data-ac-create
          class="w-full px-3.5 py-2.5 border-t border-black/[0.06] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-[#1C1D21] hover:bg-[#0071E3]/10 dark:hover:bg-[#0A84FF]/15 text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] flex items-center gap-2 cursor-pointer transition-colors"
        >
          ${icon('user_plus', 'w-3.5 h-3.5')}
          <span>+ Create New ${label}${q ? ` "${escapeHtml(q.slice(0, 26))}"` : ''}</span>
        </button>
      </div>
    `;

    dropdownEl.querySelectorAll('[data-ac-idx]').forEach((btn) => {
      btn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        const idx = Number((btn as HTMLElement).dataset.acIdx);
        const picked = currentMatches[idx];
        if (picked) {
          close();
          onSelect(picked);
        }
      });
    });

    dropdownEl.querySelector('[data-ac-create]')?.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      const prefill = inputEl.value.trim();
      close();
      openQuickPartySubModal(partyType, prefill, (created) => {
        onSelect(created);
      });
    });
  };

  const onFocus = () => {
    activeIdx = 0;
    render();
  };
  const onInput = () => {
    activeIdx = 0;
    if (onClearSelection) onClearSelection();
    render();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      render();
      return;
    }
    if (!isOpen) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (currentMatches.length > 0) {
        activeIdx = (activeIdx + 1) % currentMatches.length;
        render();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (currentMatches.length > 0) {
        activeIdx = (activeIdx - 1 + currentMatches.length) % currentMatches.length;
        render();
      }
    } else if (e.key === 'Enter') {
      if (currentMatches[activeIdx]) {
        e.preventDefault();
        const picked = currentMatches[activeIdx];
        close();
        onSelect(picked);
      }
    } else if (e.key === 'Escape') {
      close();
    }
  };
  const onBlur = () => {
    setTimeout(close, 160);
  };

  inputEl.addEventListener('focus', onFocus);
  inputEl.addEventListener('input', onInput);
  inputEl.addEventListener('keydown', onKeyDown);
  inputEl.addEventListener('blur', onBlur);

  return () => {
    inputEl.removeEventListener('focus', onFocus);
    inputEl.removeEventListener('input', onInput);
    inputEl.removeEventListener('keydown', onKeyDown);
    inputEl.removeEventListener('blur', onBlur);
  };
}

export interface ProductAutocompleteOptions {
  inputEl: HTMLInputElement;
  dropdownEl: HTMLElement;
  priceField: 'selling' | 'purchase' | 'wholesale';
  onSelect: (product: Product) => void;
}

/** Smart Product Autocomplete for Billing rows (name, SKU, barcode, HSN + live stock + inline Quick Add Product) */
export function attachProductAutocomplete(opts: ProductAutocompleteOptions): () => void {
  const { inputEl, dropdownEl, priceField, onSelect } = opts;
  let activeIdx = 0;
  let matches: Product[] = [];
  let isOpen = false;

  const getFiltered = (raw: string): Product[] => {
    const q = raw.trim().toLowerCase();
    if (!q) return state.data.products.slice(0, 8);
    return state.data.products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q) ||
          (p.hsnCode || '').toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const aExact = (a.barcode || '').toLowerCase() === q || (a.sku || '').toLowerCase() === q ? 0 : 1;
        const bExact = (b.barcode || '').toLowerCase() === q || (b.sku || '').toLowerCase() === q ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        const aStart = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bStart = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        return aStart - bStart || a.name.localeCompare(b.name);
      })
      .slice(0, 8);
  };

  const close = () => {
    isOpen = false;
    dropdownEl.classList.add('hidden');
  };

  const render = () => {
    const q = inputEl.value.trim();
    matches = getFiltered(q);
    activeIdx = Math.min(activeIdx, Math.max(0, matches.length - 1));
    isOpen = true;
    dropdownEl.classList.remove('hidden');

    dropdownEl.innerHTML = `
      <div class="apple-popover overflow-hidden max-h-72 flex flex-col">
        <div class="overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.05]">
          ${
            matches.length === 0
              ? `<div class="px-3 py-3.5 text-xs text-[#6E6E73] dark:text-[#A1A1A6] text-center">No catalog items match "${escapeHtml(q)}"</div>`
              : matches
                  .map((p, idx) => {
                    const price =
                      priceField === 'purchase'
                        ? p.purchasePrice
                        : priceField === 'wholesale'
                        ? p.wholesalePrice || p.sellingPrice
                        : p.sellingPrice;
                    const low = p.itemType !== 'service' && p.currentStock <= p.minStock;
                    const out = p.itemType !== 'service' && p.currentStock <= 0;
                    const stockText =
                      p.itemType === 'service'
                        ? 'Service'
                        : `${p.currentStock} ${p.unit}`;
                    const stockCls = out
                      ? 'text-[#D93025] dark:text-[#FF453A]'
                      : low
                      ? 'text-[#B26A00] dark:text-[#FFD60A]'
                      : 'text-[#1D8F4E] dark:text-[#32D74B]';
                    return `
                      <button
                        type="button"
                        data-pac-idx="${idx}"
                        class="w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                          idx === activeIdx
                            ? 'bg-[#0071E3]/10 dark:bg-[#0A84FF]/20'
                            : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.05]'
                        }"
                      >
                        <div class="min-w-0">
                          <div class="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">${highlightMatch(p.name, q)}</div>
                          <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6] truncate">${highlightMatch([p.sku ? `SKU ${p.sku}` : '', p.hsnCode ? `HSN ${p.hsnCode}` : '', `GST ${p.gstRate}%`].filter(Boolean).join(' · '), q)}</div>
                        </div>
                        <div class="text-right shrink-0">
                          <div class="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">${formatINR(price)}</div>
                          <div class="text-[10.5px] font-medium tabular-nums ${stockCls}">${stockText}</div>
                        </div>
                      </button>
                    `;
                  })
                  .join('')
          }
        </div>
        <button
          type="button"
          data-pac-create
          class="w-full px-3 py-2 border-t border-black/[0.06] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-[#1C1D21] hover:bg-[#0071E3]/10 dark:hover:bg-[#0A84FF]/15 text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          ${icon('plus', 'w-3.5 h-3.5')}
          <span>+ Quick Add Product${q ? ` "${escapeHtml(q.slice(0, 22))}"` : ''}</span>
        </button>
      </div>
    `;

    dropdownEl.querySelectorAll('[data-pac-idx]').forEach((btn) => {
      btn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        const idx = Number((btn as HTMLElement).dataset.pacIdx);
        if (matches[idx]) {
          close();
          onSelect(matches[idx]);
        }
      });
    });

    dropdownEl.querySelector('[data-pac-create]')?.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      const prefill = inputEl.value.trim();
      close();
      openQuickProductSubModal(prefill, (created) => onSelect(created));
    });
  };

  const onFocus = () => {
    activeIdx = 0;
    render();
  };
  const onInput = () => {
    activeIdx = 0;
    render();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!isOpen) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (matches.length > 0) {
        activeIdx = (activeIdx + 1) % matches.length;
        render();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (matches.length > 0) {
        activeIdx = (activeIdx - 1 + matches.length) % matches.length;
        render();
      }
    } else if (e.key === 'Enter') {
      if (matches[activeIdx]) {
        e.preventDefault();
        const picked = matches[activeIdx];
        close();
        onSelect(picked);
      }
    } else if (e.key === 'Escape') {
      close();
    }
  };
  const onBlur = () => {
    setTimeout(close, 160);
  };

  inputEl.addEventListener('focus', onFocus);
  inputEl.addEventListener('input', onInput);
  inputEl.addEventListener('keydown', onKeyDown);
  inputEl.addEventListener('blur', onBlur);

  return () => {
    inputEl.removeEventListener('focus', onFocus);
    inputEl.removeEventListener('input', onInput);
    inputEl.removeEventListener('keydown', onKeyDown);
    inputEl.removeEventListener('blur', onBlur);
  };
}
