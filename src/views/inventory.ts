import {
  adjustProductStock,
  deleteCategory,
  deleteProduct,
  saveCategory,
  saveProduct,
} from '../services/db';
import { closeModal, getActiveBusiness, openConfirmModal, openModal, showToast, state } from '../store';
import { GST_RATES, Product, PRODUCT_UNITS } from '../types';
import {
  avatarTone,
  getInitials,
  highlightMatch,
  renderEmptyState,
  renderPaginationBar,
  renderStatusText,
} from '../ui/components';
import { icon } from '../ui/icons';
import { computeFinancialStatements } from '../utils/accounting';
import {
  escapeHtml,
  exportRowsToCsv,
  formatDate,
  formatINR,
  generateBarcodeSvg,
  printHtmlDocument,
  resizeImageToDataUrl,
  round2,
  todayISO,
} from '../utils/format';

export function openProductModal(existing?: Product): void {
  const biz = getActiveBusiness();
  if (!biz || !state.user) return;
  let imageDataUrl = existing?.imageDataUrl || '';

  openModal(
    existing ? `Edit Product · ${existing.name}` : 'Add New Product / Service',
    `
      <form id="product-form" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div class="sm:col-span-2">
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Product / Service Name *</label>
            <input name="name" required maxlength="180" value="${escapeHtml(existing?.name || '')}" placeholder="e.g. Havells 9W LED Bulb" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Type</label>
            <select name="itemType" class="apple-input w-full px-3 py-2 text-sm">
              <option value="product" ${existing?.itemType !== 'service' ? 'selected' : ''}>Product (Tracked Stock)</option>
              <option value="service" ${existing?.itemType === 'service' ? 'selected' : ''}>Service (Non-Stock)</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">SKU / Product Code</label>
            <input name="sku" maxlength="60" value="${escapeHtml(existing?.sku || '')}" placeholder="SKU-001" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Barcode</label>
            <input name="barcode" maxlength="60" value="${escapeHtml(existing?.barcode || '')}" placeholder="Auto-generated if blank" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">HSN / SAC Code</label>
            <input name="hsnCode" maxlength="20" value="${escapeHtml(existing?.hsnCode || '')}" placeholder="e.g. 8539" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Category</label>
            <input name="category" list="cat-datalist" maxlength="100" value="${escapeHtml(existing?.category || 'General')}" class="apple-input w-full px-3 py-2 text-sm" />
            <datalist id="cat-datalist">
              ${state.data.categories.map((c) => `<option value="${escapeHtml(c.name)}"></option>`).join('')}
            </datalist>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Brand</label>
            <input name="brand" maxlength="100" value="${escapeHtml(existing?.brand || '')}" placeholder="e.g. Havells" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Unit *</label>
            <select name="unit" class="apple-input w-full px-3 py-2 text-sm">
              ${PRODUCT_UNITS.map((u) => `<option value="${u}" ${(existing?.unit || 'PCS') === u ? 'selected' : ''}>${u}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 rounded-2xl bg-[#F9F9FB] dark:bg-[#1C1D21] border border-black/[0.06] dark:border-white/[0.08]">
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Purchase Price *</label>
            <input name="purchasePrice" type="number" step="0.01" min="0" required value="${existing?.purchasePrice ?? 0}" class="apple-input w-full px-2.5 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Selling Price *</label>
            <input name="sellingPrice" type="number" step="0.01" min="0" required value="${existing?.sellingPrice ?? 0}" class="apple-input w-full px-2.5 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Wholesale</label>
            <input name="wholesalePrice" type="number" step="0.01" min="0" value="${existing?.wholesalePrice ?? existing?.sellingPrice ?? 0}" class="apple-input w-full px-2.5 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Retail MRP</label>
            <input name="retailPrice" type="number" step="0.01" min="0" value="${existing?.retailPrice ?? existing?.sellingPrice ?? 0}" class="apple-input w-full px-2.5 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">GST Rate %</label>
            <select name="gstRate" class="apple-input w-full px-2.5 py-2 text-sm tabular-nums">
              ${GST_RATES.map((g) => `<option value="${g}" ${(existing?.gstRate ?? 18) === g ? 'selected' : ''}>${g}%</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">${existing ? 'Current Stock' : 'Opening Stock'}</label>
            <input name="currentStock" type="number" step="0.01" value="${existing?.currentStock ?? 0}" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Min Stock Alert</label>
            <input name="minStock" type="number" step="0.01" min="0" value="${existing?.minStock ?? 5}" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Batch Number</label>
            <input name="batchNumber" maxlength="60" value="${escapeHtml(existing?.batchNumber || '')}" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Expiry Date</label>
            <input name="expiryDate" type="date" value="${escapeHtml(existing?.expiryDate || '')}" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Serial Number</label>
            <input name="serialNumber" maxlength="80" value="${escapeHtml(existing?.serialNumber || '')}" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Rack / Godown</label>
            <input name="location" maxlength="100" value="${escapeHtml(existing?.location || 'Main Shop')}" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
          <div class="col-span-2">
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Product Image</label>
            <input type="file" id="prod-img-input" accept="image/*" class="w-full text-xs text-[#6E6E73] dark:text-[#A1A1A6] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-black/[0.06] dark:file:bg-white/[0.1] file:text-xs file:font-semibold file:cursor-pointer" />
          </div>
        </div>

        <div>
          <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Description (Online Storefront)</label>
          <input name="description" maxlength="500" value="${escapeHtml(existing?.description || '')}" class="apple-input w-full px-3 py-2 text-sm" />
        </div>

        <div class="flex flex-wrap items-center gap-6 text-xs text-[#1D1D1F] dark:text-[#F5F5F7]">
          <label class="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" name="taxInclusive" ${existing?.taxInclusive ? 'checked' : ''} class="rounded accent-[#0071E3]" />
            <span>Price is GST Inclusive</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" name="showInStore" ${existing?.showInStore !== false ? 'checked' : ''} class="rounded accent-[#0071E3]" />
            <span>Show in Online Storefront</span>
          </label>
        </div>

        <div class="flex items-center justify-end gap-2.5 pt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
          <button type="button" data-close-modal class="apple-btn-secondary px-4 py-2 text-xs cursor-pointer">Cancel</button>
          <button type="submit" id="prod-save-btn" class="apple-btn-primary px-5 py-2 text-xs cursor-pointer">${existing ? 'Update Product' : 'Save Product'}</button>
        </div>
      </form>
    `,
    (body) => {
      const imgInput = body.querySelector('#prod-img-input') as HTMLInputElement;
      imgInput.onchange = async () => {
        const f = imgInput.files?.[0];
        if (!f) return;
        try {
          imageDataUrl = await resizeImageToDataUrl(f, 360, 360);
          showToast('Product image ready to save.');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Image upload failed', 'error');
        }
      };

      const form = body.querySelector('#product-form') as HTMLFormElement;
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const btn = body.querySelector('#prod-save-btn') as HTMLButtonElement;
        btn.disabled = true;
        btn.textContent = 'Saving...';
        try {
          await saveProduct(state.user!.uid, biz.id, {
            id: existing?.id,
            name: String(fd.get('name') || ''),
            itemType: String(fd.get('itemType') || 'product') as 'product' | 'service',
            sku: String(fd.get('sku') || ''),
            barcode: String(fd.get('barcode') || ''),
            hsnCode: String(fd.get('hsnCode') || ''),
            category: String(fd.get('category') || 'General'),
            brand: String(fd.get('brand') || ''),
            unit: String(fd.get('unit') || 'PCS'),
            purchasePrice: Number(fd.get('purchasePrice') || 0),
            sellingPrice: Number(fd.get('sellingPrice') || 0),
            wholesalePrice: Number(fd.get('wholesalePrice') || 0),
            retailPrice: Number(fd.get('retailPrice') || 0),
            gstRate: Number(fd.get('gstRate') || 0),
            taxInclusive: fd.get('taxInclusive') === 'on',
            openingStock: existing?.openingStock ?? Number(fd.get('currentStock') || 0),
            currentStock: Number(fd.get('currentStock') || 0),
            minStock: Number(fd.get('minStock') || 0),
            batchNumber: String(fd.get('batchNumber') || ''),
            serialNumber: String(fd.get('serialNumber') || ''),
            expiryDate: String(fd.get('expiryDate') || ''),
            location: String(fd.get('location') || 'Main Shop'),
            description: String(fd.get('description') || ''),
            imageDataUrl,
            showInStore: fd.get('showInStore') === 'on',
          });
          closeModal();
          showToast(existing ? 'Product updated.' : 'Product added to inventory.');
        } catch (err) {
          btn.disabled = false;
          btn.textContent = existing ? 'Update Product' : 'Save Product';
          showToast(err instanceof Error ? err.message : 'Failed to save product', 'error');
        }
      };
    },
    'max-w-3xl'
  );
}

function openStockAdjustModal(product: Product): void {
  const biz = getActiveBusiness();
  if (!biz || !state.user) return;

  openModal(
    `Stock Movement · ${product.name}`,
    `
      <div class="mb-4 p-3.5 rounded-xl bg-[#F9F9FB] dark:bg-[#1C1D21] border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between text-xs">
        <span class="text-[#6E6E73] dark:text-[#A1A1A6]">Current Available Stock</span>
        <span class="font-display font-bold text-base tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">${product.currentStock} ${escapeHtml(product.unit)}</span>
      </div>
      <form id="stock-adj-form" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Action Type *</label>
            <select name="txType" class="apple-input w-full px-3 py-2 text-sm">
              <option value="stock_in">Stock In (+ Add Qty)</option>
              <option value="stock_out">Stock Out (- Reduce Qty)</option>
              <option value="adjustment">Set Exact Stock Level</option>
              <option value="transfer">Stock Transfer (Warehouse / Rack)</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Quantity (${escapeHtml(product.unit)}) *</label>
            <input name="quantity" type="number" step="0.01" min="0.01" required value="1" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Date</label>
            <input name="date" type="date" value="${todayISO()}" class="apple-input w-full px-3 py-2 text-sm tabular-nums" />
          </div>
          <div>
            <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Location / Rack</label>
            <input name="location" value="${escapeHtml(product.location || 'Main Shop')}" class="apple-input w-full px-3 py-2 text-sm" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Reason / Notes</label>
          <input name="notes" placeholder="e.g. Damaged write-off / Godown transfer" class="apple-input w-full px-3 py-2 text-sm" />
        </div>
        <div class="flex justify-end gap-2.5 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
          <button type="button" data-close-modal class="apple-btn-secondary px-4 py-2 text-xs cursor-pointer">Cancel</button>
          <button type="submit" class="apple-btn-primary px-5 py-2 text-xs cursor-pointer">Update Stock</button>
        </div>
      </form>
    `,
    (body) => {
      const form = body.querySelector('#stock-adj-form') as HTMLFormElement;
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        try {
          await adjustProductStock(state.user!.uid, biz.id, product, {
            txType: String(fd.get('txType')) as 'stock_in' | 'stock_out' | 'adjustment' | 'transfer',
            quantity: Number(fd.get('quantity') || 0),
            date: String(fd.get('date') || todayISO()),
            location: String(fd.get('location') || ''),
            notes: String(fd.get('notes') || ''),
          });
          closeModal();
          showToast('Stock updated and logged in Stock Ledger.');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Stock update failed', 'error');
        }
      };
    },
    'max-w-lg'
  );
}

function openBarcodeModal(product: Product): void {
  const code = product.barcode || product.sku || product.id.slice(-8).toUpperCase();
  const svg = generateBarcodeSvg(code);
  openModal(
    `Barcode Label · ${product.name}`,
    `
      <div class="text-center space-y-4 py-2">
        <div class="inline-block p-5 rounded-2xl bg-white border border-black/10 text-[#1D1D1F] shadow-sm">
          <div class="font-display font-bold text-sm mb-1">${escapeHtml(product.name)}</div>
          <div class="text-xs text-[#6E6E73] mb-2 tabular-nums">MRP: ${formatINR(product.retailPrice || product.sellingPrice)} · HSN: ${escapeHtml(product.hsnCode || '—')}</div>
          <div class="flex justify-center">${svg}</div>
        </div>
        <div class="flex justify-center gap-2.5">
          <button type="button" id="btn-print-barcode" class="apple-btn-primary px-4 py-2 text-xs cursor-pointer">Print Barcode Label</button>
          <button type="button" data-close-modal class="apple-btn-secondary px-4 py-2 text-xs cursor-pointer">Close</button>
        </div>
      </div>
    `,
    (body) => {
      (body.querySelector('#btn-print-barcode') as HTMLButtonElement).onclick = () => {
        printHtmlDocument(
          `Barcode ${code}`,
          `<div style="text-align:center;padding:8px;"><div class="font-bold">${escapeHtml(product.name)}</div><div class="muted">MRP ${formatINR(product.retailPrice || product.sellingPrice)}</div>${svg}</div>`,
          true
        );
      };
    },
    'max-w-sm'
  );
}

export function renderInventoryView(container: HTMLElement): void {
  const biz = getActiveBusiness();
  if (!biz) return;

  let activeTab: 'products' | 'categories' | 'transactions' | 'profit' = 'products';
  let viewMode: 'list' | 'grid' = 'list';
  let localQuery = '';
  let catFilter = 'all';
  let stockFilter = 'all';
  let sortBy: 'name' | 'purchase' | 'selling' | 'stock' | 'value' | 'gst' = 'name';
  let sortDir: 'asc' | 'desc' = 'asc';
  let page = 1;
  let pageSize = 20;
  const selectedIds = new Set<string>();

  const draw = () => {
    const q = (localQuery || state.searchQuery).trim().toLowerCase();
    const products = state.data.products
      .filter((p) => (catFilter === 'all' ? true : (p.category || 'General') === catFilter))
      .filter((p) => {
        if (stockFilter === 'low') return p.itemType !== 'service' && p.currentStock <= p.minStock;
        if (stockFilter === 'out') return p.itemType !== 'service' && p.currentStock <= 0;
        if (stockFilter === 'expiring') {
          const cut = new Date();
          cut.setDate(cut.getDate() + 60);
          return Boolean(p.expiryDate && p.expiryDate <= cut.toISOString().slice(0, 10));
        }
        return true;
      })
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q) ||
          (p.hsnCode || '').toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const mult = sortDir === 'asc' ? 1 : -1;
        if (sortBy === 'purchase') return (a.purchasePrice - b.purchasePrice) * mult;
        if (sortBy === 'selling') return (a.sellingPrice - b.sellingPrice) * mult;
        if (sortBy === 'stock') return (a.currentStock - b.currentStock) * mult;
        if (sortBy === 'gst') return (a.gstRate - b.gstRate) * mult;
        if (sortBy === 'value') {
          const va = a.itemType === 'service' ? 0 : Math.max(0, a.currentStock) * a.purchasePrice;
          const vb = b.itemType === 'service' ? 0 : Math.max(0, b.currentStock) * b.purchasePrice;
          return (va - vb) * mult;
        }
        return a.name.localeCompare(b.name) * mult;
      });

    const totalPages = Math.max(1, Math.ceil(products.length / pageSize));
    if (page > totalPages) page = totalPages;
    const paged = products.slice((page - 1) * pageSize, page * pageSize);

    const totalCostVal = round2(state.data.products.reduce((s, p) => s + (p.itemType === 'service' ? 0 : Math.max(0, p.currentStock) * p.purchasePrice), 0));
    const totalSaleVal = round2(state.data.products.reduce((s, p) => s + (p.itemType === 'service' ? 0 : Math.max(0, p.currentStock) * p.sellingPrice), 0));
    const lowCount = state.data.products.filter((p) => p.itemType !== 'service' && p.currentStock <= p.minStock).length;
    const uniqueCats = Array.from(new Set([...state.data.categories.map((c) => c.name), ...state.data.products.map((p) => p.category || 'General')])).sort();
    const stmts = computeFinancialStatements(state.data);

    container.innerHTML = `
      <div class="space-y-5">
        <!-- Header -->
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 class="font-display font-bold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight">Inventory &amp; Products</h1>
            <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Minimal Apple catalog, barcodes, stock movements &amp; margin analytics</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="btn-export-inv" class="apple-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              ${icon('download', 'w-3.5 h-3.5')}
              <span>Export CSV</span>
            </button>
            <button type="button" id="btn-add-product" class="apple-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
              ${icon('plus', 'w-3.5 h-3.5')}
              <span>Add Product</span>
            </button>
          </div>
        </div>

        <!-- Valuation KPI Cards -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div class="apple-card p-4">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Total SKUs / Items</div>
            <div class="font-display font-bold text-2xl tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] mt-1">${state.data.products.length}</div>
            <div class="text-[11px] text-[#86868B] mt-1">${uniqueCats.length} categories</div>
          </div>
          <div class="apple-card p-4">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Stock Value (Cost)</div>
            <div class="font-display font-bold text-2xl tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] mt-1">${formatINR(totalCostVal)}</div>
            <div class="text-[11px] text-[#86868B] mt-1">Capital invested</div>
          </div>
          <div class="apple-card p-4">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Stock Value (Selling)</div>
            <div class="font-display font-bold text-2xl tabular-nums text-[#0071E3] dark:text-[#0A84FF] mt-1">${formatINR(totalSaleVal)}</div>
            <div class="text-[11px] text-[#86868B] mt-1">Potential revenue</div>
          </div>
          <div class="apple-card p-4">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Low Stock Alerts</div>
            <div class="font-display font-bold text-2xl tabular-nums ${lowCount > 0 ? 'text-[#D93025] dark:text-[#FF453A]' : 'text-[#1D8F4E] dark:text-[#32D74B]'} mt-1">${lowCount}</div>
            <div class="text-[11px] text-[#86868B] mt-1">${lowCount > 0 ? 'Needs replenishment' : 'Stock levels healthy'}</div>
          </div>
        </div>

        <!-- Tabs & View Mode Controls -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="apple-segmented overflow-x-auto max-w-full">
            ${(
              [
                ['products', 'Products & Stock'],
                ['transactions', 'Stock Ledger'],
                ['categories', 'Categories'],
                ['profit', 'Item-wise Profit'],
              ] as const
            )
              .map(
                ([k, lbl]) =>
                  `<button type="button" data-inv-tab="${k}" class="apple-segmented-btn ${activeTab === k ? 'is-active' : ''}">${lbl}</button>`
              )
              .join('')}
          </div>

          ${
            activeTab === 'products'
              ? `
            <div class="flex items-center gap-2">
              <div class="apple-segmented">
                <button type="button" data-view-mode="list" class="apple-segmented-btn !p-1.5 ${viewMode === 'list' ? 'is-active' : ''}" title="List View" aria-label="List View">${icon('list', 'w-4 h-4')}</button>
                <button type="button" data-view-mode="grid" class="apple-segmented-btn !p-1.5 ${viewMode === 'grid' ? 'is-active' : ''}" title="Grid View" aria-label="Grid View">${icon('grid', 'w-4 h-4')}</button>
              </div>
            </div>`
              : ''
          }
        </div>

        <!-- Tab Body -->
        ${
          activeTab === 'products'
            ? `
          <div class="apple-table-wrap">
            <!-- Toolbar -->
            <div class="p-4 border-b border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div class="relative flex-1 min-w-[200px] max-w-sm">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-[#86868B] pointer-events-none">${icon('search', 'w-4 h-4')}</span>
                <input id="inv-local-search" type="search" value="${escapeHtml(localQuery)}" placeholder="Search product, SKU, barcode, HSN..." class="apple-input w-full pl-9 pr-3 py-1.5 text-xs" />
              </div>
              <div class="flex flex-wrap items-center gap-2">
                ${
                  selectedIds.size > 0
                    ? `
                  <span class="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] tabular-nums">${selectedIds.size} selected</span>
                  <button type="button" id="btn-bulk-barcodes" class="apple-btn-secondary px-2.5 py-1.5 text-xs cursor-pointer">Print Barcodes</button>
                  <button type="button" id="btn-bulk-csv" class="apple-btn-secondary px-2.5 py-1.5 text-xs cursor-pointer">Export Selected</button>
                `
                    : ''
                }
                <select id="inv-cat-filter" class="apple-input px-3 py-1.5 text-xs cursor-pointer">
                  <option value="all">All Categories</option>
                  ${uniqueCats.map((c) => `<option value="${escapeHtml(c)}" ${c === catFilter ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                </select>
                <select id="inv-stock-filter" class="apple-input px-3 py-1.5 text-xs cursor-pointer">
                  <option value="all" ${stockFilter === 'all' ? 'selected' : ''}>All Stock</option>
                  <option value="low" ${stockFilter === 'low' ? 'selected' : ''}>Low Stock</option>
                  <option value="out" ${stockFilter === 'out' ? 'selected' : ''}>Out of Stock</option>
                  <option value="expiring" ${stockFilter === 'expiring' ? 'selected' : ''}>Expiring Soon</option>
                </select>
              </div>
            </div>

            ${
              viewMode === 'list'
                ? `
              <div class="overflow-x-auto">
                <table class="w-full text-sm apple-table">
                  <thead>
                    <tr>
                      <th class="w-10 px-4 py-3 text-center">
                        <input type="checkbox" id="inv-select-all" ${paged.length > 0 && paged.every((p) => selectedIds.has(p.id)) ? 'checked' : ''} class="rounded accent-[#0071E3] cursor-pointer" aria-label="Select all" />
                      </th>
                      <th class="text-left px-3 py-3"><button type="button" data-isort="name" class="inline-flex items-center gap-1 cursor-pointer">Product / SKU ${icon('sort', 'w-3 h-3')}</button></th>
                      <th class="text-left px-3 py-3">Category</th>
                      <th class="text-right px-3 py-3"><button type="button" data-isort="purchase" class="inline-flex items-center gap-1 cursor-pointer">Purchase ${icon('sort', 'w-3 h-3')}</button></th>
                      <th class="text-right px-3 py-3"><button type="button" data-isort="selling" class="inline-flex items-center gap-1 cursor-pointer">Selling ${icon('sort', 'w-3 h-3')}</button></th>
                      <th class="text-right px-3 py-3"><button type="button" data-isort="gst" class="inline-flex items-center gap-1 cursor-pointer">GST ${icon('sort', 'w-3 h-3')}</button></th>
                      <th class="text-right px-3 py-3"><button type="button" data-isort="stock" class="inline-flex items-center gap-1 cursor-pointer">Stock ${icon('sort', 'w-3 h-3')}</button></th>
                      <th class="text-right px-3 py-3"><button type="button" data-isort="value" class="inline-flex items-center gap-1 cursor-pointer">Value ${icon('sort', 'w-3 h-3')}</button></th>
                      <th class="text-right px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${
                      paged.length === 0
                        ? `<tr><td colspan="9">${renderEmptyState('inventory', 'No products match your filter', 'Add your first product or clear search filters to view your catalog.')}</td></tr>`
                        : paged
                            .map((p) => {
                              const isOut = p.itemType !== 'service' && p.currentStock <= 0;
                              const isLow = p.itemType !== 'service' && p.currentStock <= p.minStock;
                              const stockBadge =
                                p.itemType === 'service'
                                  ? renderStatusText('Service', 'muted')
                                  : isOut
                                  ? renderStatusText(`0 ${p.unit}`, 'red')
                                  : isLow
                                  ? renderStatusText(`${p.currentStock} ${p.unit}`, 'amber')
                                  : renderStatusText(`${p.currentStock} ${p.unit}`, 'green');
                              return `
                              <tr>
                                <td class="px-4 py-3 text-center">
                                  <input type="checkbox" data-inv-chk="${p.id}" ${selectedIds.has(p.id) ? 'checked' : ''} class="rounded accent-[#0071E3] cursor-pointer" />
                                </td>
                                <td class="px-3 py-3">
                                  <div class="flex items-center gap-3">
                                    ${
                                      p.imageDataUrl
                                        ? `<img src="${escapeHtml(p.imageDataUrl)}" alt="${escapeHtml(p.name)}" referrerpolicy="no-referrer" class="w-9 h-9 rounded-xl object-cover border border-black/8 dark:border-white/10 shrink-0" />`
                                        : `<div class="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${avatarTone(p.name)}">${getInitials(p.name)}</div>`
                                    }
                                    <div class="min-w-0">
                                      <div class="text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate max-w-[230px]">${highlightMatch(p.name, q)}</div>
                                      <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6] tabular-nums">SKU ${highlightMatch(p.sku || '—', q)} · HSN ${highlightMatch(p.hsnCode || '—', q)}</div>
                                    </div>
                                  </div>
                                </td>
                                <td class="px-3 py-3 text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
                                  <div class="text-[#1D1D1F] dark:text-[#F5F5F7] font-medium">${escapeHtml(p.category || 'General')}</div>
                                  <div class="text-[11px] text-[#86868B]">${[p.brand, p.batchNumber ? `Batch ${p.batchNumber}` : '', p.expiryDate ? `Exp ${formatDate(p.expiryDate)}` : ''].filter(Boolean).join(' · ') || '—'}</div>
                                </td>
                                <td class="px-3 py-3 text-right tabular-nums text-xs text-[#6E6E73] dark:text-[#A1A1A6] whitespace-nowrap">${formatINR(p.purchasePrice)}</td>
                                <td class="px-3 py-3 text-right tabular-nums text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap">${formatINR(p.sellingPrice)}</td>
                                <td class="px-3 py-3 text-right tabular-nums text-xs text-[#6E6E73] dark:text-[#A1A1A6] whitespace-nowrap">${p.gstRate}%</td>
                                <td class="px-3 py-3 text-right whitespace-nowrap tabular-nums">${stockBadge}</td>
                                <td class="px-3 py-3 text-right tabular-nums text-xs text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap">${p.itemType === 'service' ? '—' : formatINR(Math.max(0, p.currentStock) * p.purchasePrice)}</td>
                                <td class="px-4 py-3 text-right whitespace-nowrap text-xs space-x-2">
                                  ${p.itemType !== 'service' ? `<button type="button" data-adj-prod="${p.id}" class="font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">Stock</button>` : ''}
                                  <button type="button" data-bc-prod="${p.id}" class="text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white cursor-pointer">Barcode</button>
                                  <button type="button" data-edit-prod="${p.id}" class="text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white cursor-pointer">Edit</button>
                                  <button type="button" data-del-prod="${p.id}" class="text-[#D93025] dark:text-[#FF453A] hover:underline cursor-pointer">Delete</button>
                                </td>
                              </tr>`;
                            })
                            .join('')
                    }
                  </tbody>
                </table>
              </div>
            `
                : `
              <!-- Minimal Apple Grid View -->
              <div class="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                ${
                  paged.length === 0
                    ? `<div class="col-span-full">${renderEmptyState('inventory', 'No products found', 'Add products to see them in your visual catalog.')}</div>`
                    : paged
                        .map((p) => {
                          const isOut = p.itemType !== 'service' && p.currentStock <= 0;
                          const isLow = p.itemType !== 'service' && p.currentStock <= p.minStock;
                          const stockNode =
                            p.itemType === 'service'
                              ? renderStatusText('Service', 'muted')
                              : isOut
                              ? renderStatusText('Out of stock', 'red')
                              : isLow
                              ? renderStatusText(`${p.currentStock} ${p.unit} (Low)`, 'amber')
                              : renderStatusText(`${p.currentStock} ${p.unit}`, 'green');
                          return `
                          <div class="p-4 rounded-2xl border border-black/[0.07] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-[#1C1D21] flex flex-col justify-between hover:border-black/15 dark:hover:border-white/15 transition-all">
                            <div>
                              <div class="flex items-start justify-between gap-2 mb-3">
                                ${
                                  p.imageDataUrl
                                    ? `<img src="${escapeHtml(p.imageDataUrl)}" alt="${escapeHtml(p.name)}" referrerpolicy="no-referrer" class="w-12 h-12 rounded-xl object-cover border border-black/8" />`
                                    : `<div class="w-12 h-12 rounded-xl flex items-center justify-center text-sm font-bold ${avatarTone(p.name)}">${getInitials(p.name)}</div>`
                                }
                                ${stockNode}
                              </div>
                              <div class="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] line-clamp-1">${highlightMatch(p.name, q)}</div>
                              <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5 tabular-nums">${escapeHtml(p.category || 'General')} · SKU ${escapeHtml(p.sku || '—')} · GST ${p.gstRate}%</div>
                              <div class="mt-3 flex items-baseline justify-between">
                                <span class="font-display font-bold text-lg tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">${formatINR(p.sellingPrice)}</span>
                                <span class="text-[11px] text-[#86868B] tabular-nums">Cost ${formatINR(p.purchasePrice)}</span>
                              </div>
                            </div>
                            <div class="mt-3.5 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between text-xs">
                              ${p.itemType !== 'service' ? `<button type="button" data-adj-prod="${p.id}" class="font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">Adjust Stock</button>` : '<span></span>'}
                              <div class="space-x-2.5">
                                <button type="button" data-bc-prod="${p.id}" class="text-[#6E6E73] hover:text-[#1D1D1F] dark:hover:text-white cursor-pointer">Barcode</button>
                                <button type="button" data-edit-prod="${p.id}" class="text-[#6E6E73] hover:text-[#1D1D1F] dark:hover:text-white cursor-pointer">Edit</button>
                              </div>
                            </div>
                          </div>`;
                        })
                        .join('')
                }
              </div>
            `
            }
            ${renderPaginationBar(products.length, page, pageSize, 'inv-pg')}
          </div>`
            : activeTab === 'transactions'
            ? `
          <div class="apple-table-wrap">
            <div class="overflow-x-auto">
              <table class="w-full text-sm apple-table">
                <thead>
                  <tr>
                    <th class="text-left px-4 py-3">Date</th>
                    <th class="text-left px-4 py-3">Product</th>
                    <th class="text-left px-4 py-3">Movement</th>
                    <th class="text-right px-4 py-3">Qty Change</th>
                    <th class="text-right px-4 py-3">After Stock</th>
                    <th class="text-left px-4 py-3">Ref / Notes</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    state.data.stockTransactions.length === 0
                      ? `<tr><td colspan="6">${renderEmptyState('inventory', 'No stock movements logged yet', 'Sales, purchases, and manual stock adjustments appear here automatically.')}</td></tr>`
                      : [...state.data.stockTransactions]
                          .sort((a, b) => b.date.localeCompare(a.date))
                          .slice(0, 120)
                          .map(
                            (tx) => `
                        <tr>
                          <td class="px-4 py-2.5 tabular-nums text-xs text-[#6E6E73] dark:text-[#A1A1A6] whitespace-nowrap">${formatDate(tx.date)}</td>
                          <td class="px-4 py-2.5 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">${escapeHtml(tx.productName)}</td>
                          <td class="px-4 py-2.5 text-xs uppercase text-[#6E6E73] dark:text-[#A1A1A6]">${escapeHtml(tx.txType.replace('_', ' '))}</td>
                          <td class="px-4 py-2.5 text-right tabular-nums text-xs font-bold ${tx.quantity >= 0 ? 'text-[#1D8F4E] dark:text-[#32D74B]' : 'text-[#D93025] dark:text-[#FF453A]'}">${tx.quantity >= 0 ? '+' : ''}${tx.quantity}</td>
                          <td class="px-4 py-2.5 text-right tabular-nums text-xs text-[#1D1D1F] dark:text-[#F5F5F7]">${tx.afterStock ?? '—'}</td>
                          <td class="px-4 py-2.5 text-xs text-[#6E6E73] dark:text-[#A1A1A6]">${escapeHtml(tx.refNumber || '')} ${escapeHtml(tx.notes || '')}</td>
                        </tr>`
                          )
                          .join('')
                  }
                </tbody>
              </table>
            </div>
          </div>`
            : activeTab === 'categories'
            ? `
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <form id="cat-add-form" class="apple-card p-5 space-y-3.5 h-fit">
              <h3 class="font-display font-semibold text-sm text-[#1D1D1F] dark:text-[#F5F5F7]">Add Product Category</h3>
              <div>
                <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Category Name *</label>
                <input name="name" required maxlength="100" placeholder="e.g. Cables & Accessories" class="apple-input w-full px-3 py-2 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Description</label>
                <input name="description" maxlength="300" placeholder="Optional note" class="apple-input w-full px-3 py-2 text-sm" />
              </div>
              <button type="submit" class="apple-btn-primary w-full py-2 text-xs cursor-pointer">Save Category</button>
            </form>
            <div class="lg:col-span-2 apple-card divide-y divide-black/[0.05] dark:divide-white/[0.06] overflow-hidden">
              ${
                state.data.categories.length === 0
                  ? renderEmptyState('inventory', 'No custom categories yet', 'Create categories to organize your product catalog cleanly.')
                  : state.data.categories
                      .map(
                        (c) => `
                    <div class="px-5 py-3.5 flex items-center justify-between gap-4">
                      <div>
                        <div class="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">${escapeHtml(c.name)}</div>
                        <div class="text-xs text-[#6E6E73] dark:text-[#A1A1A6]">${escapeHtml(c.description || '—')} · ${state.data.products.filter((p) => p.category === c.name).length} items</div>
                      </div>
                      <button type="button" data-del-cat="${c.id}" class="text-xs font-semibold text-[#D93025] dark:text-[#FF453A] hover:underline cursor-pointer">Delete</button>
                    </div>`
                      )
                      .join('')
              }
            </div>
          </div>`
            : `
          <div class="apple-table-wrap">
            <div class="overflow-x-auto">
              <table class="w-full text-sm apple-table">
                <thead>
                  <tr>
                    <th class="text-left px-4 py-3">Item</th>
                    <th class="text-right px-4 py-3">Qty Sold</th>
                    <th class="text-right px-4 py-3">Net Revenue</th>
                    <th class="text-right px-4 py-3">Cost (COGS)</th>
                    <th class="text-right px-4 py-3">Gross Profit</th>
                    <th class="text-right px-4 py-3">Margin %</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    stmts.itemWiseProfit.length === 0
                      ? `<tr><td colspan="6">${renderEmptyState('reports', 'No sales margins yet', 'Record sales invoices to inspect per-item profitability.')}</td></tr>`
                      : stmts.itemWiseProfit
                          .map(
                            (r) => `
                        <tr>
                          <td class="px-4 py-3 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">${escapeHtml(r.name)}</td>
                          <td class="px-4 py-3 text-right tabular-nums text-xs">${r.qtySold}</td>
                          <td class="px-4 py-3 text-right tabular-nums text-xs">${formatINR(r.revenue)}</td>
                          <td class="px-4 py-3 text-right tabular-nums text-xs text-[#6E6E73] dark:text-[#A1A1A6]">${formatINR(r.cost)}</td>
                          <td class="px-4 py-3 text-right tabular-nums text-xs font-bold ${r.profit >= 0 ? 'text-[#1D8F4E] dark:text-[#32D74B]' : 'text-[#D93025] dark:text-[#FF453A]'}">${formatINR(r.profit)}</td>
                          <td class="px-4 py-3 text-right tabular-nums text-xs font-medium">${r.marginPct}%</td>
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
    `;

    // Wire events
    (container.querySelector('#btn-add-product') as HTMLButtonElement).onclick = () => openProductModal();
    (container.querySelector('#btn-export-inv') as HTMLButtonElement).onclick = () => {
      exportRowsToCsv(
        `Inventory_${biz.name.replace(/\s+/g, '_')}.csv`,
        ['Name', 'SKU', 'Barcode', 'HSN', 'Category', 'Unit', 'Purchase Price', 'Selling Price', 'GST %', 'Stock', 'Stock Value'],
        products.map((p) => [p.name, p.sku || '', p.barcode || '', p.hsnCode || '', p.category || 'General', p.unit, p.purchasePrice, p.sellingPrice, p.gstRate, p.currentStock, round2(Math.max(0, p.currentStock) * p.purchasePrice)])
      );
      showToast(`Exported ${products.length} products to CSV.`);
    };

    container.querySelectorAll<HTMLButtonElement>('[data-inv-tab]').forEach((b) => {
      b.onclick = () => {
        activeTab = b.dataset.invTab as typeof activeTab;
        draw();
      };
    });
    container.querySelectorAll<HTMLButtonElement>('[data-view-mode]').forEach((b) => {
      b.onclick = () => {
        viewMode = b.dataset.viewMode as 'list' | 'grid';
        draw();
      };
    });

    const searchInput = container.querySelector('#inv-local-search') as HTMLInputElement | null;
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        localQuery = searchInput.value;
        page = 1;
        const pos = searchInput.selectionStart;
        draw();
        const next = container.querySelector('#inv-local-search') as HTMLInputElement | null;
        if (next) {
          next.focus();
          if (pos !== null) next.setSelectionRange(pos, pos);
        }
      });
    }

    const catSel = container.querySelector('#inv-cat-filter') as HTMLSelectElement | null;
    if (catSel) catSel.onchange = () => { catFilter = catSel.value; page = 1; draw(); };
    const stkSel = container.querySelector('#inv-stock-filter') as HTMLSelectElement | null;
    if (stkSel) stkSel.onchange = () => { stockFilter = stkSel.value; page = 1; draw(); };

    container.querySelectorAll<HTMLButtonElement>('[data-isort]').forEach((b) => {
      b.onclick = () => {
        const key = b.dataset.isort as typeof sortBy;
        if (sortBy === key) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        else {
          sortBy = key;
          sortDir = 'asc';
        }
        draw();
      };
    });

    const selectAll = container.querySelector('#inv-select-all') as HTMLInputElement | null;
    if (selectAll) {
      selectAll.onchange = () => {
        if (selectAll.checked) paged.forEach((p) => selectedIds.add(p.id));
        else paged.forEach((p) => selectedIds.delete(p.id));
        draw();
      };
    }
    container.querySelectorAll<HTMLInputElement>('[data-inv-chk]').forEach((chk) => {
      chk.onchange = () => {
        const id = chk.dataset.invChk!;
        if (chk.checked) selectedIds.add(id);
        else selectedIds.delete(id);
        draw();
      };
    });

    container.querySelector('#btn-bulk-csv')?.addEventListener('click', () => {
      const rows = state.data.products.filter((p) => selectedIds.has(p.id));
      exportRowsToCsv(
        `Selected_Products_${biz.name.replace(/\s+/g, '_')}.csv`,
        ['Name', 'SKU', 'HSN', 'Category', 'Purchase', 'Selling', 'GST %', 'Stock'],
        rows.map((p) => [p.name, p.sku || '', p.hsnCode || '', p.category || '', p.purchasePrice, p.sellingPrice, p.gstRate, p.currentStock])
      );
      showToast(`Exported ${rows.length} selected products.`);
    });

    container.querySelector('#btn-bulk-barcodes')?.addEventListener('click', () => {
      const rows = state.data.products.filter((p) => selectedIds.has(p.id));
      const sheet = rows
        .map((p) => {
          const code = p.barcode || p.sku || p.id.slice(-8).toUpperCase();
          return `<div style="display:inline-block;border:1px solid #ddd;padding:10px;margin:6px;text-align:center;width:210px;"><div class="font-bold" style="font-size:11px;">${escapeHtml(p.name)}</div><div class="muted">MRP ${formatINR(p.retailPrice || p.sellingPrice)}</div>${generateBarcodeSvg(code)}</div>`;
        })
        .join('');
      printHtmlDocument('Bulk Barcodes', `<div>${sheet}</div>`, false);
    });

    container.querySelectorAll<HTMLButtonElement>('[data-edit-prod]').forEach((b) => {
      b.onclick = () => {
        const p = state.data.products.find((x) => x.id === b.dataset.editProd);
        if (p) openProductModal(p);
      };
    });
    container.querySelectorAll<HTMLButtonElement>('[data-adj-prod]').forEach((b) => {
      b.onclick = () => {
        const p = state.data.products.find((x) => x.id === b.dataset.adjProd);
        if (p) openStockAdjustModal(p);
      };
    });
    container.querySelectorAll<HTMLButtonElement>('[data-bc-prod]').forEach((b) => {
      b.onclick = () => {
        const p = state.data.products.find((x) => x.id === b.dataset.bcProd);
        if (p) openBarcodeModal(p);
      };
    });
    container.querySelectorAll<HTMLButtonElement>('[data-del-prod]').forEach((b) => {
      b.onclick = () => {
        const p = state.data.products.find((x) => x.id === b.dataset.delProd);
        if (!p) return;
        openConfirmModal(`Delete "${p.name}"?`, 'This removes the product from active inventory. Historical invoices and stock transactions remain intact.', 'Delete Product', async () => {
          await deleteProduct(biz.id, p.id);
          selectedIds.delete(p.id);
          showToast('Product deleted.');
        });
      };
    });

    container.querySelector('#inv-pg-prev')?.addEventListener('click', () => { if (page > 1) { page--; draw(); } });
    container.querySelector('#inv-pg-next')?.addEventListener('click', () => { if (page < totalPages) { page++; draw(); } });
    container.querySelector('#inv-pg-pagesize')?.addEventListener('change', (e) => { pageSize = Number((e.target as HTMLSelectElement).value) || 20; page = 1; draw(); });

    const catForm = container.querySelector('#cat-add-form') as HTMLFormElement | null;
    if (catForm) {
      catForm.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(catForm);
        await saveCategory(state.user!.uid, biz.id, { name: String(fd.get('name') || ''), description: String(fd.get('description') || '') });
        showToast('Category created.');
      };
    }
    container.querySelectorAll<HTMLButtonElement>('[data-del-cat]').forEach((b) => {
      b.onclick = async () => {
        await deleteCategory(biz.id, b.dataset.delCat!);
        showToast('Category deleted.');
      };
    });
  };

  draw();
}
