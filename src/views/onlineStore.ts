import {
  createOnlineOrder,
  nextDocNumber,
  saveInvoice,
  saveProduct,
  syncPublicStore,
  updateBusiness,
  updateOnlineOrderStatus,
} from '../services/db';
import { closeModal, getActiveBusiness, navigate, openModal, setState, showToast, state } from '../store';
import { OnlineOrder } from '../types';
import { calculateInvoiceTotals } from '../utils/accounting';
import { escapeHtml, formatDate, formatINR, generateQrCodeSvg, todayISO } from '../utils/format';

export function renderOnlineStoreView(container: HTMLElement): void {
  const biz = getActiveBusiness();
  const uid = state.user?.uid;
  if (!biz || !uid) return;

  const activeTab = state.subTab || 'catalog';
  const products = [...state.data.products].sort((a, b) => a.name.localeCompare(b.name));
  const orders = [...state.data.onlineOrders].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const visibleCount = products.filter((p) => p.showInStore !== false).length;
  const storeUrl = `${window.location.origin}${window.location.pathname}?store=${encodeURIComponent(biz.id)}`;

  container.innerHTML = `
    <div class="space-y-6 animate-fade-in">
      <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 class="font-display font-semibold text-2xl sm:text-[28px] tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">Online Store</h1>
          <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Publish a shareable catalog for WhatsApp &amp; QR orders and convert online orders directly into GST invoices.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" id="btn-new-online-order" class="apple-btn-secondary px-3.5 py-2 text-[13px] whitespace-nowrap cursor-pointer">
            + Record Online Order
          </button>
          <button type="button" id="btn-sync-store" class="apple-btn-primary px-4 py-2 text-[13px] whitespace-nowrap cursor-pointer">
            Publish &amp; Sync Catalog
          </button>
        </div>
      </div>

      <!-- Storefront Status & Shareable Link -->
      <div class="apple-card p-5 sm:p-6">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div class="space-y-3.5 flex-1">
            <div class="flex items-center gap-3">
              <label class="inline-flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" id="toggle-store-enabled" ${biz.storeEnabled ? 'checked' : ''} class="w-4 h-4 rounded accent-[#0071E3]" />
                <span class="font-semibold text-sm text-[#1D1D1F] dark:text-[#F5F5F7]">Enable Public Online Storefront</span>
              </label>
              <span class="inline-flex items-center gap-1.5 text-xs font-semibold ${biz.storeEnabled ? 'text-[#1D8F4E] dark:text-[#32D74B]' : 'text-[#86868B]'}">
                <span class="w-1.5 h-1.5 rounded-full ${biz.storeEnabled ? 'bg-[#1D8F4E] dark:bg-[#32D74B]' : 'bg-[#86868B]'}"></span>
                ${biz.storeEnabled ? 'Store Live' : 'Store Draft'}
              </span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Store Tagline</label>
                <input id="input-store-tagline" value="${escapeHtml(biz.storeTagline || '')}" placeholder="Quality products at wholesale & retail prices" class="apple-input w-full px-3 py-2 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">WhatsApp Order Number</label>
                <input id="input-store-whatsapp" value="${escapeHtml(biz.storeWhatsapp || biz.phone || '')}" placeholder="919820012345" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2 pt-1">
              <input readonly value="${escapeHtml(storeUrl)}" class="apple-input flex-1 min-w-[220px] px-3 py-2 text-xs tabular-nums opacity-85" />
              <button type="button" id="btn-copy-store-link" class="apple-btn-secondary px-3 py-2 text-xs cursor-pointer">Copy Link</button>
              <button type="button" id="btn-preview-store" class="px-3.5 py-2 rounded-[10px] bg-[#1D1D1F] dark:bg-[#F5F5F7] text-white dark:text-[#1D1D1F] text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity">Preview Store</button>
            </div>
          </div>

          <div class="flex flex-col items-center shrink-0 p-3 rounded-2xl bg-[#F5F5F7] dark:bg-white">
            ${generateQrCodeSvg(storeUrl, 120)}
            <div class="text-[11px] font-medium text-[#6E6E73] mt-1.5">Scan for Catalog</div>
          </div>
        </div>
      </div>

      <!-- Tabs -->
      <div class="apple-segmented">
        ${[
          { key: 'catalog', label: `Catalog Products (${visibleCount}/${products.length})` },
          { key: 'orders', label: `Online Orders (${orders.length})` },
        ]
          .map(
            (t) => `
          <button type="button" data-store-tab="${t.key}" class="cursor-pointer whitespace-nowrap ${
              activeTab === t.key ? 'active' : ''
            }">${t.label}</button>
        `
          )
          .join('')}
      </div>

      <div id="store-tab-content"></div>
    </div>
  `;

  container.querySelectorAll('[data-store-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.subTab = (btn as HTMLElement).dataset.storeTab || 'catalog';
      renderOnlineStoreView(container);
    });
  });

  const saveAndSync = async () => {
    const enabled = (container.querySelector('#toggle-store-enabled') as HTMLInputElement).checked;
    const tagline = (container.querySelector('#input-store-tagline') as HTMLInputElement).value.trim();
    const whatsapp = (container.querySelector('#input-store-whatsapp') as HTMLInputElement).value.trim();
    try {
      await updateBusiness(biz.id, { storeEnabled: enabled, storeTagline: tagline, storeWhatsapp: whatsapp });
      const updatedBiz = { ...biz, storeEnabled: enabled, storeTagline: tagline, storeWhatsapp: whatsapp };
      setState({
        businesses: state.businesses.map((b) => (b.id === biz.id ? updatedBiz : b)),
      });
      await syncPublicStore(uid, updatedBiz, state.data.products);
      showToast(enabled ? 'Online store published and catalog synced.' : 'Store settings saved (draft mode).');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to sync store', 'error');
    }
  };

  container.querySelector('#btn-sync-store')?.addEventListener('click', saveAndSync);
  container.querySelector('#toggle-store-enabled')?.addEventListener('change', saveAndSync);

  container.querySelector('#btn-copy-store-link')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(storeUrl);
      showToast('Online store link copied to clipboard.');
    } catch {
      showToast('Copy the URL from the link box.', 'info');
    }
  });

  container.querySelector('#btn-preview-store')?.addEventListener('click', async () => {
    await saveAndSync();
    window.history.pushState({}, '', `?store=${encodeURIComponent(biz.id)}`);
    setState({
      publicStoreId: biz.id,
      publicStoreLoading: false,
      publicStoreData: {
        ownerId: uid,
        businessId: biz.id,
        storeName: biz.tradeName || biz.name,
        tagline: (container.querySelector('#input-store-tagline') as HTMLInputElement).value.trim(),
        whatsapp: (container.querySelector('#input-store-whatsapp') as HTMLInputElement).value.trim(),
        city: biz.city || biz.state,
        enabled: true,
        products: products
          .filter((p) => p.showInStore !== false)
          .map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category || 'General',
            unit: p.unit,
            price: p.retailPrice || p.sellingPrice,
            gstRate: p.gstRate,
            hsnCode: p.hsnCode || '',
            inStock: p.itemType === 'service' || p.currentStock > 0,
            description: p.description || '',
            imageDataUrl: p.imageDataUrl || '',
          })),
      },
    });
  });

  container.querySelector('#btn-new-online-order')?.addEventListener('click', () => openManualOnlineOrderModal(uid, biz.id, orders.length));

  const body = container.querySelector('#store-tab-content') as HTMLElement;

  if (activeTab === 'catalog') {
    body.innerHTML = `
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th class="px-4 py-3">Product</th>
                <th class="px-4 py-3">Category</th>
                <th class="px-4 py-3 text-right">Store Price</th>
                <th class="px-4 py-3 text-right">Stock</th>
                <th class="px-4 py-3 text-right">Visible in Store</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              ${
                products.length === 0
                  ? `<tr><td colspan="5" class="px-4 py-10 text-center text-slate-500">Add products in Inventory to list them in your Online Store.</td></tr>`
                  : products
                      .map(
                        (p) => `
                    <tr>
                      <td class="px-4 py-3">
                        <div class="font-medium text-slate-900 dark:text-slate-100">${escapeHtml(p.name)}</div>
                        <div class="text-xs text-slate-500">HSN: ${escapeHtml(p.hsnCode || '—')} · GST ${p.gstRate}%</div>
                      </td>
                      <td class="px-4 py-3 text-slate-600 dark:text-slate-300">${escapeHtml(p.category || 'General')}</td>
                      <td class="px-4 py-3 text-right font-mono font-semibold">${formatINR(p.retailPrice || p.sellingPrice)} / ${escapeHtml(p.unit)}</td>
                      <td class="px-4 py-3 text-right font-mono ${p.currentStock <= p.minStock ? 'text-amber-600' : 'text-slate-700 dark:text-slate-300'}">${p.itemType === 'service' ? 'Service' : `${p.currentStock} ${escapeHtml(p.unit)}`}</td>
                      <td class="px-4 py-3 text-right">
                        <input type="checkbox" data-toggle-prod="${p.id}" ${p.showInStore !== false ? 'checked' : ''} class="w-4 h-4 rounded border-slate-300 text-blue-600 cursor-pointer" />
                      </td>
                    </tr>
                  `
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-toggle-prod]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const input = cb as HTMLInputElement;
        const prod = products.find((p) => p.id === input.dataset.toggleProd);
        if (!prod) return;
        try {
          await saveProduct(uid, biz.id, { ...prod, showInStore: input.checked });
          showToast(`${prod.name} ${input.checked ? 'shown in' : 'hidden from'} store catalog.`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Update failed', 'error');
        }
      });
    });
  } else {
    body.innerHTML = `
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th class="px-4 py-3">Order #</th>
                <th class="px-4 py-3">Customer</th>
                <th class="px-4 py-3">Items</th>
                <th class="px-4 py-3 text-right">Amount</th>
                <th class="px-4 py-3">Status</th>
                <th class="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              ${
                orders.length === 0
                  ? `<tr><td colspan="6" class="px-4 py-10 text-center text-slate-500">No online orders yet. Share your store link or record an incoming WhatsApp/online order.</td></tr>`
                  : orders
                      .map(
                        (o) => `
                    <tr>
                      <td class="px-4 py-3">
                        <div class="font-mono font-semibold text-slate-900 dark:text-slate-100">${escapeHtml(o.orderNumber)}</div>
                        <div class="text-xs text-slate-500">${formatDate(o.date)}</div>
                      </td>
                      <td class="px-4 py-3">
                        <div class="font-medium text-slate-900 dark:text-slate-100">${escapeHtml(o.customerName)}</div>
                        <div class="text-xs text-slate-500">${escapeHtml(o.customerPhone || '')}</div>
                      </td>
                      <td class="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        ${o.items.map((i) => `${escapeHtml(i.name)} × ${i.qty}`).join(', ')}
                      </td>
                      <td class="px-4 py-3 text-right font-mono font-semibold">${formatINR(o.totalAmount)}</td>
                      <td class="px-4 py-3">
                        <select data-order-status="${o.id}" ${o.status === 'converted' ? 'disabled' : ''} class="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-slate-700 dark:text-slate-200">
                          ${(['pending', 'confirmed', 'dispatched', 'delivered', 'converted', 'cancelled'] as OnlineOrder['status'][])
                            .map((s) => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s}</option>`)
                            .join('')}
                        </select>
                      </td>
                      <td class="px-4 py-3 text-right whitespace-nowrap">
                        ${
                          o.status !== 'converted' && o.status !== 'cancelled'
                            ? `<button type="button" data-convert-order="${o.id}" class="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer">Convert to Invoice</button>`
                            : `<span class="text-xs text-slate-400">${o.status === 'converted' ? 'Invoiced' : 'Cancelled'}</span>`
                        }
                      </td>
                    </tr>
                  `
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-order-status]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const s = sel as HTMLSelectElement;
        try {
          await updateOnlineOrderStatus(biz.id, s.dataset.orderStatus!, s.value as OnlineOrder['status']);
          showToast(`Order marked ${s.value}.`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Status update failed', 'error');
        }
      });
    });

    body.querySelectorAll('[data-convert-order]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ord = orders.find((o) => o.id === (btn as HTMLElement).dataset.convertOrder);
        if (!ord) return;
        try {
          const calc = calculateInvoiceTotals(
            ord.items.map((it) => {
              const prod = state.data.products.find((p) => p.id === it.productId);
              return {
                productId: it.productId,
                name: it.name,
                hsnCode: it.hsnCode || prod?.hsnCode || '',
                unit: it.unit || prod?.unit || 'PCS',
                qty: it.qty,
                rate: it.price,
                purchasePrice: prod?.purchasePrice || 0,
                gstRate: it.gstRate ?? prod?.gstRate ?? 0,
              };
            }),
            'inclusive',
            false
          );
          const { number, seqField, nextSeq } = nextDocNumber(biz, 'sale_gst', state.data.invoices);
          const invId = await saveInvoice(
            uid,
            biz,
            state.data,
            {
              docType: 'sale_gst',
              invoiceNumber: number,
              date: todayISO(),
              partyName: ord.customerName,
              partyPhone: ord.customerPhone || '',
              partyAddress: ord.customerAddress || '',
              placeOfSupply: biz.state,
              placeOfSupplyCode: biz.stateCode,
              isInterState: false,
              taxMode: 'inclusive',
              ...calc,
              paidAmount: 0,
              balanceAmount: calc.grandTotal,
              paymentMethod: 'UPI',
              status: 'active',
              notes: `Converted from Online Order ${ord.orderNumber}`,
              terms: biz.termsAndConditions || '',
            },
            { seqField, nextSeq }
          );
          await updateOnlineOrderStatus(biz.id, ord.id, 'converted', invId);
          showToast(`Invoice ${number} created from ${ord.orderNumber}.`);
          navigate('billing');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Conversion failed', 'error');
        }
      });
    });
  }
}

function openManualOnlineOrderModal(uid: string, businessId: string, existingCount: number): void {
  const products = state.data.products;
  if (products.length === 0) {
    showToast('Add at least one product in Inventory first.', 'error');
    return;
  }

  openModal(
    'Record Incoming Online / WhatsApp Order',
    `
      <form id="manual-online-order-form" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Customer Name *</label>
            <input name="customerName" required placeholder="Customer full name" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Phone / WhatsApp</label>
            <input name="customerPhone" placeholder="10-digit phone" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Delivery Address</label>
          <input name="customerAddress" placeholder="Full delivery address" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="sm:col-span-2">
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Product *</label>
            <select name="productId" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100">
              ${products.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} — ${formatINR(p.retailPrice || p.sellingPrice)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Quantity *</label>
            <input name="qty" type="number" min="1" value="1" required class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Order Notes</label>
          <input name="notes" placeholder="WhatsApp order / delivery time preference" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <button type="button" data-close-modal class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer">Save Order</button>
        </div>
      </form>
    `,
    (el) => {
      const form = el.querySelector('#manual-online-order-form') as HTMLFormElement;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const prod = products.find((p) => p.id === String(fd.get('productId')));
        if (!prod) return;
        const qty = Math.max(1, Number(fd.get('qty') || 1));
        try {
          await createOnlineOrder(uid, businessId, existingCount, {
            customerName: String(fd.get('customerName') || ''),
            customerPhone: String(fd.get('customerPhone') || ''),
            customerAddress: String(fd.get('customerAddress') || ''),
            items: [
              {
                productId: prod.id,
                name: prod.name,
                qty,
                price: prod.retailPrice || prod.sellingPrice,
                unit: prod.unit,
                gstRate: prod.gstRate,
                hsnCode: prod.hsnCode || '',
              },
            ],
            notes: String(fd.get('notes') || ''),
          });
          closeModal();
          showToast('Online order recorded.');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to create order', 'error');
        }
      });
    }
  );
}
