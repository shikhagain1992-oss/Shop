import {
  cancelInvoiceWithReversal,
  convertDocumentToInvoice,
  nextDocNumber,
  saveInvoice,
  updateInvoiceMeta,
} from '../services/db';
import { closeModal, getActiveBusiness, openConfirmModal, openModal, showToast, state } from '../store';
import {
  Business,
  DOC_TYPE_LABELS,
  DocType,
  GST_RATES,
  INDIAN_STATES,
  Invoice,
  PAYMENT_METHODS,
  PRODUCT_UNITS,
  TaxMode,
} from '../types';
import {
  highlightMatch,
  renderEmptyState,
  renderPaginationBar,
  renderStatusText,
} from '../ui/components';
import { icon } from '../ui/icons';
import { attachPartyAutocomplete, attachProductAutocomplete } from '../ui/smartSearch';
import { calculateInvoiceTotals, isSaleDoc } from '../utils/accounting';
import {
  escapeHtml,
  exportRowsToCsv,
  formatDate,
  formatINR,
  generateQrCodeSvg,
  numberToIndianWords,
  printHtmlDocument,
  round2,
  todayISO,
} from '../utils/format';

export type BillPrintTemplate = 'modern' | 'classic' | 'thermal' | 'thermal80' | 'thermal58';

export function buildInvoicePrintHtml(business: Business, inv: Invoice, template: BillPrintTemplate = 'modern'): string {
  const isThermal = template === 'thermal' || template === 'thermal80' || template === 'thermal58';
  const is58mm = template === 'thermal58';
  const qrSize = is58mm ? 104 : isThermal ? 124 : 118;

  const hasUpi = Boolean(business.upiId && business.upiId.trim());
  const payAmount = round2(inv.balanceAmount > 0 ? inv.balanceAmount : inv.grandTotal);
  const qrPayload = hasUpi
    ? `upi://pay?pa=${encodeURIComponent(business.upiId!.trim())}&pn=${encodeURIComponent(business.name.slice(0, 30))}&am=${payAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(inv.invoiceNumber)}`
    : `BILL:${inv.invoiceNumber}|${business.name.slice(0, 20)}|GST:${business.gstin || 'NA'}|DT:${inv.date}|AMT:${round2(inv.grandTotal).toFixed(2)}`;
  const qrSvg = generateQrCodeSvg(qrPayload, qrSize);
  const qrCaption = hasUpi ? `Scan UPI QR to Pay ${formatINR(payAmount)}` : `GST Bill QR · ${inv.invoiceNumber}`;
  const qrSubCaption = hasUpi ? `UPI: ${business.upiId}` : 'Add UPI ID in Settings for instant scan pay';

  if (isThermal) {
    return `
      <div style="text-align:center;color:#000000;">
        <div class="font-bold" style="font-size:${is58mm ? '13px' : '15px'};letter-spacing:-0.01em;">${escapeHtml(business.name)}</div>
        ${business.address || business.city ? `<div class="muted">${escapeHtml([business.address, business.city, business.state].filter(Boolean).join(', '))}</div>` : ''}
        ${business.phone ? `<div class="muted font-numeric">Ph: ${escapeHtml(business.phone)}</div>` : ''}
        ${business.gstin ? `<div class="font-bold font-numeric" style="font-size:${is58mm ? '9.5px' : '10.5px'};margin-top:2px;">GSTIN: ${escapeHtml(business.gstin)}</div>` : ''}
        <hr/>
        <div class="font-bold" style="font-size:${is58mm ? '11px' : '12px'};text-transform:uppercase;letter-spacing:0.03em;">${escapeHtml(DOC_TYPE_LABELS[inv.docType])}</div>
        <div class="flex font-numeric" style="margin-top:3px;font-size:${is58mm ? '9.5px' : '10.5px'};">
          <span><strong>Bill:</strong> ${escapeHtml(inv.invoiceNumber)}</span>
          <span>${formatDate(inv.date)}</span>
        </div>
        <div style="text-align:left;margin-top:3px;font-size:${is58mm ? '9.5px' : '10.5px'};">
          <div><strong>Customer:</strong> ${escapeHtml(inv.partyName)}</div>
          ${inv.partyPhone ? `<div class="muted font-numeric">Mob: ${escapeHtml(inv.partyPhone)}</div>` : ''}
          ${inv.partyGstin ? `<div class="muted font-numeric">Party GSTIN: ${escapeHtml(inv.partyGstin)}</div>` : ''}
        </div>
        <hr/>
      </div>
      <table style="font-size:${is58mm ? '9.5px' : '10.5px'};color:#000000;">
        <thead>
          <tr>
            <th>Item</th>
            <th class="text-right">Qty</th>
            ${is58mm ? '' : '<th class="text-right">Rate</th>'}
            <th class="text-right">Amt</th>
          </tr>
        </thead>
        <tbody>
          ${inv.items
            .map(
              (it) => `<tr>
              <td>
                <strong>${escapeHtml(it.name)}</strong>
                <div class="muted font-numeric">${formatINR(it.rate)} × ${it.qty} ${escapeHtml(it.unit)}${it.hsnCode ? ` · HSN ${escapeHtml(it.hsnCode)}` : ''}${it.gstRate ? ` · ${it.gstRate}% GST` : ''}</div>
              </td>
              <td class="text-right font-numeric">${it.qty}</td>
              ${is58mm ? '' : `<td class="text-right font-numeric">${round2(it.rate).toFixed(2)}</td>`}
              <td class="text-right font-numeric font-bold">${round2(it.total).toFixed(2)}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
      <hr/>
      <div style="font-size:${is58mm ? '10px' : '11px'};color:#000000;">
        <div class="flex"><span>Subtotal</span><span class="font-numeric">${formatINR(inv.subtotal || inv.taxableAmount || 0)}</span></div>
        ${inv.discountTotal ? `<div class="flex"><span>Discount</span><span class="font-numeric">-${formatINR(inv.discountTotal)}</span></div>` : ''}
        <div class="flex"><span>Taxable Value</span><span class="font-numeric">${formatINR(inv.taxableAmount || 0)}</span></div>
        ${inv.cgstTotal ? `<div class="flex"><span>CGST</span><span class="font-numeric">${formatINR(inv.cgstTotal)}</span></div>` : ''}
        ${inv.sgstTotal ? `<div class="flex"><span>SGST</span><span class="font-numeric">${formatINR(inv.sgstTotal)}</span></div>` : ''}
        ${inv.igstTotal ? `<div class="flex"><span>IGST</span><span class="font-numeric">${formatINR(inv.igstTotal)}</span></div>` : ''}
        ${inv.shippingCharge ? `<div class="flex"><span>Shipping</span><span class="font-numeric">${formatINR(inv.shippingCharge)}</span></div>` : ''}
        ${inv.additionalCharge ? `<div class="flex"><span>Other Charges</span><span class="font-numeric">${formatINR(inv.additionalCharge)}</span></div>` : ''}
        ${inv.roundOff ? `<div class="flex"><span>Round Off</span><span class="font-numeric">${inv.roundOff > 0 ? '+' : ''}${inv.roundOff.toFixed(2)}</span></div>` : ''}
        <div class="flex font-bold border-t" style="font-size:${is58mm ? '12.5px' : '14px'};margin-top:5px;padding-top:5px;">
          <span>GRAND TOTAL</span>
          <span class="font-numeric">${formatINR(inv.grandTotal)}</span>
        </div>
        <div class="muted" style="margin-top:2px;font-size:${is58mm ? '8.5px' : '9.5px'};">${escapeHtml(numberToIndianWords(inv.grandTotal))}</div>
        <hr/>
        <div class="flex"><span>Paid (${escapeHtml(inv.paymentMethod || 'Cash')})</span><span class="font-numeric font-bold">${formatINR(inv.paidAmount)}</span></div>
        <div class="flex"><span>Balance Due</span><span class="font-numeric font-bold">${formatINR(inv.balanceAmount)}</span></div>
      </div>
      <div style="text-align:center;margin-top:10px;padding-top:6px;border-top:1px dashed #000000;">
        <div>${qrSvg}</div>
        <div class="font-bold font-numeric" style="font-size:${is58mm ? '9.5px' : '10.5px'};margin-top:4px;">${escapeHtml(qrCaption)}</div>
        <div class="muted" style="font-size:${is58mm ? '8.5px' : '9px'};">${escapeHtml(qrSubCaption)}</div>
      </div>
      <div style="text-align:right;margin-top:12px;padding-top:6px;">
        <div class="muted" style="font-size:${is58mm ? '8.5px' : '9.5px'};">For ${escapeHtml(business.name)}</div>
        ${business.signatureDataUrl ? `<img src="${escapeHtml(business.signatureDataUrl)}" alt="Signature" style="height:36px;margin-left:auto;margin-top:4px;object-fit:contain;" />` : `<div style="height:30px;"></div>`}
        <div class="muted" style="font-size:${is58mm ? '8px' : '9px'};border-top:1px solid #000000;display:inline-block;padding-top:2px;margin-top:2px;">Authorized Signatory</div>
      </div>
      <div style="text-align:center;margin-top:8px;padding-top:4px;border-top:1px dashed #94a3b8;">
        <div class="font-bold" style="font-size:${is58mm ? '9.5px' : '10.5px'};">Thank you for your business!</div>
        <div class="muted" style="font-size:8.5px;">Computer Generated GST Bill</div>
      </div>
    `;
  }

  const accentBg = template === 'modern' ? '#0071E3' : '#1D1D1F';
  return `
    <div style="border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
      <div style="background:${accentBg};color:#fff;padding:16px 20px;display:flex;justify-content:space-between;align-items:center;gap:16px;">
        <div style="display:flex;align-items:center;gap:12px;">
          ${business.logoDataUrl ? `<img src="${escapeHtml(business.logoDataUrl)}" alt="Logo" style="width:48px;height:48px;object-fit:contain;background:#fff;border-radius:8px;padding:3px;" />` : ''}
          <div>
            <div style="font-size:18px;font-weight:700;">${escapeHtml(business.name)}</div>
            <div style="font-size:11px;opacity:0.9;">${escapeHtml([business.address, business.city, business.state].filter(Boolean).join(', '))}</div>
            <div style="font-size:11px;opacity:0.9;" class="font-numeric">${business.gstin ? `GSTIN: ${escapeHtml(business.gstin)} · ` : ''}${business.phone ? `Ph: ${escapeHtml(business.phone)}` : ''}</div>
          </div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:14px;font-weight:700;text-transform:uppercase;">${escapeHtml(DOC_TYPE_LABELS[inv.docType])}</div>
          <div style="font-size:13px;font-weight:600;margin-top:4px;" class="font-numeric"># ${escapeHtml(inv.invoiceNumber)}</div>
          <div style="font-size:11px;opacity:0.9;" class="font-numeric">Date: ${formatDate(inv.date)}${inv.dueDate ? ` · Due: ${formatDate(inv.dueDate)}` : ''}</div>
        </div>
      </div>

      <div style="padding:16px 20px;">
        <div class="flex" style="margin-bottom:14px;">
          <div style="flex:1;">
            <div class="muted" style="font-weight:600;">BILL TO / PARTY</div>
            <div class="font-bold" style="font-size:14px;margin-top:2px;">${escapeHtml(inv.partyName)}</div>
            ${inv.partyAddress ? `<div class="muted">${escapeHtml(inv.partyAddress)}</div>` : ''}
            ${inv.partyPhone ? `<div class="muted font-numeric">Phone: ${escapeHtml(inv.partyPhone)}</div>` : ''}
            ${inv.partyGstin ? `<div class="muted font-numeric">GSTIN: ${escapeHtml(inv.partyGstin)}</div>` : ''}
          </div>
          <div style="text-align:right;">
            <div class="muted">Place of Supply: <strong>${escapeHtml(inv.placeOfSupply || business.state)} (${escapeHtml(inv.placeOfSupplyCode || business.stateCode)})</strong></div>
            <div class="muted">Supply Type: <strong>${inv.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}</strong></div>
            ${inv.irnNumber ? `<div class="muted font-numeric">IRN: ${escapeHtml(inv.irnNumber)}</div>` : ''}
            ${inv.ewayBillNo ? `<div class="muted font-numeric">E-Way Bill: ${escapeHtml(inv.ewayBillNo)}</div>` : ''}
            ${inv.vehicleNo ? `<div class="muted">Vehicle: ${escapeHtml(inv.vehicleNo)} ${escapeHtml(inv.transporter || '')}</div>` : ''}
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Item &amp; Description</th>
              <th>HSN/SAC</th>
              <th class="text-right">Qty</th>
              <th class="text-right">Rate</th>
              <th class="text-right">Disc</th>
              <th class="text-right">Taxable</th>
              <th class="text-right">GST</th>
              <th class="text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${inv.items
              .map(
                (it, idx) => `
              <tr>
                <td class="font-numeric">${idx + 1}</td>
                <td><strong>${escapeHtml(it.name)}</strong></td>
                <td class="font-numeric">${escapeHtml(it.hsnCode || '—')}</td>
                <td class="text-right font-numeric">${it.qty} ${escapeHtml(it.unit)}</td>
                <td class="text-right font-numeric">${formatINR(it.rate)}</td>
                <td class="text-right font-numeric">${it.discountAmount > 0 ? formatINR(it.discountAmount) : '—'}</td>
                <td class="text-right font-numeric">${formatINR(it.taxableAmount)}</td>
                <td class="text-right font-numeric">${it.gstRate}% (${formatINR(it.taxAmount)})</td>
                <td class="text-right font-numeric font-bold">${formatINR(it.total)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>

        <div class="flex mt-4" style="gap:24px; align-items: flex-start;">
          <div style="flex:1; min-width: 0;">
            <div class="box">
              <div class="muted" style="font-weight:600;">Amount in Words</div>
              <div class="font-bold" style="margin-top:2px;">${escapeHtml(numberToIndianWords(inv.grandTotal))}</div>
              ${inv.notes ? `<div class="muted mt-2"><strong>Notes:</strong> ${escapeHtml(inv.notes)}</div>` : ''}
              ${inv.terms ? `<div class="muted mt-2"><strong>Terms &amp; Conditions:</strong><br/>${escapeHtml(inv.terms).replace(/\n/g, '<br/>')}</div>` : ''}
            </div>
            <div class="box mt-2" style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
              <div class="muted">
                <div class="font-bold" style="color:#0f172a;">${hasUpi ? 'UPI &amp; Bank Payment Details' : 'Digital GST Bill QR &amp; Payment Info'}</div>
                ${business.bankName ? `<div>Bank: ${escapeHtml(business.bankName)}</div>` : ''}
                ${business.bankAccountNo ? `<div>A/C: <span class="font-numeric">${escapeHtml(business.bankAccountNo)}</span> · IFSC: <span class="font-numeric">${escapeHtml(business.bankIfsc || '')}</span></div>` : ''}
                ${hasUpi ? `<div>UPI ID: <span class="font-numeric font-bold" style="color:#0f172a;">${escapeHtml(business.upiId)}</span></div>` : `<div style="margin-top:2px;">Scan QR for bill verification details. Add your UPI ID in Settings to enable instant UPI scan payments.</div>`}
              </div>
              <div style="text-align:center;flex-shrink:0;">
                ${qrSvg}
                <div style="font-size:9.5px;font-weight:600;color:#0f172a;margin-top:3px;">${hasUpi ? 'Scan UPI to Pay' : 'Bill QR Code'}</div>
              </div>
            </div>
          </div>

          <div style="width:280px; flex-shrink: 0;">
            <div class="box">
              <div class="flex mb-2"><span class="muted">Subtotal</span><span class="font-numeric">${formatINR(inv.subtotal || 0)}</span></div>
              ${inv.discountTotal ? `<div class="flex mb-2"><span class="muted">Discount</span><span class="font-numeric">-${formatINR(inv.discountTotal)}</span></div>` : ''}
              <div class="flex mb-2"><span class="muted">Taxable Value</span><span class="font-numeric">${formatINR(inv.taxableAmount || 0)}</span></div>
              ${inv.cgstTotal ? `<div class="flex mb-2"><span class="muted">CGST</span><span class="font-numeric">${formatINR(inv.cgstTotal)}</span></div>` : ''}
              ${inv.sgstTotal ? `<div class="flex mb-2"><span class="muted">SGST</span><span class="font-numeric">${formatINR(inv.sgstTotal)}</span></div>` : ''}
              ${inv.igstTotal ? `<div class="flex mb-2"><span class="muted">IGST</span><span class="font-numeric">${formatINR(inv.igstTotal)}</span></div>` : ''}
              ${inv.shippingCharge ? `<div class="flex mb-2"><span class="muted">Shipping</span><span class="font-numeric">${formatINR(inv.shippingCharge)}</span></div>` : ''}
              ${inv.additionalCharge ? `<div class="flex mb-2"><span class="muted">Additional Charges</span><span class="font-numeric">${formatINR(inv.additionalCharge)}</span></div>` : ''}
              ${inv.roundOff ? `<div class="flex mb-2"><span class="muted">Round Off</span><span class="font-numeric">${inv.roundOff > 0 ? '+' : ''}${inv.roundOff.toFixed(2)}</span></div>` : ''}
              <div class="flex border-t font-bold" style="font-size:15px;"><span>Grand Total</span><span class="font-numeric">${formatINR(inv.grandTotal)}</span></div>
              <div class="flex mt-2"><span class="muted">Paid (${escapeHtml(inv.paymentMethod || 'Cash')})</span><span class="font-numeric">${formatINR(inv.paidAmount)}</span></div>
              <div class="flex"><span class="muted">Balance Due</span><span class="font-numeric font-bold">${formatINR(inv.balanceAmount)}</span></div>
            </div>

            <div style="text-align:right;margin-top:18px;">
              <div class="muted">For ${escapeHtml(business.name)}</div>
              ${business.signatureDataUrl ? `<img src="${escapeHtml(business.signatureDataUrl)}" alt="Signature" style="height:46px;margin-left:auto;margin-top:6px;object-fit:contain;" />` : `<div style="height:40px;"></div>`}
              <div class="muted" style="border-top:1px solid #94a3b8;display:inline-block;padding-top:4px;">Authorized Signatory</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function openInvoicePreviewModal(
  inv: Invoice,
  initialTemplate?: BillPrintTemplate,
  autoPrint = false
): void {
  const business = getActiveBusiness();
  if (!business) return;

  let currentTemplate: BillPrintTemplate =
    initialTemplate || 'thermal80';
  let didAutoPrint = false;

  const drawModal = (body: HTMLElement) => {
    const canConvert = ['quotation', 'proforma', 'sales_order', 'delivery_challan', 'purchase_order'].includes(inv.docType) && inv.status !== 'converted' && inv.status !== 'cancelled';
    const isThermalView = currentTemplate === 'thermal' || currentTemplate === 'thermal80' || currentTemplate === 'thermal58';

    body.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 border-b border-black/[0.06] dark:border-white/[0.08]">
          <div class="apple-segmented overflow-x-auto max-w-full">
            ${(
              [
                ['thermal80', 'Thermal 80mm'],
                ['thermal58', 'Thermal 58mm'],
                ['modern', 'Modern A4'],
                ['classic', 'Classic GST'],
              ] as const
            )
              .map(
                ([t, label]) =>
                  `<button type="button" data-tpl="${t}" class="apple-segmented-btn !py-1.5 !px-3 !text-xs ${currentTemplate === t ? 'is-active' : ''}">${label}</button>`
              )
              .join('')}
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="btn-print-thermal-80" class="px-3.5 py-2 rounded-[10px] bg-[#1D1D1F] dark:bg-[#1D8F4E] hover:opacity-90 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-opacity">
              ${icon('printer', 'w-3.5 h-3.5')}
              <span>Print Thermal (80mm)</span>
            </button>
            <button type="button" id="btn-print-thermal-58" class="apple-btn-secondary px-3 py-2 text-xs cursor-pointer whitespace-nowrap">Thermal 58mm</button>
            <button type="button" id="btn-print-regular" class="apple-btn-primary px-3.5 py-2 text-xs cursor-pointer whitespace-nowrap">Print A4 / PDF</button>
            <button type="button" id="btn-share-inv" class="apple-btn-secondary px-3 py-2 text-xs cursor-pointer whitespace-nowrap">Share</button>
            <button type="button" id="btn-dup-inv" class="apple-btn-secondary px-3 py-2 text-xs cursor-pointer whitespace-nowrap">Duplicate</button>
            ${canConvert ? `<button type="button" id="btn-convert-inv" class="px-3 py-2 rounded-[10px] bg-[#1D8F4E] hover:bg-[#167A40] text-white text-xs font-semibold cursor-pointer whitespace-nowrap">Convert to ${inv.docType === 'purchase_order' ? 'Purchase Bill' : 'Sale Invoice'}</button>` : ''}
            ${inv.status !== 'cancelled' ? `<button type="button" id="btn-cancel-inv" class="px-3 py-2 rounded-[10px] border border-[#D93025]/35 text-[#D93025] dark:text-[#FF453A] text-xs font-semibold hover:bg-[#D93025]/8 cursor-pointer whitespace-nowrap">Cancel &amp; Reverse</button>` : ''}
          </div>
        </div>

        <div class="bg-white text-slate-900 rounded-2xl p-4 overflow-x-auto border border-black/10 ${isThermalView ? (currentTemplate === 'thermal58' ? 'max-w-[260px] mx-auto text-xs shadow-sm' : 'max-w-[340px] mx-auto text-xs shadow-sm') : ''}">
          ${buildInvoicePrintHtml(business, inv, currentTemplate)}
        </div>

        ${
          inv.status !== 'cancelled'
            ? `
          <form id="inv-compliance-form" class="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">E-Invoice IRN</label>
              <input name="irnNumber" value="${escapeHtml(inv.irnNumber || '')}" placeholder="IRN Hash / Ref" class="apple-input w-full px-2.5 py-1.5 text-xs tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">E-Way Bill No</label>
              <input name="ewayBillNo" value="${escapeHtml(inv.ewayBillNo || '')}" placeholder="12-digit EWB No" class="apple-input w-full px-2.5 py-1.5 text-xs tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Vehicle / Transporter</label>
              <input name="vehicleNo" value="${escapeHtml(inv.vehicleNo || '')}" placeholder="MH04AB1234" class="apple-input w-full px-2.5 py-1.5 text-xs" />
            </div>
            <button type="submit" class="apple-btn-secondary px-3 py-2 text-xs font-semibold cursor-pointer">Save IRN / E-Way</button>
          </form>`
            : ''
        }
      </div>
    `;

    body.querySelectorAll<HTMLButtonElement>('[data-tpl]').forEach((btn) => {
      btn.onclick = () => {
        currentTemplate = btn.dataset.tpl as BillPrintTemplate;
        drawModal(body);
      };
    });

    (body.querySelector('#btn-print-regular') as HTMLButtonElement).onclick = () => {
      const a4Tpl: BillPrintTemplate = currentTemplate === 'classic' ? 'classic' : 'modern';
      printHtmlDocument(`${inv.invoiceNumber} - ${business.name}`, buildInvoicePrintHtml(business, inv, a4Tpl), false);
    };
    (body.querySelector('#btn-print-thermal-80') as HTMLButtonElement).onclick = () => {
      printHtmlDocument(`${inv.invoiceNumber} Thermal 80mm`, buildInvoicePrintHtml(business, inv, 'thermal80'), '80mm');
    };
    (body.querySelector('#btn-print-thermal-58') as HTMLButtonElement).onclick = () => {
      printHtmlDocument(`${inv.invoiceNumber} Thermal 58mm`, buildInvoicePrintHtml(business, inv, 'thermal58'), '58mm');
    };
    (body.querySelector('#btn-share-inv') as HTMLButtonElement).onclick = async () => {
      const shareText = `${DOC_TYPE_LABELS[inv.docType]} ${inv.invoiceNumber}\nFrom: ${business.name}\nTo: ${inv.partyName}\nDate: ${formatDate(inv.date)}\nGrand Total: ${formatINR(inv.grandTotal)}\nBalance Due: ${formatINR(inv.balanceAmount)}${business.upiId ? `\nPay via UPI: ${business.upiId}` : ''}`;
      if (navigator.share) {
        try {
          await navigator.share({ title: `${inv.invoiceNumber}`, text: shareText });
          return;
        } catch {
          // fall through to clipboard
        }
      }
      await navigator.clipboard?.writeText(shareText).catch(() => {});
      showToast('Invoice summary copied to clipboard for WhatsApp / Email sharing!');
    };
    (body.querySelector('#btn-dup-inv') as HTMLButtonElement).onclick = () => {
      closeModal();
      openInvoiceBuilderModal(inv.docType, inv);
    };

    const convBtn = body.querySelector('#btn-convert-inv') as HTMLButtonElement | null;
    if (convBtn) {
      convBtn.onclick = async () => {
        if (!state.user) return;
        convBtn.disabled = true;
        convBtn.textContent = 'Converting...';
        try {
          const target: DocType = inv.docType === 'purchase_order' ? 'purchase' : 'sale_gst';
          const newId = await convertDocumentToInvoice(state.user.uid, business, state.data, inv, target);
          showToast(`Converted ${inv.invoiceNumber} into a live ${DOC_TYPE_LABELS[target]}!`);
          const created = state.data.invoices.find((x) => x.id === newId);
          if (created) {
            openInvoicePreviewModal(created);
          } else {
            closeModal();
          }
        } catch (err) {
          convBtn.disabled = false;
          showToast(err instanceof Error ? err.message : 'Conversion failed', 'error');
        }
      };
    }

    const cancelBtn = body.querySelector('#btn-cancel-inv') as HTMLButtonElement | null;
    if (cancelBtn) {
      cancelBtn.onclick = () => {
        openConfirmModal(
          `Cancel & Reverse ${inv.invoiceNumber}?`,
          'Financial records are never silently deleted. Cancelling will mark this invoice cancelled and automatically reverse stock quantities, party balances, account cash/bank, and double-entry ledger entries.',
          'Confirm Cancellation & Reversal',
          async () => {
            if (!state.user) return;
            await cancelInvoiceWithReversal(state.user.uid, business.id, state.data, inv);
            showToast(`${inv.invoiceNumber} cancelled and reversed in books.`);
          },
          true
        );
      };
    }

    const compForm = body.querySelector('#inv-compliance-form') as HTMLFormElement | null;
    if (compForm) {
      compForm.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(compForm);
        await updateInvoiceMeta(business.id, inv.id, {
          irnNumber: String(fd.get('irnNumber') || ''),
          ewayBillNo: String(fd.get('ewayBillNo') || ''),
          vehicleNo: String(fd.get('vehicleNo') || ''),
        });
        showToast('E-Invoice IRN / E-Way Bill details updated.');
      };
    }
    if (autoPrint && !didAutoPrint) {
      didAutoPrint = true;
      const thermalArg: false | '80mm' | '58mm' =
        currentTemplate === 'thermal58'
          ? '58mm'
          : currentTemplate === 'thermal80' || currentTemplate === 'thermal'
          ? '80mm'
          : false;
      printHtmlDocument(
        `${inv.invoiceNumber} - ${business.name}`,
        buildInvoicePrintHtml(business, inv, currentTemplate),
        thermalArg
      );
    }
  };

  openModal(`${DOC_TYPE_LABELS[inv.docType]} · ${inv.invoiceNumber}`, '', drawModal, 'max-w-4xl');
}

export function openInvoiceBuilderModal(defaultDocType: DocType = 'sale_gst', duplicateFrom?: Invoice): void {
  const business = getActiveBusiness();
  if (!business || !state.user) return;

  let docType: DocType = duplicateFrom ? duplicateFrom.docType : defaultDocType;
  let taxMode: TaxMode = duplicateFrom?.taxMode || (docType === 'sale_nongst' ? 'none' : 'exclusive');
  let placeOfSupplyCode = duplicateFrom?.placeOfSupplyCode || business.stateCode;
  let shippingCharge = duplicateFrom?.shippingCharge || 0;
  let additionalCharge = duplicateFrom?.additionalCharge || 0;
  let paidAmountManual = false;
  let paidAmount = 0;
  let showLivePreview = window.innerWidth >= 1280;
  let printFormatOnSave: BillPrintTemplate =
    business.invoiceTemplate === 'classic'
      ? 'classic'
      : business.invoiceTemplate === 'modern'
      ? 'modern'
      : 'thermal80';
  let triggerPrintOnComplete = false;

  interface DraftRow {
    productId: string;
    name: string;
    hsnCode: string;
    unit: string;
    qty: number;
    rate: number;
    purchasePrice: number;
    discountPercent: number;
    gstRate: number;
  }

  let rows: DraftRow[] = duplicateFrom
    ? duplicateFrom.items.map((it) => ({
        productId: it.productId || '',
        name: it.name,
        hsnCode: it.hsnCode || '',
        unit: it.unit,
        qty: it.qty,
        rate: it.rate,
        purchasePrice: it.purchasePrice || 0,
        discountPercent: it.discountPercent || 0,
        gstRate: it.gstRate || 0,
      }))
    : [
        {
          productId: '',
          name: '',
          hsnCode: '',
          unit: 'PCS',
          qty: 1,
          rate: 0,
          purchasePrice: 0,
          discountPercent: 0,
          gstRate: docType === 'sale_nongst' ? 0 : 18,
        },
      ];

  let selectedPartyId = duplicateFrom?.partyId || '';
  let partyName = duplicateFrom?.partyName || '';
  let partyPhone = duplicateFrom?.partyPhone || '';
  let partyGstin = duplicateFrom?.partyGstin || '';
  let partyAddress = duplicateFrom?.partyAddress || '';
  let invoiceDate = todayISO();
  let dueDate = '';
  let paymentMethod = 'Cash';
  let accountId = state.data.accounts.find((a) => a.accountType === 'cash')?.id || state.data.accounts[0]?.id || '';
  let notes = duplicateFrom?.notes || '';
  let terms = duplicateFrom?.terms || business.termsAndConditions || '';
  let consignorDetails = duplicateFrom?.consignorDetails || `${business.name}, ${business.address || ''} ${business.city || ''}`.trim();
  let consigneeDetails = duplicateFrom?.consigneeDetails || '';
  let deliveryInstructions = duplicateFrom?.deliveryInstructions || '';
  let vehicleNo = duplicateFrom?.vehicleNo || '';
  let transporter = duplicateFrom?.transporter || '';
  let ewayBillNo = duplicateFrom?.ewayBillNo || '';

  let seqInfo = nextDocNumber(business, docType, state.data.invoices);
  let invoiceNumber = seqInfo.number;

  openModal(
    `Create ${DOC_TYPE_LABELS[docType]}`,
    '',
    (body) => {
      const renderBuilder = () => {
        const isInterState = placeOfSupplyCode !== business.stateCode;
        const calc = calculateInvoiceTotals(rows, taxMode, isInterState, shippingCharge, additionalCharge);
        if (!paidAmountManual) {
          paidAmount = ['quotation', 'proforma', 'sales_order', 'purchase_order', 'delivery_challan'].includes(docType) ? 0 : calc.grandTotal;
        }
        const balance = round2(Math.max(0, calc.grandTotal - paidAmount));
        const isPurchase = docType === 'purchase' || docType === 'purchase_order' || docType === 'debit_note';
        const showDeliveryFields = docType === 'delivery_challan' || docType === 'sales_order';
        const selectedPartyObj = selectedPartyId ? state.data.parties.find((p) => p.id === selectedPartyId) : null;
        const posObj = INDIAN_STATES.find((s) => s.code === placeOfSupplyCode);

        const previewInvoice: Invoice = {
          id: 'preview',
          ownerId: state.user!.uid,
          businessId: business.id,
          docType,
          invoiceNumber: invoiceNumber || 'DRAFT',
          date: invoiceDate,
          dueDate,
          partyId: selectedPartyId,
          partyName: partyName || (isPurchase ? 'Supplier Name' : 'Walk-in Customer'),
          partyPhone,
          partyGstin,
          partyAddress,
          placeOfSupply: posObj?.name || business.state,
          placeOfSupplyCode,
          isInterState,
          taxMode,
          items: calc.items,
          subtotal: calc.subtotal,
          discountTotal: calc.discountTotal,
          taxableAmount: calc.taxableAmount,
          cgstTotal: calc.cgstTotal,
          sgstTotal: calc.sgstTotal,
          igstTotal: calc.igstTotal,
          taxTotal: calc.taxTotal,
          shippingCharge: calc.shippingCharge,
          additionalCharge: calc.additionalCharge,
          roundOff: calc.roundOff,
          grandTotal: calc.grandTotal,
          paidAmount: Math.min(calc.grandTotal, round2(paidAmount)),
          balanceAmount: balance,
          paymentMethod,
          accountId,
          status: 'active',
          notes,
          terms,
        };

        body.innerHTML = `
          <form id="invoice-builder-form" class="space-y-4">
            <!-- Top Bar: Doc Type + Live Preview Toggle -->
            <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
              <div class="flex flex-wrap items-center gap-2 text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
                <span class="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">${escapeHtml(DOC_TYPE_LABELS[docType])}</span>
                <span>·</span>
                <span class="tabular-nums">${isInterState ? 'Inter-State IGST' : 'Intra-State CGST + SGST'}</span>
              </div>
              <button type="button" id="ib-toggle-preview" class="hidden xl:inline-flex items-center gap-1.5 apple-btn-secondary px-3 py-1.5 text-xs cursor-pointer">
                ${icon('eye', 'w-3.5 h-3.5')}
                <span>${showLivePreview ? 'Hide Live Preview' : 'Show Live Preview'}</span>
              </button>
            </div>

            <div class="grid grid-cols-1 ${showLivePreview ? 'xl:grid-cols-12' : ''} gap-5 items-start">
              <!-- Left Main Billing Workspace -->
              <div class="${showLivePreview ? 'xl:col-span-8' : ''} space-y-4">
                <!-- Document Metadata -->
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Document Type</label>
                    <select id="ib-doctype" class="apple-input w-full px-3 py-2 text-xs sm:text-[13px]">
                      ${(Object.keys(DOC_TYPE_LABELS) as DocType[])
                        .map((k) => `<option value="${k}" ${k === docType ? 'selected' : ''}>${escapeHtml(DOC_TYPE_LABELS[k])}</option>`)
                        .join('')}
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Invoice / Doc No *</label>
                    <input id="ib-number" required value="${escapeHtml(invoiceNumber)}" class="apple-input w-full px-3 py-2 text-xs sm:text-[13px] tabular-nums" />
                  </div>
                  <div>
                    <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Date *</label>
                    <input id="ib-date" type="date" required value="${escapeHtml(invoiceDate)}" class="apple-input w-full px-3 py-2 text-xs sm:text-[13px] tabular-nums" />
                  </div>
                  <div>
                    <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Tax Mode</label>
                    <select id="ib-taxmode" class="apple-input w-full px-3 py-2 text-xs sm:text-[13px]">
                      <option value="exclusive" ${taxMode === 'exclusive' ? 'selected' : ''}>GST Exclusive (+Tax)</option>
                      <option value="inclusive" ${taxMode === 'inclusive' ? 'selected' : ''}>GST Inclusive (MRP)</option>
                      <option value="none" ${taxMode === 'none' ? 'selected' : ''}>Non-GST (0%)</option>
                    </select>
                  </div>
                </div>

                <!-- Smart Customer / Supplier Autocomplete Card -->
                <div class="p-4 rounded-2xl bg-[#F9F9FB] dark:bg-[#1C1D21] border border-black/[0.06] dark:border-white/[0.08] space-y-3">
                  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                    <div class="lg:col-span-5 relative">
                      <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
                        ${isPurchase ? 'Supplier' : 'Customer'} Smart Search *
                      </label>
                      <div class="relative">
                        <span class="absolute left-3 top-1/2 -translate-y-1/2 text-[#0071E3] dark:text-[#0A84FF] pointer-events-none">${icon('search', 'w-3.5 h-3.5')}</span>
                        <input
                          id="ib-party-name"
                          required
                          autocomplete="off"
                          value="${escapeHtml(partyName)}"
                          placeholder="Type 1-2 chars: name, phone, or GSTIN..."
                          class="apple-input w-full pl-8 pr-3 py-2 text-xs sm:text-[13px]"
                        />
                      </div>
                      <div id="ib-party-ac" class="hidden absolute left-0 right-0 mt-1.5 z-40"></div>
                      ${
                        selectedPartyObj
                          ? `<div class="mt-1.5 text-[11px] text-[#6E6E73] dark:text-[#A1A1A6] flex items-center gap-2">
                              <span class="text-[#1D8F4E] dark:text-[#32D74B] font-semibold">Linked</span>
                              ${selectedPartyObj.phone ? `<span>· ${escapeHtml(selectedPartyObj.phone)}</span>` : ''}
                              <span class="tabular-nums">· Bal ${formatINR(Math.abs(selectedPartyObj.currentBalance))} ${selectedPartyObj.currentBalance >= 0 ? 'Dr' : 'Cr'}</span>
                            </div>`
                          : ''
                      }
                    </div>
                    <div class="lg:col-span-3">
                      <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Phone</label>
                      <input id="ib-party-phone" value="${escapeHtml(partyPhone)}" placeholder="Optional mobile" class="apple-input w-full px-3 py-2 text-xs sm:text-[13px] tabular-nums" />
                    </div>
                    <div class="lg:col-span-2">
                      <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">GSTIN</label>
                      <input id="ib-party-gstin" value="${escapeHtml(partyGstin)}" placeholder="15-char GSTIN" class="apple-input w-full px-2.5 py-2 text-xs uppercase tabular-nums" />
                    </div>
                    <div class="lg:col-span-2">
                      <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Supply State</label>
                      <select id="ib-pos" class="apple-input w-full px-2 py-2 text-xs">
                        ${INDIAN_STATES.map((s) => `<option value="${s.code}" ${s.code === placeOfSupplyCode ? 'selected' : ''}>${s.code} - ${escapeHtml(s.name)}</option>`).join('')}
                      </select>
                    </div>
                  </div>
                </div>

                <!-- Barcode / SKU Quick-Scan Input -->
                <div class="flex flex-wrap items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#0071E3]/[0.05] dark:bg-[#0A84FF]/[0.1] border border-[#0071E3]/15 dark:border-[#0A84FF]/20">
                  <span class="text-[#0071E3] dark:text-[#0A84FF]">${icon('barcode', 'w-4 h-4')}</span>
                  <input
                    id="ib-barcode-scan"
                    type="text"
                    autocomplete="off"
                    placeholder="Quick-scan barcode or SKU + press Enter to add item instantly..."
                    class="flex-1 bg-transparent text-xs text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#6E6E73] outline-none border-none focus:ring-0 focus:shadow-none min-w-[200px]"
                  />
                  <span class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6] hidden sm:inline">Instant add / increment</span>
                </div>

                <!-- Line Items Table with Smart Product Autocomplete -->
                <div class="rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#16171A]">
                  <div class="overflow-x-visible">
                    <table class="w-full text-xs">
                      <thead>
                        <tr class="bg-[#F9F9FB] dark:bg-[#1C1D21] text-[#6E6E73] dark:text-[#A1A1A6] border-b border-black/[0.06] dark:border-white/[0.08]">
                          <th class="text-left px-3 py-2.5 min-w-[220px]">Item / Smart Product Search</th>
                          <th class="text-left px-2 py-2.5 w-20">HSN</th>
                          <th class="text-right px-2 py-2.5 w-16">Qty</th>
                          <th class="text-left px-2 py-2.5 w-20">Unit</th>
                          <th class="text-right px-2 py-2.5 w-24">Rate (₹)</th>
                          <th class="text-right px-2 py-2.5 w-16">Disc%</th>
                          <th class="text-right px-2 py-2.5 w-20">GST%</th>
                          <th class="text-right px-3 py-2.5 w-24">Total</th>
                          <th class="px-1.5 py-2.5 w-8"></th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                        ${rows
                          .map((r, idx) => {
                            const lineCalc = calc.items[idx];
                            const linkedProd = r.productId ? state.data.products.find((p) => p.id === r.productId) : null;
                            const overStock = !isPurchase && linkedProd && linkedProd.itemType !== 'service' && r.qty > linkedProd.currentStock;
                            return `
                            <tr>
                              <td class="px-2.5 py-2 relative">
                                <input
                                  data-row-prod-input="${idx}"
                                  data-row-field="name"
                                  data-idx="${idx}"
                                  required
                                  autocomplete="off"
                                  value="${escapeHtml(r.name)}"
                                  placeholder="Search product, SKU, barcode or type item..."
                                  class="apple-input w-full px-2.5 py-1.5 text-xs"
                                />
                                <div data-row-prod-ac="${idx}" class="hidden absolute left-2.5 right-2.5 mt-1 z-40"></div>
                                ${
                                  linkedProd && linkedProd.itemType !== 'service'
                                    ? `<div class="mt-1 text-[10.5px] tabular-nums ${overStock ? 'text-[#D93025] dark:text-[#FF453A] font-semibold' : 'text-[#6E6E73] dark:text-[#A1A1A6]'}">
                                        Available: ${linkedProd.currentStock} ${escapeHtml(linkedProd.unit)}${overStock ? ' · Exceeds stock!' : ''}
                                      </div>`
                                    : ''
                                }
                              </td>
                              <td class="px-1.5 py-2 align-top">
                                <input data-row-field="hsnCode" data-idx="${idx}" value="${escapeHtml(r.hsnCode)}" placeholder="HSN" class="apple-input w-full px-2 py-1.5 text-xs tabular-nums" />
                              </td>
                              <td class="px-1.5 py-2 align-top">
                                <input data-row-field="qty" data-idx="${idx}" type="number" step="0.01" min="0.01" value="${r.qty}" class="apple-input w-full px-2 py-1.5 text-xs text-right tabular-nums" />
                              </td>
                              <td class="px-1.5 py-2 align-top">
                                <select data-row-field="unit" data-idx="${idx}" class="apple-input w-full px-1.5 py-1.5 text-xs">
                                  ${PRODUCT_UNITS.map((u) => `<option value="${u}" ${u === r.unit ? 'selected' : ''}>${u}</option>`).join('')}
                                </select>
                              </td>
                              <td class="px-1.5 py-2 align-top">
                                <input data-row-field="rate" data-idx="${idx}" type="number" step="0.01" min="0" value="${r.rate}" class="apple-input w-full px-2 py-1.5 text-xs text-right tabular-nums" />
                              </td>
                              <td class="px-1.5 py-2 align-top">
                                <input data-row-field="discountPercent" data-idx="${idx}" type="number" step="0.1" min="0" max="100" value="${r.discountPercent}" class="apple-input w-full px-2 py-1.5 text-xs text-right tabular-nums" />
                              </td>
                              <td class="px-1.5 py-2 align-top">
                                <select data-row-field="gstRate" data-idx="${idx}" ${taxMode === 'none' ? 'disabled' : ''} class="apple-input w-full px-1.5 py-1.5 text-xs tabular-nums">
                                  ${GST_RATES.map((g) => `<option value="${g}" ${g === r.gstRate ? 'selected' : ''}>${g}%</option>`).join('')}
                                </select>
                              </td>
                              <td class="px-3 py-2 align-top text-right tabular-nums font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap pt-3">
                                ${formatINR(lineCalc?.total || 0)}
                              </td>
                              <td class="px-1 py-2 align-top text-center pt-2.5">
                                ${rows.length > 1 ? `<button type="button" data-del-row="${idx}" class="text-[#D93025] hover:opacity-80 font-bold px-1.5 py-0.5 cursor-pointer" aria-label="Remove item">×</button>` : ''}
                              </td>
                            </tr>`;
                          })
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                  <div class="px-3.5 py-2.5 bg-[#F9F9FB] dark:bg-[#1C1D21] border-t border-black/[0.06] dark:border-white/[0.08] rounded-b-2xl flex items-center justify-between">
                    <button type="button" id="ib-add-row" class="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline inline-flex items-center gap-1 cursor-pointer">
                      ${icon('plus', 'w-3.5 h-3.5')}
                      <span>Add Product / Line Item</span>
                    </button>
                    <span class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6] tabular-nums">${rows.length} line item(s)</span>
                  </div>
                </div>

                ${
                  showDeliveryFields
                    ? `
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-[#F9F9FB] dark:bg-[#1C1D21] border border-black/[0.06] dark:border-white/[0.08]">
                    <div>
                      <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Consignor Details</label>
                      <input id="ib-consignor" value="${escapeHtml(consignorDetails)}" class="apple-input w-full px-2.5 py-1.5 text-xs" />
                    </div>
                    <div>
                      <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Consignee / Ship To</label>
                      <input id="ib-consignee" value="${escapeHtml(consigneeDetails || partyAddress)}" class="apple-input w-full px-2.5 py-1.5 text-xs" />
                    </div>
                    <div>
                      <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Vehicle / Transporter</label>
                      <input id="ib-vehicle" value="${escapeHtml(vehicleNo)}" placeholder="Vehicle No" class="apple-input w-full px-2.5 py-1.5 text-xs" />
                    </div>
                  </div>`
                    : ''
                }

                <!-- Totals & Payment Section -->
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div class="space-y-3">
                    <div class="grid grid-cols-2 gap-3">
                      <div>
                        <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Payment Method</label>
                        <select id="ib-pay-method" class="apple-input w-full px-3 py-2 text-xs">
                          ${PAYMENT_METHODS.map((m) => `<option value="${m}" ${m === paymentMethod ? 'selected' : ''}>${m}</option>`).join('')}
                        </select>
                      </div>
                      <div>
                        <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Account</label>
                        <select id="ib-account" class="apple-input w-full px-3 py-2 text-xs">
                          ${state.data.accounts.map((a) => `<option value="${a.id}" ${a.id === accountId ? 'selected' : ''}>${escapeHtml(a.name)} (${formatINR(a.currentBalance, false)})</option>`).join('')}
                        </select>
                      </div>
                      <div>
                        <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Due Date</label>
                        <input id="ib-due-date" type="date" value="${escapeHtml(dueDate)}" class="apple-input w-full px-3 py-2 text-xs tabular-nums" />
                      </div>
                      <div>
                        <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">E-Way Bill No</label>
                        <input id="ib-ewb" value="${escapeHtml(ewayBillNo)}" placeholder="If > ₹50,000" class="apple-input w-full px-3 py-2 text-xs tabular-nums" />
                      </div>
                    </div>
                    <div>
                      <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Invoice Notes</label>
                      <input id="ib-notes" value="${escapeHtml(notes)}" placeholder="Optional remarks or PO reference" class="apple-input w-full px-3 py-2 text-xs" />
                    </div>
                  </div>

                  <div class="p-4 rounded-2xl bg-[#F9F9FB] dark:bg-[#1C1D21] border border-black/[0.06] dark:border-white/[0.08] space-y-2 text-xs">
                    <div class="flex justify-between"><span class="text-[#6E6E73] dark:text-[#A1A1A6]">Subtotal</span><span class="tabular-nums font-medium">${formatINR(calc.subtotal)}</span></div>
                    ${calc.discountTotal > 0 ? `<div class="flex justify-between text-[#1D8F4E] dark:text-[#32D74B]"><span>Item Discounts</span><span class="tabular-nums">-${formatINR(calc.discountTotal)}</span></div>` : ''}
                    <div class="flex justify-between"><span class="text-[#6E6E73] dark:text-[#A1A1A6]">Taxable Value</span><span class="tabular-nums font-medium">${formatINR(calc.taxableAmount)}</span></div>
                    ${calc.cgstTotal > 0 ? `<div class="flex justify-between"><span class="text-[#6E6E73] dark:text-[#A1A1A6]">CGST</span><span class="tabular-nums">${formatINR(calc.cgstTotal)}</span></div>` : ''}
                    ${calc.sgstTotal > 0 ? `<div class="flex justify-between"><span class="text-[#6E6E73] dark:text-[#A1A1A6]">SGST</span><span class="tabular-nums">${formatINR(calc.sgstTotal)}</span></div>` : ''}
                    ${calc.igstTotal > 0 ? `<div class="flex justify-between"><span class="text-[#6E6E73] dark:text-[#A1A1A6]">IGST</span><span class="tabular-nums">${formatINR(calc.igstTotal)}</span></div>` : ''}
                    <div class="grid grid-cols-2 gap-2 pt-1">
                      <label class="flex items-center justify-between gap-2">
                        <span class="text-[#6E6E73] dark:text-[#A1A1A6]">Shipping</span>
                        <input id="ib-shipping" type="number" step="0.01" min="0" value="${shippingCharge}" class="apple-input w-24 px-2 py-1 text-right tabular-nums" />
                      </label>
                      <label class="flex items-center justify-between gap-2">
                        <span class="text-[#6E6E73] dark:text-[#A1A1A6]">Other Chg</span>
                        <input id="ib-addl" type="number" step="0.01" min="0" value="${additionalCharge}" class="apple-input w-24 px-2 py-1 text-right tabular-nums" />
                      </label>
                    </div>
                    <div class="flex justify-between pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08] text-base font-display font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      <span>Grand Total</span>
                      <span class="tabular-nums text-[#0071E3] dark:text-[#0A84FF]">${formatINR(calc.grandTotal)}</span>
                    </div>
                    <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">${escapeHtml(numberToIndianWords(calc.grandTotal))}</div>
                    <div class="grid grid-cols-2 gap-3 pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08]">
                      <div>
                        <div class="flex items-center justify-between mb-1">
                          <label class="text-[11px] font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Paid Amount (₹)</label>
                          <div class="space-x-1.5 text-[10.5px]">
                            <button type="button" id="ib-pay-full" class="text-[#0071E3] dark:text-[#0A84FF] font-semibold cursor-pointer hover:underline">Full</button>
                            <button type="button" id="ib-pay-zero" class="text-[#6E6E73] cursor-pointer hover:underline">Credit</button>
                          </div>
                        </div>
                        <input id="ib-paid" type="number" step="0.01" min="0" max="${calc.grandTotal}" value="${paidAmount}" class="apple-input w-full px-2.5 py-1.5 text-right tabular-nums text-sm font-semibold" />
                      </div>
                      <div>
                        <label class="block text-[11px] font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Balance Due</label>
                        <div class="px-2.5 py-1.5 text-right tabular-nums text-sm font-bold rounded-[10px] bg-white dark:bg-[#16171A] border border-black/[0.08] dark:border-white/[0.1] ${balance > 0 ? 'text-[#C97A00] dark:text-[#FFD60A]' : 'text-[#1D8F4E] dark:text-[#32D74B]'}">${formatINR(balance)}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Right Live Thermal Bill Preview Panel (Desktop) -->
              ${
                showLivePreview
                  ? `
                <div class="hidden xl:block xl:col-span-4 sticky top-0">
                  <div class="p-3.5 rounded-2xl bg-[#F5F5F7] dark:bg-[#0B0C0E] border border-black/[0.08] dark:border-white/[0.08]">
                    <div class="flex items-center justify-between mb-2.5 px-1">
                      <span class="text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73] dark:text-[#A1A1A6]">Live Bill Preview</span>
                      <span class="text-[11px] text-[#0071E3] dark:text-[#0A84FF] font-medium">80mm + QR</span>
                    </div>
                    <div class="bg-white text-black rounded-xl p-3.5 border border-black/10 text-[11px] max-h-[560px] overflow-y-auto shadow-xs">
                      ${buildInvoicePrintHtml(business, previewInvoice, 'thermal80')}
                    </div>
                  </div>
                </div>`
                  : ''
              }
            </div>

            <div class="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
              <div class="flex items-center gap-2">
                <label for="ib-print-format" class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] whitespace-nowrap">Print Format:</label>
                <select id="ib-print-format" class="apple-input px-2.5 py-1.5 text-xs">
                  <option value="thermal80" ${printFormatOnSave === 'thermal80' ? 'selected' : ''}>Thermal 80mm + QR</option>
                  <option value="thermal58" ${printFormatOnSave === 'thermal58' ? 'selected' : ''}>Thermal 58mm + QR</option>
                  <option value="modern" ${printFormatOnSave === 'modern' ? 'selected' : ''}>Modern A4 / PDF</option>
                  <option value="classic" ${printFormatOnSave === 'classic' ? 'selected' : ''}>Classic GST A4</option>
                </select>
              </div>
              <div class="flex flex-wrap items-center justify-end gap-2.5">
                <button type="button" data-close-modal class="apple-btn-secondary px-4 py-2 text-xs cursor-pointer">Cancel</button>
                <button type="submit" id="ib-save-btn" class="apple-btn-secondary px-4 py-2 text-xs font-semibold cursor-pointer">Save Bill</button>
                <button type="button" id="ib-save-print-btn" class="apple-btn-primary px-5 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
                  ${icon('printer', 'w-4 h-4')}
                  <span>Save &amp; Print Bill (${formatINR(calc.grandTotal)})</span>
                </button>
              </div>
            </div>
          </form>
        `;

        // Toggle Live Preview
        body.querySelector('#ib-toggle-preview')?.addEventListener('click', () => {
          showLivePreview = !showLivePreview;
          renderBuilder();
        });

        // Attach Smart Customer / Supplier Autocomplete
        const partyInput = body.querySelector('#ib-party-name') as HTMLInputElement;
        const partyAcEl = body.querySelector('#ib-party-ac') as HTMLElement;
        attachPartyAutocomplete({
          inputEl: partyInput,
          dropdownEl: partyAcEl,
          partyType: isPurchase ? 'supplier' : 'customer',
          onSelect: (p) => {
            selectedPartyId = p.id;
            partyName = p.name;
            partyPhone = p.phone || '';
            partyGstin = p.gstin || '';
            partyAddress = p.address || '';
            if (p.stateCode) placeOfSupplyCode = p.stateCode;
            renderBuilder();
          },
          onClearSelection: () => {
            selectedPartyId = '';
            partyName = partyInput.value;
          },
        });

        // Quick Barcode / SKU Scanner Input
        const barcodeInput = body.querySelector('#ib-barcode-scan') as HTMLInputElement;
        barcodeInput.addEventListener('keydown', (ev) => {
          if (ev.key !== 'Enter') return;
          ev.preventDefault();
          const code = barcodeInput.value.trim().toLowerCase();
          if (!code) return;
          const match = state.data.products.find(
            (p) =>
              (p.barcode || '').toLowerCase() === code ||
              (p.sku || '').toLowerCase() === code ||
              p.name.toLowerCase() === code
          );
          if (!match) {
            showToast(`No product matched barcode/SKU "${barcodeInput.value.trim()}"`, 'info');
            return;
          }
          const existingIdx = rows.findIndex((r) => r.productId === match.id);
          if (existingIdx >= 0) {
            rows[existingIdx].qty = round2(rows[existingIdx].qty + 1);
          } else {
            const chosenRate = isPurchase
              ? match.purchasePrice
              : docType === 'sale_wholesale'
              ? match.wholesalePrice || match.sellingPrice
              : docType === 'sale_retail'
              ? match.retailPrice || match.sellingPrice
              : match.sellingPrice;
            const newRow: DraftRow = {
              productId: match.id,
              name: match.name,
              hsnCode: match.hsnCode || '',
              unit: match.unit,
              qty: 1,
              rate: chosenRate,
              purchasePrice: match.purchasePrice,
              discountPercent: 0,
              gstRate: taxMode === 'none' ? 0 : match.gstRate,
            };
            if (rows.length === 1 && !rows[0].name.trim()) {
              rows[0] = newRow;
            } else {
              rows.push(newRow);
            }
          }
          showToast(`Added "${match.name}" to bill.`);
          renderBuilder();
          requestAnimationFrame(() => {
            (body.querySelector('#ib-barcode-scan') as HTMLInputElement | null)?.focus();
          });
        });

        // Attach Smart Product Autocomplete to every line item row
        const priceField = isPurchase ? 'purchase' : docType === 'sale_wholesale' ? 'wholesale' : 'selling';
        rows.forEach((_, idx) => {
          const inp = body.querySelector(`[data-row-prod-input="${idx}"]`) as HTMLInputElement | null;
          const ac = body.querySelector(`[data-row-prod-ac="${idx}"]`) as HTMLElement | null;
          if (!inp || !ac) return;
          attachProductAutocomplete({
            inputEl: inp,
            dropdownEl: ac,
            priceField,
            onSelect: (p) => {
              const chosenRate = isPurchase
                ? p.purchasePrice
                : docType === 'sale_wholesale'
                ? p.wholesalePrice || p.sellingPrice
                : docType === 'sale_retail'
                ? p.retailPrice || p.sellingPrice
                : p.sellingPrice;
              rows[idx] = {
                ...rows[idx],
                productId: p.id,
                name: p.name,
                hsnCode: p.hsnCode || '',
                unit: p.unit,
                rate: chosenRate,
                purchasePrice: p.purchasePrice,
                gstRate: taxMode === 'none' ? 0 : p.gstRate,
              };
              renderBuilder();
            },
          });
        });

        // Bind Metadata & Field Events
        (body.querySelector('#ib-doctype') as HTMLSelectElement).onchange = (e) => {
          docType = (e.target as HTMLSelectElement).value as DocType;
          if (docType === 'sale_nongst') taxMode = 'none';
          else if (taxMode === 'none') taxMode = 'exclusive';
          seqInfo = nextDocNumber(business, docType, state.data.invoices);
          invoiceNumber = seqInfo.number;
          paidAmountManual = false;
          renderBuilder();
        };
        (body.querySelector('#ib-number') as HTMLInputElement).oninput = (e) => (invoiceNumber = (e.target as HTMLInputElement).value);
        (body.querySelector('#ib-date') as HTMLInputElement).onchange = (e) => (invoiceDate = (e.target as HTMLInputElement).value);
        (body.querySelector('#ib-taxmode') as HTMLSelectElement).onchange = (e) => {
          taxMode = (e.target as HTMLSelectElement).value as TaxMode;
          renderBuilder();
        };
        (body.querySelector('#ib-pos') as HTMLSelectElement).onchange = (e) => {
          placeOfSupplyCode = (e.target as HTMLSelectElement).value;
          renderBuilder();
        };
        (body.querySelector('#ib-party-phone') as HTMLInputElement).oninput = (e) => (partyPhone = (e.target as HTMLInputElement).value);
        (body.querySelector('#ib-party-gstin') as HTMLInputElement).oninput = (e) => (partyGstin = (e.target as HTMLInputElement).value.toUpperCase());
        (body.querySelector('#ib-pay-method') as HTMLSelectElement).onchange = (e) => (paymentMethod = (e.target as HTMLSelectElement).value);
        (body.querySelector('#ib-account') as HTMLSelectElement).onchange = (e) => (accountId = (e.target as HTMLSelectElement).value);
        (body.querySelector('#ib-due-date') as HTMLInputElement).onchange = (e) => (dueDate = (e.target as HTMLInputElement).value);
        (body.querySelector('#ib-ewb') as HTMLInputElement).oninput = (e) => (ewayBillNo = (e.target as HTMLInputElement).value);
        (body.querySelector('#ib-notes') as HTMLInputElement).oninput = (e) => (notes = (e.target as HTMLInputElement).value);
        (body.querySelector('#ib-shipping') as HTMLInputElement).onchange = (e) => {
          shippingCharge = Math.max(0, Number((e.target as HTMLInputElement).value || 0));
          renderBuilder();
        };
        (body.querySelector('#ib-addl') as HTMLInputElement).onchange = (e) => {
          additionalCharge = Math.max(0, Number((e.target as HTMLInputElement).value || 0));
          renderBuilder();
        };
        (body.querySelector('#ib-paid') as HTMLInputElement).onchange = (e) => {
          paidAmountManual = true;
          paidAmount = Math.max(0, Number((e.target as HTMLInputElement).value || 0));
          renderBuilder();
        };
        body.querySelector('#ib-pay-full')?.addEventListener('click', () => {
          paidAmountManual = true;
          paidAmount = calc.grandTotal;
          renderBuilder();
        });
        body.querySelector('#ib-pay-zero')?.addEventListener('click', () => {
          paidAmountManual = true;
          paidAmount = 0;
          renderBuilder();
        });

        const consignorEl = body.querySelector('#ib-consignor') as HTMLInputElement | null;
        if (consignorEl) consignorEl.oninput = () => (consignorDetails = consignorEl.value);
        const consigneeEl = body.querySelector('#ib-consignee') as HTMLInputElement | null;
        if (consigneeEl) consigneeEl.oninput = () => (consigneeDetails = consigneeEl.value);
        const vehicleEl = body.querySelector('#ib-vehicle') as HTMLInputElement | null;
        if (vehicleEl) vehicleEl.oninput = () => (vehicleNo = vehicleEl.value);

        body.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-row-field]').forEach((el) => {
          const evName = el.tagName === 'SELECT' || (el as HTMLInputElement).type === 'number' ? 'onchange' : 'oninput';
          el[evName] = () => {
            const idx = Number(el.dataset.idx);
            const f = el.dataset.rowField as keyof DraftRow;
            if (f === 'qty' || f === 'rate' || f === 'discountPercent' || f === 'gstRate') {
              rows[idx][f] = Number(el.value || 0);
              renderBuilder();
            } else {
              (rows[idx] as unknown as Record<string, string>)[f] = el.value;
            }
          };
        });

        body.querySelectorAll<HTMLButtonElement>('[data-del-row]').forEach((b) => {
          b.onclick = () => {
            rows.splice(Number(b.dataset.delRow), 1);
            renderBuilder();
          };
        });

        (body.querySelector('#ib-add-row') as HTMLButtonElement).onclick = () => {
          rows.push({
            productId: '',
            name: '',
            hsnCode: '',
            unit: 'PCS',
            qty: 1,
            rate: 0,
            purchasePrice: 0,
            discountPercent: 0,
            gstRate: taxMode === 'none' ? 0 : 18,
          });
          renderBuilder();
        };

        const printFmtSel = body.querySelector('#ib-print-format') as HTMLSelectElement | null;
        if (printFmtSel) {
          printFmtSel.onchange = () => {
            printFormatOnSave = printFmtSel.value as BillPrintTemplate;
          };
        }

        const formEl = body.querySelector('#invoice-builder-form') as HTMLFormElement;
        const savePrintBtn = body.querySelector('#ib-save-print-btn') as HTMLButtonElement | null;
        if (savePrintBtn) {
          savePrintBtn.onclick = () => {
            triggerPrintOnComplete = true;
            formEl.requestSubmit();
          };
        }

        formEl.onsubmit = async (e) => {
          e.preventDefault();
          const shouldAutoPrint = triggerPrintOnComplete;
          triggerPrintOnComplete = false;
          const validRows = rows.filter((r) => r.name.trim() && r.qty > 0);
          if (validRows.length === 0) {
            showToast('Add at least one valid product/service line item.', 'error');
            return;
          }
          if (!partyName.trim()) {
            showToast('Enter Customer or Supplier name.', 'error');
            return;
          }
          const finalCalc = calculateInvoiceTotals(validRows, taxMode, placeOfSupplyCode !== business.stateCode, shippingCharge, additionalCharge);
          const finalPaid = Math.min(finalCalc.grandTotal, round2(paidAmount));
          const finalBal = round2(finalCalc.grandTotal - finalPaid);
          const finalPos = INDIAN_STATES.find((s) => s.code === placeOfSupplyCode);
          const saveBtn = body.querySelector('#ib-save-btn') as HTMLButtonElement;
          const printSaveBtn = body.querySelector('#ib-save-print-btn') as HTMLButtonElement | null;
          saveBtn.disabled = true;
          if (printSaveBtn) {
            printSaveBtn.disabled = true;
            if (shouldAutoPrint) printSaveBtn.textContent = 'Saving & Preparing Print...';
          } else {
            saveBtn.textContent = 'Saving...';
          }
          if (!shouldAutoPrint) saveBtn.textContent = 'Saving...';

          try {
            const status =
              ['quotation', 'proforma', 'sales_order', 'purchase_order', 'delivery_challan'].includes(docType)
                ? 'pending'
                : finalBal <= 0.01
                ? 'completed'
                : 'active';

            const invoicePayload: Omit<Invoice, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'> = {
              docType,
              invoiceNumber: invoiceNumber.trim(),
              date: invoiceDate,
              dueDate,
              partyId: selectedPartyId,
              partyName: partyName.trim(),
              partyPhone,
              partyGstin,
              partyAddress,
              placeOfSupply: finalPos?.name || business.state,
              placeOfSupplyCode,
              isInterState: placeOfSupplyCode !== business.stateCode,
              taxMode,
              items: finalCalc.items,
              subtotal: finalCalc.subtotal,
              discountTotal: finalCalc.discountTotal,
              taxableAmount: finalCalc.taxableAmount,
              cgstTotal: finalCalc.cgstTotal,
              sgstTotal: finalCalc.sgstTotal,
              igstTotal: finalCalc.igstTotal,
              taxTotal: finalCalc.taxTotal,
              shippingCharge: finalCalc.shippingCharge,
              additionalCharge: finalCalc.additionalCharge,
              roundOff: finalCalc.roundOff,
              grandTotal: finalCalc.grandTotal,
              paidAmount: finalPaid,
              balanceAmount: finalBal,
              paymentMethod,
              accountId,
              status,
              ewayBillNo,
              vehicleNo,
              transporter,
              consignorDetails,
              consigneeDetails,
              deliveryInstructions,
              notes,
              terms,
            };

            const savedId = await saveInvoice(
              state.user!.uid,
              business,
              state.data,
              invoicePayload,
              { seqField: seqInfo.seqField, nextSeq: seqInfo.nextSeq }
            );
            const savedInvoice: Invoice = {
              id: savedId,
              ownerId: state.user!.uid,
              businessId: business.id,
              ...invoicePayload,
            };
            showToast(
              shouldAutoPrint
                ? `${DOC_TYPE_LABELS[docType]} ${invoiceNumber} saved — opening print dialog...`
                : `${DOC_TYPE_LABELS[docType]} ${invoiceNumber} saved! Ready to print.`
            );
            // Display the generated bill with QR code and auto-trigger print when Save & Print was chosen
            openInvoicePreviewModal(savedInvoice, printFormatOnSave, shouldAutoPrint);
          } catch (err) {
            saveBtn.disabled = false;
            saveBtn.textContent = 'Save Bill';
            if (printSaveBtn) {
              printSaveBtn.disabled = false;
              printSaveBtn.innerHTML = `${icon('printer', 'w-4 h-4')}<span>Save &amp; Print Bill (${formatINR(finalCalc.grandTotal)})</span>`;
            }
            showToast(err instanceof Error ? err.message : 'Failed to save invoice', 'error');
          }
        };
      };

      renderBuilder();
    },
    'max-w-6xl'
  );
}

export function renderBillingView(container: HTMLElement, mode: 'sales' | 'purchases' = 'sales'): void {
  const business = getActiveBusiness();
  if (!business) return;

  let activeTab = mode === 'purchases' ? 'purchases' : 'all_sales';
  if (state.subTab === 'new_sale') {
    state.subTab = '';
    setTimeout(() => openInvoiceBuilderModal('sale_gst'), 0);
  } else if (state.subTab === 'new_purchase') {
    state.subTab = '';
    setTimeout(() => openInvoiceBuilderModal('purchase'), 0);
  } else if (state.subTab === 'quotation') {
    state.subTab = '';
    activeTab = 'quotations';
  }

  let localQuery = '';
  let statusFilter = 'all';
  let dateFrom = '';
  let dateTo = '';
  let sortBy: 'date' | 'number' | 'party' | 'taxable' | 'tax' | 'total' | 'balance' = 'date';
  let sortDir: 'asc' | 'desc' = 'desc';
  let page = 1;
  let pageSize = 20;
  const selectedIds = new Set<string>();
  const hiddenCols = new Set<string>();
  let colMenuOpen = false;

  const draw = () => {
    const q = (localQuery || state.searchQuery).trim().toLowerCase();
    const docs = state.data.invoices
      .filter((inv) => {
        if (mode === 'purchases') {
          if (activeTab === 'purchases') return inv.docType === 'purchase';
          if (activeTab === 'debit_notes') return inv.docType === 'debit_note';
          return inv.docType === 'purchase' || inv.docType === 'debit_note';
        }
        if (activeTab === 'all_sales') return isSaleDoc(inv.docType);
        if (activeTab === 'quotations') return inv.docType === 'quotation' || inv.docType === 'proforma';
        if (activeTab === 'credit_notes') return inv.docType === 'credit_note';
        return true;
      })
      .filter((inv) => {
        if (statusFilter === 'unpaid') return inv.balanceAmount > 0.01 && inv.status !== 'cancelled';
        if (statusFilter === 'paid') return inv.balanceAmount <= 0.01 && inv.status !== 'cancelled';
        if (statusFilter !== 'all') return inv.status === statusFilter;
        return true;
      })
      .filter((inv) => (!dateFrom || inv.date >= dateFrom) && (!dateTo || inv.date <= dateTo))
      .filter(
        (inv) =>
          !q ||
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.partyName.toLowerCase().includes(q) ||
          (inv.partyGstin || '').toLowerCase().includes(q) ||
          (inv.partyPhone || '').toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const mult = sortDir === 'asc' ? 1 : -1;
        if (sortBy === 'number') return a.invoiceNumber.localeCompare(b.invoiceNumber) * mult;
        if (sortBy === 'party') return a.partyName.localeCompare(b.partyName) * mult;
        if (sortBy === 'taxable') return ((a.taxableAmount || 0) - (b.taxableAmount || 0)) * mult;
        if (sortBy === 'tax') return ((a.taxTotal || 0) - (b.taxTotal || 0)) * mult;
        if (sortBy === 'total') return (a.grandTotal - b.grandTotal) * mult;
        if (sortBy === 'balance') return (a.balanceAmount - b.balanceAmount) * mult;
        return (a.date.localeCompare(b.date) || a.invoiceNumber.localeCompare(b.invoiceNumber)) * mult;
      });

    const totalPages = Math.max(1, Math.ceil(docs.length / pageSize));
    if (page > totalPages) page = totalPages;
    const paged = docs.slice((page - 1) * pageSize, page * pageSize);

    const activeDocs = docs.filter((d) => d.status !== 'cancelled');
    const totalSum = activeDocs.reduce((s, d) => s + d.grandTotal, 0);
    const totalPaid = activeDocs.reduce((s, d) => s + d.paidAmount, 0);
    const totalDue = activeDocs.reduce((s, d) => s + d.balanceAmount, 0);
    const totalGst = activeDocs.reduce((s, d) => s + (d.taxTotal || 0), 0);

    container.innerHTML = `
      <div class="space-y-5">
        <!-- Header -->
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 class="font-display font-bold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight">
              ${mode === 'purchases' ? 'Purchases & Debit Notes' : 'Sales Billing & Invoicing'}
            </h1>
            <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">
              ${mode === 'purchases' ? 'Supplier purchase bills, GST input tax claims & purchase returns' : 'GST/Non-GST invoices, thermal QR printing, quotations & credit notes'}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            ${
              mode === 'purchases'
                ? `
              <button type="button" data-new-doc="purchase" class="apple-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">${icon('plus', 'w-3.5 h-3.5')}<span>New Purchase Bill</span></button>
              <button type="button" data-new-doc="debit_note" class="apple-btn-secondary px-3.5 py-2 text-xs cursor-pointer">+ Debit Note</button>
            `
                : `
              <button type="button" data-new-doc="sale_gst" class="apple-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">${icon('plus', 'w-3.5 h-3.5')}<span>GST Invoice</span></button>
              <button type="button" data-new-doc="sale_nongst" class="apple-btn-secondary px-3.5 py-2 text-xs cursor-pointer">+ Non-GST</button>
              <button type="button" data-new-doc="quotation" class="apple-btn-secondary px-3.5 py-2 text-xs cursor-pointer">+ Quotation</button>
              <button type="button" data-new-doc="credit_note" class="apple-btn-secondary px-3.5 py-2 text-xs cursor-pointer">+ Credit Note</button>
            `
            }
          </div>
        </div>

        <!-- Summary Cards -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div class="apple-card p-4">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Total Value</div>
            <div class="font-display font-bold text-2xl tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] mt-1">${formatINR(totalSum)}</div>
            <div class="text-[11px] text-[#86868B] mt-1">${activeDocs.length} active documents</div>
          </div>
          <div class="apple-card p-4">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Settled / Paid</div>
            <div class="font-display font-bold text-2xl tabular-nums text-[#1D8F4E] dark:text-[#32D74B] mt-1">${formatINR(totalPaid)}</div>
            <div class="text-[11px] text-[#86868B] mt-1">Received / paid on bills</div>
          </div>
          <div class="apple-card p-4">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Balance Due</div>
            <div class="font-display font-bold text-2xl tabular-nums ${totalDue > 0 ? 'text-[#C97A00] dark:text-[#FFD60A]' : 'text-[#1D1D1F] dark:text-[#F5F5F7]'} mt-1">${formatINR(totalDue)}</div>
            <div class="text-[11px] text-[#86868B] mt-1">Pending settlement</div>
          </div>
          <div class="apple-card p-4">
            <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Total GST</div>
            <div class="font-display font-bold text-2xl tabular-nums text-[#0071E3] dark:text-[#0A84FF] mt-1">${formatINR(totalGst)}</div>
            <div class="text-[11px] text-[#86868B] mt-1">CGST + SGST + IGST</div>
          </div>
        </div>

        <!-- Tabs -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="apple-segmented overflow-x-auto max-w-full">
            ${(mode === 'purchases'
              ? [
                  ['purchases', 'Purchase Bills'],
                  ['debit_notes', 'Debit Notes (Returns)'],
                ]
              : [
                  ['all_sales', 'Sales Invoices'],
                  ['quotations', 'Quotations & Proforma'],
                  ['credit_notes', 'Credit Notes'],
                ]
            )
              .map(([k, lbl]) => `<button type="button" data-bill-tab="${k}" class="apple-segmented-btn ${activeTab === k ? 'is-active' : ''}">${lbl}</button>`)
              .join('')}
          </div>

          <div class="flex items-center gap-2 relative">
            <button type="button" id="btn-export-bills" class="apple-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              ${icon('download', 'w-3.5 h-3.5')}
              <span>Export CSV</span>
            </button>
            <button type="button" id="btn-toggle-cols" class="apple-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              ${icon('columns', 'w-3.5 h-3.5')}
              <span>Columns</span>
            </button>
            ${
              colMenuOpen
                ? `
              <div class="absolute right-0 top-10 z-30 apple-popover p-3 w-48 space-y-2 text-xs">
                <div class="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">Toggle Columns</div>
                ${(
                  [
                    ['taxable', 'Taxable Value'],
                    ['gst', 'GST Tax'],
                    ['paid', 'Paid Amount'],
                    ['balance', 'Balance Due'],
                  ] as const
                )
                  .map(
                    ([k, lbl]) => `
                  <label class="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" data-col-toggle="${k}" ${!hiddenCols.has(k) ? 'checked' : ''} class="rounded accent-[#0071E3]" />
                    <span>${lbl}</span>
                  </label>`
                  )
                  .join('')}
              </div>`
                : ''
            }
          </div>
        </div>

        <!-- Enterprise Data Table -->
        <div class="apple-table-wrap">
          <div class="p-4 border-b border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div class="relative flex-1 min-w-[200px] max-w-sm">
              <span class="absolute left-3 top-1/2 -translate-y-1/2 text-[#86868B] pointer-events-none">${icon('search', 'w-4 h-4')}</span>
              <input id="bill-local-search" type="search" value="${escapeHtml(localQuery)}" placeholder="Search invoice #, party, phone, GSTIN..." class="apple-input w-full pl-9 pr-3 py-1.5 text-xs" />
            </div>
            <div class="flex flex-wrap items-center gap-2">
              ${
                selectedIds.size > 0
                  ? `
                <span class="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] tabular-nums">${selectedIds.size} selected</span>
                <button type="button" id="bill-bulk-csv" class="apple-btn-secondary px-2.5 py-1.5 text-xs cursor-pointer">Export Selected</button>
              `
                  : ''
              }
              <input id="bill-date-from" type="date" value="${escapeHtml(dateFrom)}" aria-label="From date" class="apple-input px-2.5 py-1.5 text-xs tabular-nums" />
              <input id="bill-date-to" type="date" value="${escapeHtml(dateTo)}" aria-label="To date" class="apple-input px-2.5 py-1.5 text-xs tabular-nums" />
              <select id="bill-status-filter" class="apple-input px-3 py-1.5 text-xs cursor-pointer">
                <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>All Statuses</option>
                <option value="paid" ${statusFilter === 'paid' ? 'selected' : ''}>Paid</option>
                <option value="unpaid" ${statusFilter === 'unpaid' ? 'selected' : ''}>Unpaid / Due</option>
                <option value="pending" ${statusFilter === 'pending' ? 'selected' : ''}>Pending</option>
                <option value="cancelled" ${statusFilter === 'cancelled' ? 'selected' : ''}>Cancelled</option>
              </select>
            </div>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-sm apple-table">
              <thead>
                <tr>
                  <th class="w-10 px-4 py-3 text-center">
                    <input type="checkbox" id="bill-select-all" ${paged.length > 0 && paged.every((d) => selectedIds.has(d.id)) ? 'checked' : ''} class="rounded accent-[#0071E3] cursor-pointer" aria-label="Select all" />
                  </th>
                  <th class="text-left px-3 py-3"><button type="button" data-bsort="date" class="inline-flex items-center gap-1 cursor-pointer">Date ${icon('sort', 'w-3 h-3')}</button></th>
                  <th class="text-left px-3 py-3"><button type="button" data-bsort="number" class="inline-flex items-center gap-1 cursor-pointer">Invoice # ${icon('sort', 'w-3 h-3')}</button></th>
                  <th class="text-left px-3 py-3"><button type="button" data-bsort="party" class="inline-flex items-center gap-1 cursor-pointer">Party ${icon('sort', 'w-3 h-3')}</button></th>
                  ${!hiddenCols.has('taxable') ? `<th class="text-right px-3 py-3"><button type="button" data-bsort="taxable" class="inline-flex items-center gap-1 cursor-pointer">Taxable ${icon('sort', 'w-3 h-3')}</button></th>` : ''}
                  ${!hiddenCols.has('gst') ? `<th class="text-right px-3 py-3"><button type="button" data-bsort="tax" class="inline-flex items-center gap-1 cursor-pointer">GST ${icon('sort', 'w-3 h-3')}</button></th>` : ''}
                  <th class="text-right px-3 py-3"><button type="button" data-bsort="total" class="inline-flex items-center gap-1 cursor-pointer">Total ${icon('sort', 'w-3 h-3')}</button></th>
                  ${!hiddenCols.has('paid') ? `<th class="text-right px-3 py-3">Paid</th>` : ''}
                  ${!hiddenCols.has('balance') ? `<th class="text-right px-3 py-3"><button type="button" data-bsort="balance" class="inline-flex items-center gap-1 cursor-pointer">Balance ${icon('sort', 'w-3 h-3')}</button></th>` : ''}
                  <th class="text-left px-3 py-3">Status</th>
                  <th class="text-right px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${
                  paged.length === 0
                    ? `<tr><td colspan="11">${renderEmptyState('billing', 'No bills match your filters', 'Create your first GST invoice or adjust your search & date filters.')}</td></tr>`
                    : paged
                        .map((inv) => {
                          const statusNode =
                            inv.status === 'cancelled'
                              ? renderStatusText('Cancelled', 'muted')
                              : inv.status === 'converted'
                              ? renderStatusText('Converted', 'blue')
                              : inv.balanceAmount <= 0.01 && !['quotation', 'proforma'].includes(inv.docType)
                              ? renderStatusText('Paid', 'green')
                              : ['quotation', 'proforma'].includes(inv.docType)
                              ? renderStatusText('Estimate', 'blue')
                              : renderStatusText('Due', 'amber');
                          return `
                          <tr class="${inv.status === 'cancelled' ? 'opacity-55' : ''}">
                            <td class="px-4 py-3 text-center">
                              <input type="checkbox" data-bill-chk="${inv.id}" ${selectedIds.has(inv.id) ? 'checked' : ''} class="rounded accent-[#0071E3] cursor-pointer" />
                            </td>
                            <td class="px-3 py-3 tabular-nums text-xs text-[#6E6E73] dark:text-[#A1A1A6] whitespace-nowrap">${formatDate(inv.date)}</td>
                            <td class="px-3 py-3 whitespace-nowrap">
                              <button type="button" data-preview-inv="${inv.id}" class="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline tabular-nums cursor-pointer">${highlightMatch(inv.invoiceNumber, q)}</button>
                              <div class="text-[10.5px] text-[#86868B]">${escapeHtml(DOC_TYPE_LABELS[inv.docType])}</div>
                            </td>
                            <td class="px-3 py-3">
                              <div class="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate max-w-[190px]">${highlightMatch(inv.partyName, q)}</div>
                              ${inv.partyGstin ? `<div class="text-[10.5px] text-[#86868B] tabular-nums">${highlightMatch(inv.partyGstin, q)}</div>` : ''}
                            </td>
                            ${!hiddenCols.has('taxable') ? `<td class="px-3 py-3 text-right tabular-nums text-xs text-[#6E6E73] dark:text-[#A1A1A6] whitespace-nowrap">${formatINR(inv.taxableAmount || 0)}</td>` : ''}
                            ${!hiddenCols.has('gst') ? `<td class="px-3 py-3 text-right tabular-nums text-xs text-[#6E6E73] dark:text-[#A1A1A6] whitespace-nowrap">${formatINR(inv.taxTotal || 0)}</td>` : ''}
                            <td class="px-3 py-3 text-right tabular-nums text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap">${formatINR(inv.grandTotal)}</td>
                            ${!hiddenCols.has('paid') ? `<td class="px-3 py-3 text-right tabular-nums text-xs text-[#1D8F4E] dark:text-[#32D74B] whitespace-nowrap">${formatINR(inv.paidAmount)}</td>` : ''}
                            ${!hiddenCols.has('balance') ? `<td class="px-3 py-3 text-right tabular-nums text-xs font-semibold ${inv.balanceAmount > 0 ? 'text-[#C97A00] dark:text-[#FFD60A]' : 'text-[#86868B]'} whitespace-nowrap">${formatINR(inv.balanceAmount)}</td>` : ''}
                            <td class="px-3 py-3 whitespace-nowrap">${statusNode}</td>
                            <td class="px-4 py-3 text-right whitespace-nowrap text-xs space-x-2">
                              <button type="button" data-preview-inv="${inv.id}" class="font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer">QR &amp; Print</button>
                              <button type="button" data-dup-row="${inv.id}" class="text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white cursor-pointer">Duplicate</button>
                            </td>
                          </tr>`;
                        })
                        .join('')
                }
              </tbody>
            </table>
          </div>
          ${renderPaginationBar(docs.length, page, pageSize, 'bill-pg')}
        </div>
      </div>
    `;

    // Wire events
    container.querySelectorAll<HTMLButtonElement>('[data-new-doc]').forEach((b) => {
      b.onclick = () => openInvoiceBuilderModal(b.dataset.newDoc as DocType);
    });
    container.querySelectorAll<HTMLButtonElement>('[data-bill-tab]').forEach((b) => {
      b.onclick = () => {
        activeTab = b.dataset.billTab!;
        page = 1;
        draw();
      };
    });

    const searchInput = container.querySelector('#bill-local-search') as HTMLInputElement;
    searchInput.addEventListener('input', () => {
      localQuery = searchInput.value;
      page = 1;
      const pos = searchInput.selectionStart;
      draw();
      const next = container.querySelector('#bill-local-search') as HTMLInputElement | null;
      if (next) {
        next.focus();
        if (pos !== null) next.setSelectionRange(pos, pos);
      }
    });

    (container.querySelector('#bill-status-filter') as HTMLSelectElement).onchange = (e) => {
      statusFilter = (e.target as HTMLSelectElement).value;
      page = 1;
      draw();
    };
    (container.querySelector('#bill-date-from') as HTMLInputElement).onchange = (e) => {
      dateFrom = (e.target as HTMLInputElement).value;
      page = 1;
      draw();
    };
    (container.querySelector('#bill-date-to') as HTMLInputElement).onchange = (e) => {
      dateTo = (e.target as HTMLInputElement).value;
      page = 1;
      draw();
    };

    container.querySelector('#btn-toggle-cols')?.addEventListener('click', () => {
      colMenuOpen = !colMenuOpen;
      draw();
    });
    container.querySelectorAll<HTMLInputElement>('[data-col-toggle]').forEach((chk) => {
      chk.onchange = () => {
        const key = chk.dataset.colToggle!;
        if (chk.checked) hiddenCols.delete(key);
        else hiddenCols.add(key);
        draw();
      };
    });

    container.querySelectorAll<HTMLButtonElement>('[data-bsort]').forEach((b) => {
      b.onclick = () => {
        const key = b.dataset.bsort as typeof sortBy;
        if (sortBy === key) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        else {
          sortBy = key;
          sortDir = 'desc';
        }
        draw();
      };
    });

    const selAll = container.querySelector('#bill-select-all') as HTMLInputElement;
    selAll.onchange = () => {
      if (selAll.checked) paged.forEach((d) => selectedIds.add(d.id));
      else paged.forEach((d) => selectedIds.delete(d.id));
      draw();
    };
    container.querySelectorAll<HTMLInputElement>('[data-bill-chk]').forEach((chk) => {
      chk.onchange = () => {
        const id = chk.dataset.billChk!;
        if (chk.checked) selectedIds.add(id);
        else selectedIds.delete(id);
        draw();
      };
    });

    const exportList = (list: Invoice[], label: string) => {
      exportRowsToCsv(
        `${label}_${business.name.replace(/\s+/g, '_')}.csv`,
        ['Date', 'Invoice #', 'Doc Type', 'Party', 'GSTIN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Grand Total', 'Paid', 'Balance', 'Status'],
        list.map((d) => [d.date, d.invoiceNumber, DOC_TYPE_LABELS[d.docType], d.partyName, d.partyGstin || '', d.taxableAmount || 0, d.cgstTotal || 0, d.sgstTotal || 0, d.igstTotal || 0, d.grandTotal, d.paidAmount, d.balanceAmount, d.status])
      );
      showToast(`Exported ${list.length} bills to CSV.`);
    };

    container.querySelector('#btn-export-bills')?.addEventListener('click', () => exportList(docs, mode === 'purchases' ? 'Purchases' : 'Sales_Invoices'));
    container.querySelector('#bill-bulk-csv')?.addEventListener('click', () => {
      exportList(state.data.invoices.filter((d) => selectedIds.has(d.id)), 'Selected_Invoices');
    });

    container.querySelectorAll<HTMLElement>('[data-preview-inv]').forEach((b) => {
      b.onclick = () => {
        const inv = state.data.invoices.find((i) => i.id === b.dataset.previewInv);
        if (inv) openInvoicePreviewModal(inv);
      };
    });
    container.querySelectorAll<HTMLButtonElement>('[data-dup-row]').forEach((b) => {
      b.onclick = () => {
        const inv = state.data.invoices.find((i) => i.id === b.dataset.dupRow);
        if (inv) openInvoiceBuilderModal(inv.docType, inv);
      };
    });

    container.querySelector('#bill-pg-prev')?.addEventListener('click', () => { if (page > 1) { page--; draw(); } });
    container.querySelector('#bill-pg-next')?.addEventListener('click', () => { if (page < totalPages) { page++; draw(); } });
    container.querySelector('#bill-pg-pagesize')?.addEventListener('change', (e) => { pageSize = Number((e.target as HTMLSelectElement).value) || 20; page = 1; draw(); });
  };

  draw();
}
