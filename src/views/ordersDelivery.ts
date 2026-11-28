import { convertDocumentToInvoice, updateInvoiceMeta } from '../services/db';
import { getActiveBusiness, showToast, state } from '../store';
import { DocType } from '../types';
import { escapeHtml, formatDate, formatINR, todayISO } from '../utils/format';
import { openInvoiceBuilderModal, openInvoicePreviewModal } from './billing';

export function renderOrdersView(container: HTMLElement): void {
  const biz = getActiveBusiness();
  if (!biz) return;

  let tab: 'sales_order' | 'purchase_order' = 'sales_order';
  const today = todayISO();

  const draw = () => {
    const orders = state.data.invoices
      .filter((i) => i.docType === tab)
      .sort((a, b) => b.date.localeCompare(a.date));

    const pendingCount = orders.filter((o) => o.status === 'pending' || o.status === 'active').length;
    const overdueCount = orders.filter((o) => o.dueDate && o.dueDate < today && o.status !== 'converted' && o.status !== 'completed' && o.status !== 'cancelled').length;

    container.innerHTML = `
      <div class="space-y-6 animate-fade-in">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 class="font-display font-semibold text-2xl sm:text-[28px] tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">Orders</h1>
            <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Track Sales Orders &amp; Purchase Orders, due dates, overdue alerts &amp; 1-click Invoice conversion</p>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" id="btn-new-po" class="apple-btn-secondary px-3.5 py-2 text-[13px] whitespace-nowrap cursor-pointer">+ Purchase Order</button>
            <button type="button" id="btn-new-so" class="apple-btn-primary px-4 py-2 text-[13px] whitespace-nowrap cursor-pointer">+ Sales Order</button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Total ${tab === 'sales_order' ? 'Sales' : 'Purchase'} Orders</div>
            <div class="font-display font-semibold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] mt-1.5 tabular-nums">${orders.length}</div>
          </div>
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Pending Fulfillment</div>
            <div class="font-display font-semibold text-2xl text-[#0071E3] dark:text-[#0A84FF] mt-1.5 tabular-nums">${pendingCount}</div>
          </div>
          <div class="apple-card p-5">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Overdue Orders</div>
            <div class="font-display font-semibold text-2xl ${overdueCount > 0 ? 'text-[#D93025] dark:text-[#FF453A]' : 'text-[#1D8F4E] dark:text-[#32D74B]'} mt-1.5 tabular-nums">${overdueCount}</div>
          </div>
        </div>

        <div class="apple-segmented">
          <button type="button" data-otab="sales_order" class="cursor-pointer ${tab === 'sales_order' ? 'active' : ''}">Sales Orders</button>
          <button type="button" data-otab="purchase_order" class="cursor-pointer ${tab === 'purchase_order' ? 'active' : ''}">Purchase Orders</button>
        </div>

        <div class="apple-table-wrap">
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead>
                <tr class="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 bg-slate-50 dark:bg-slate-950/60">
                  <th class="text-left font-semibold px-4 py-3">Order # &amp; Date</th>
                  <th class="text-left font-semibold px-4 py-3">Party</th>
                  <th class="text-left font-semibold px-4 py-3">Due Date</th>
                  <th class="text-right font-semibold px-4 py-3">Order Value</th>
                  <th class="text-left font-semibold px-4 py-3">Status</th>
                  <th class="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                ${
                  orders.length === 0
                    ? `<tr><td colspan="6" class="px-4 py-10 text-center text-xs text-slate-500">No orders created yet.</td></tr>`
                    : orders
                        .map((o) => {
                          const isOverdue = Boolean(o.dueDate && o.dueDate < today && o.status !== 'converted' && o.status !== 'completed' && o.status !== 'cancelled');
                          return `
                      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td class="px-4 py-3 font-mono text-xs font-semibold">${escapeHtml(o.invoiceNumber)} <div class="text-[11px] font-normal text-slate-500">${formatDate(o.date)}</div></td>
                        <td class="px-4 py-3 text-xs font-medium">${escapeHtml(o.partyName)}</td>
                        <td class="px-4 py-3 font-mono text-xs ${isOverdue ? 'text-red-600 font-bold' : 'text-slate-600'}">${o.dueDate ? formatDate(o.dueDate) : '—'}${isOverdue ? ' (Overdue)' : ''}</td>
                        <td class="px-4 py-3 text-right font-mono text-xs font-bold">${formatINR(o.grandTotal)}</td>
                        <td class="px-4 py-3 text-xs font-semibold capitalize ${o.status === 'converted' || o.status === 'completed' ? 'text-emerald-600' : o.status === 'cancelled' ? 'text-red-600' : 'text-blue-600'}">${escapeHtml(o.status)}</td>
                        <td class="px-4 py-3 text-right text-xs whitespace-nowrap space-x-2">
                          <button type="button" data-view-ord="${o.id}" class="text-blue-600 hover:underline font-semibold cursor-pointer">View</button>
                          ${
                            o.status !== 'converted' && o.status !== 'cancelled'
                              ? `<button type="button" data-conv-ord="${o.id}" class="text-emerald-600 hover:underline font-semibold cursor-pointer">Convert to Invoice</button>`
                              : ''
                          }
                        </td>
                      </tr>`;
                        })
                        .join('')
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    (container.querySelector('#btn-new-so') as HTMLButtonElement).onclick = () => openInvoiceBuilderModal('sales_order');
    (container.querySelector('#btn-new-po') as HTMLButtonElement).onclick = () => openInvoiceBuilderModal('purchase_order');
    container.querySelectorAll<HTMLButtonElement>('[data-otab]').forEach((b) => {
      b.onclick = () => { tab = b.dataset.otab as typeof tab; draw(); };
    });
    container.querySelectorAll<HTMLButtonElement>('[data-view-ord]').forEach((b) => {
      b.onclick = () => {
        const inv = state.data.invoices.find((i) => i.id === b.dataset.viewOrd);
        if (inv) openInvoicePreviewModal(inv);
      };
    });
    container.querySelectorAll<HTMLButtonElement>('[data-conv-ord]').forEach((b) => {
      b.onclick = async () => {
        const ord = state.data.invoices.find((i) => i.id === b.dataset.convOrd);
        if (!ord || !state.user) return;
        const target: DocType = ord.docType === 'purchase_order' ? 'purchase' : 'sale_gst';
        await convertDocumentToInvoice(state.user.uid, biz, state.data, ord, target);
        showToast(`Order ${ord.invoiceNumber} converted to live invoice!`);
      };
    });
  };

  draw();
}

export function renderDeliveryView(container: HTMLElement): void {
  const biz = getActiveBusiness();
  if (!biz) return;

  const challans = state.data.invoices
    .filter((i) => i.docType === 'delivery_challan')
    .sort((a, b) => b.date.localeCompare(a.date));

  container.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="font-display font-bold text-xl sm:text-2xl text-slate-900 dark:text-slate-100">Delivery Challans &amp; Dispatch</h1>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Manage consignor/consignee details, shipment vehicles, delivery receipts &amp; invoice conversion</p>
        </div>
        <button type="button" id="btn-new-dc" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold whitespace-nowrap cursor-pointer">+ New Delivery Challan</button>
      </div>

      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 bg-slate-50 dark:bg-slate-950/60">
                <th class="text-left font-semibold px-4 py-3">Challan # &amp; Date</th>
                <th class="text-left font-semibold px-4 py-3">Consignee / Party</th>
                <th class="text-left font-semibold px-4 py-3">Vehicle / EWB</th>
                <th class="text-right font-semibold px-4 py-3">Goods Value</th>
                <th class="text-left font-semibold px-4 py-3">Delivery Status</th>
                <th class="text-right font-semibold px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              ${
                challans.length === 0
                  ? `<tr><td colspan="6" class="px-4 py-12 text-center text-sm text-slate-500">No delivery challans created yet. Click "+ New Delivery Challan" to dispatch goods.</td></tr>`
                  : challans
                      .map(
                        (dc) => `
                    <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td class="px-4 py-3 font-mono text-xs font-semibold">${escapeHtml(dc.invoiceNumber)}<div class="text-[11px] font-normal text-slate-500">${formatDate(dc.date)}</div></td>
                      <td class="px-4 py-3 text-xs">
                        <div class="font-semibold text-slate-900 dark:text-slate-100">${escapeHtml(dc.partyName)}</div>
                        <div class="text-[11px] text-slate-500 truncate max-w-[200px]">${escapeHtml(dc.consigneeDetails || dc.partyAddress || '—')}</div>
                      </td>
                      <td class="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400">${escapeHtml(dc.vehicleNo || '—')}${dc.ewayBillNo ? ` · EWB ${escapeHtml(dc.ewayBillNo)}` : ''}</td>
                      <td class="px-4 py-3 text-right font-mono text-xs font-bold">${formatINR(dc.grandTotal)}</td>
                      <td class="px-4 py-3">
                        <select data-dc-status="${dc.id}" ${dc.status === 'cancelled' ? 'disabled' : ''} class="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                          ${['Dispatched', 'In Transit', 'Delivered', 'Returned']
                            .map((st) => `<option value="${st}" ${(dc.deliveryStatus || 'Dispatched') === st ? 'selected' : ''}>${st}</option>`)
                            .join('')}
                        </select>
                      </td>
                      <td class="px-4 py-3 text-right text-xs whitespace-nowrap space-x-2">
                        <button type="button" data-view-dc="${dc.id}" class="text-blue-600 hover:underline font-semibold cursor-pointer">Print Receipt</button>
                        ${dc.status !== 'converted' && dc.status !== 'cancelled' ? `<button type="button" data-conv-dc="${dc.id}" class="text-emerald-600 hover:underline font-semibold cursor-pointer">Convert to Invoice</button>` : `<span class="text-slate-400 capitalize">${escapeHtml(dc.status)}</span>`}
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

  (container.querySelector('#btn-new-dc') as HTMLButtonElement).onclick = () => openInvoiceBuilderModal('delivery_challan');
  container.querySelectorAll<HTMLSelectElement>('[data-dc-status]').forEach((sel) => {
    sel.onchange = async () => {
      await updateInvoiceMeta(biz.id, sel.dataset.dcStatus!, { deliveryStatus: sel.value });
      showToast(`Delivery status updated to ${sel.value}.`);
    };
  });
  container.querySelectorAll<HTMLButtonElement>('[data-view-dc]').forEach((b) => {
    b.onclick = () => {
      const dc = state.data.invoices.find((i) => i.id === b.dataset.viewDc);
      if (dc) openInvoicePreviewModal(dc);
    };
  });
  container.querySelectorAll<HTMLButtonElement>('[data-conv-dc]').forEach((b) => {
    b.onclick = async () => {
      const dc = state.data.invoices.find((i) => i.id === b.dataset.convDc);
      if (!dc || !state.user) return;
      await convertDocumentToInvoice(state.user.uid, biz, state.data, dc, 'sale_gst');
      showToast(`Challan ${dc.invoiceNumber} converted to Tax Invoice!`);
    };
  });
}
