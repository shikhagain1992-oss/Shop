import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import {
  createBusiness,
  createCloudBackupRecord,
  restoreFromBackupPayload,
  updateBusiness,
  updateUserProfile,
} from '../services/db';
import { closeModal, getActiveBusiness, openModal, setState, showToast, state } from '../store';
import { INDIAN_STATES } from '../types';
import {
  buildTallyXml,
  downloadFile,
  escapeHtml,
  generateQrCodeSvg,
  isValidGSTIN,
  printHtmlDocument,
  resizeImageToDataUrl,
  todayISO,
} from '../utils/format';

export function renderSettingsView(
  container: HTMLElement,
  onSwitchBusiness: (businessId: string) => void
): void {
  const biz = getActiveBusiness();
  const uid = state.user?.uid;
  if (!biz || !uid) return;

  const activeTab = state.subTab || 'profile';

  container.innerHTML = `
    <div class="space-y-6 animate-fade-in">
      <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 class="font-display font-semibold text-2xl sm:text-[28px] tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">Settings &amp; Backup</h1>
          <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Configure GSTIN, invoice templates, digital signature, multi-business profiles, business card, and cloud/JSON backups.</p>
        </div>
        <button type="button" id="btn-sign-out-settings" class="px-3.5 py-2 rounded-[10px] border border-[#FF453A]/30 text-[#D93025] dark:text-[#FF453A] text-[13px] font-medium hover:bg-[#FF453A]/10 whitespace-nowrap cursor-pointer transition-colors">
          Sign Out
        </button>
      </div>

      <!-- Tabs -->
      <div class="apple-segmented overflow-x-auto max-w-full">
        ${[
          { key: 'profile', label: 'Business Profile & Invoice' },
          { key: 'businesses', label: `Multi-Business (${state.businesses.length})` },
          { key: 'card', label: 'Digital Business Card' },
          { key: 'backup', label: 'Backup, Restore & Tally XML' },
        ]
          .map(
            (t) => `
          <button type="button" data-settings-tab="${t.key}" class="cursor-pointer whitespace-nowrap ${
              activeTab === t.key ? 'active' : ''
            }">${t.label}</button>
        `
          )
          .join('')}
      </div>

      <div id="settings-tab-content"></div>
    </div>
  `;

  container.querySelector('#btn-sign-out-settings')?.addEventListener('click', async () => {
    await signOut(auth);
  });

  container.querySelectorAll('[data-settings-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.subTab = (btn as HTMLElement).dataset.settingsTab || 'profile';
      renderSettingsView(container, onSwitchBusiness);
    });
  });

  const body = container.querySelector('#settings-tab-content') as HTMLElement;

  if (activeTab === 'profile') {
    renderProfileTab(body, biz);
  } else if (activeTab === 'businesses') {
    renderMultiBusinessTab(body, uid, onSwitchBusiness);
  } else if (activeTab === 'card') {
    renderBusinessCardTab(body, biz);
  } else {
    renderBackupTab(body, uid, biz);
  }
}

function renderProfileTab(body: HTMLElement, biz: NonNullable<ReturnType<typeof getActiveBusiness>>): void {
  body.innerHTML = `
    <form id="biz-settings-form" class="space-y-6">
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <h2 class="font-display font-bold text-base text-slate-900 dark:text-slate-100">Company &amp; Tax Details</h2>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Business Legal Name *</label>
            <input name="name" required value="${escapeHtml(biz.name)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Trade / Shop Name</label>
            <input name="tradeName" value="${escapeHtml(biz.tradeName || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Business Type</label>
            <input name="businessType" value="${escapeHtml(biz.businessType || '')}" placeholder="Retail / Wholesale / Services" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">GSTIN (15-digit)</label>
            <input name="gstin" value="${escapeHtml(biz.gstin || '')}" placeholder="27ABCDE1234F1Z5" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">PAN</label>
            <input name="pan" value="${escapeHtml(biz.pan || '')}" placeholder="ABCDE1234F" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Financial Year</label>
            <input name="financialYear" value="${escapeHtml(biz.financialYear)}" placeholder="2026-27" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Phone</label>
            <input name="phone" value="${escapeHtml(biz.phone || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Email</label>
            <input name="email" type="email" value="${escapeHtml(biz.email || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">State &amp; Place of Supply *</label>
            <select name="stateCode" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100">
              ${INDIAN_STATES.map((s) => `<option value="${s.code}" ${biz.stateCode === s.code ? 'selected' : ''}>${s.code} — ${escapeHtml(s.name)}</option>`).join('')}
            </select>
          </div>
          <div class="sm:col-span-2">
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Shop Address</label>
            <input name="address" value="${escapeHtml(biz.address || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">City</label>
              <input name="city" value="${escapeHtml(biz.city || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Pincode</label>
              <input name="pincode" value="${escapeHtml(biz.pincode || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
            </div>
          </div>
        </div>
      </div>

      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <h2 class="font-display font-bold text-base text-slate-900 dark:text-slate-100">Invoice Print Bank, UPI &amp; Numbering</h2>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">UPI ID (for Invoice QR)</label>
            <input name="upiId" value="${escapeHtml(biz.upiId || '')}" placeholder="shop@okhdfcbank" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Bank Name</label>
            <input name="bankName" value="${escapeHtml(biz.bankName || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Bank A/C Number</label>
            <input name="bankAccountNo" value="${escapeHtml(biz.bankAccountNo || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">IFSC Code</label>
            <input name="bankIfsc" value="${escapeHtml(biz.bankIfsc || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Sale Invoice Prefix</label>
            <input name="invoicePrefix" value="${escapeHtml(biz.invoicePrefix || 'INV')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Purchase Prefix</label>
            <input name="purchasePrefix" value="${escapeHtml(biz.purchasePrefix || 'PUR')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Quotation Prefix</label>
            <input name="quotationPrefix" value="${escapeHtml(biz.quotationPrefix || 'QTN')}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Default Invoice Template</label>
            <select name="invoiceTemplate" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100">
              <option value="modern" ${biz.invoiceTemplate === 'modern' || !biz.invoiceTemplate ? 'selected' : ''}>Modern GST A4</option>
              <option value="classic" ${biz.invoiceTemplate === 'classic' ? 'selected' : ''}>Classic Accounting A4</option>
              <option value="thermal" ${biz.invoiceTemplate === 'thermal' ? 'selected' : ''}>Thermal 80mm POS</option>
            </select>
          </div>
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Default Terms &amp; Conditions</label>
          <textarea name="termsAndConditions" rows="3" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100">${escapeHtml(biz.termsAndConditions || '')}</textarea>
        </div>
      </div>

      <!-- Logo & Signature Pad -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
          <h2 class="font-display font-bold text-base text-slate-900 dark:text-slate-100">Business Logo</h2>
          <div class="flex items-center gap-4">
            <div id="logo-preview" class="w-20 h-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0">
              ${biz.logoDataUrl ? `<img src="${biz.logoDataUrl}" class="w-full h-full object-contain" alt="Logo" />` : `<span class="text-xs text-slate-400">No Logo</span>`}
            </div>
            <div class="space-y-2">
              <input type="file" id="input-logo-file" accept="image/*" class="text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100" />
              <div class="text-xs text-slate-400">Auto-compressed for crisp A4 &amp; thermal invoices.</div>
            </div>
          </div>
        </div>

        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="font-display font-bold text-base text-slate-900 dark:text-slate-100">Authorized Signature Pad</h2>
            <button type="button" id="btn-clear-sig" class="text-xs font-medium text-slate-500 hover:text-red-600 cursor-pointer">Clear Pad</button>
          </div>
          <canvas id="sig-canvas" width="380" height="110" class="w-full h-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white cursor-crosshair touch-none"></canvas>
          <div class="text-xs text-slate-400">Draw your signature above with mouse or touch, then click Save Business Settings.</div>
        </div>
      </div>

      <div class="flex justify-end">
        <button type="submit" class="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer">
          Save Business Settings
        </button>
      </div>
    </form>
  `;

  let nextLogo = biz.logoDataUrl || '';
  let sigDirty = false;
  let clearedSig = false;

  const logoInput = body.querySelector('#input-logo-file') as HTMLInputElement;
  logoInput.addEventListener('change', async () => {
    const file = logoInput.files?.[0];
    if (!file) return;
    try {
      nextLogo = await resizeImageToDataUrl(file, 260, 260);
      const preview = body.querySelector('#logo-preview') as HTMLElement;
      preview.innerHTML = `<img src="${nextLogo}" class="w-full h-full object-contain" alt="Logo" />`;
      showToast('Logo ready. Click Save Business Settings to apply.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid image', 'error');
    }
  });

  // HTML5 Canvas Signature Pad
  const canvas = body.querySelector('#sig-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (biz.signatureDataUrl) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.src = biz.signatureDataUrl;
    }

    let drawing = false;
    const getPos = (ev: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: ((ev.clientX - r.left) / r.width) * canvas.width,
        y: ((ev.clientY - r.top) / r.height) * canvas.height,
      };
    };
    canvas.addEventListener('pointerdown', (ev) => {
      drawing = true;
      sigDirty = true;
      clearedSig = false;
      const p = getPos(ev);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      canvas.setPointerCapture(ev.pointerId);
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (!drawing) return;
      const p = getPos(ev);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    });
    canvas.addEventListener('pointerup', () => {
      drawing = false;
    });
  }

  body.querySelector('#btn-clear-sig')?.addEventListener('click', () => {
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    sigDirty = true;
    clearedSig = true;
  });

  const form = body.querySelector('#biz-settings-form') as HTMLFormElement;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const gstin = String(fd.get('gstin') || '').trim().toUpperCase();
    if (gstin && !isValidGSTIN(gstin)) {
      showToast('Invalid 15-character GSTIN format.', 'error');
      return;
    }
    const stateCode = String(fd.get('stateCode') || biz.stateCode);
    const stateObj = INDIAN_STATES.find((s) => s.code === stateCode);
    const signatureDataUrl = sigDirty ? (clearedSig ? '' : canvas.toDataURL('image/png')) : biz.signatureDataUrl || '';

    const patch = {
      name: String(fd.get('name') || biz.name).trim(),
      tradeName: String(fd.get('tradeName') || '').trim(),
      businessType: String(fd.get('businessType') || '').trim(),
      gstin,
      pan: String(fd.get('pan') || '').trim().toUpperCase(),
      financialYear: String(fd.get('financialYear') || '2026-27').trim(),
      phone: String(fd.get('phone') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      state: stateObj?.name || biz.state,
      stateCode,
      address: String(fd.get('address') || '').trim(),
      city: String(fd.get('city') || '').trim(),
      pincode: String(fd.get('pincode') || '').trim(),
      upiId: String(fd.get('upiId') || '').trim(),
      bankName: String(fd.get('bankName') || '').trim(),
      bankAccountNo: String(fd.get('bankAccountNo') || '').trim(),
      bankIfsc: String(fd.get('bankIfsc') || '').trim().toUpperCase(),
      invoicePrefix: String(fd.get('invoicePrefix') || 'INV').trim().toUpperCase(),
      purchasePrefix: String(fd.get('purchasePrefix') || 'PUR').trim().toUpperCase(),
      quotationPrefix: String(fd.get('quotationPrefix') || 'QTN').trim().toUpperCase(),
      invoiceTemplate: String(fd.get('invoiceTemplate') || 'modern') as 'classic' | 'modern' | 'thermal',
      termsAndConditions: String(fd.get('termsAndConditions') || ''),
      logoDataUrl: nextLogo,
      signatureDataUrl,
    };

    try {
      await updateBusiness(biz.id, patch);
      setState({
        businesses: state.businesses.map((b) => (b.id === biz.id ? { ...b, ...patch } : b)),
      });
      showToast('Business settings saved.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update settings', 'error');
    }
  });
}

function renderMultiBusinessTab(
  body: HTMLElement,
  uid: string,
  onSwitchBusiness: (businessId: string) => void
): void {
  body.innerHTML = `
    <div class="space-y-4">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="font-display font-bold text-base text-slate-900 dark:text-slate-100">Your Businesses &amp; Branches</h2>
          <p class="text-xs text-slate-500 dark:text-slate-400">Each business has isolated GSTIN, inventory, invoices, parties, and double-entry books.</p>
        </div>
        <button type="button" id="btn-create-another-biz" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer">+ Add Business</button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${state.businesses
          .map((b) => {
            const isActive = b.id === state.activeBusinessId;
            return `
            <div class="bg-white dark:bg-slate-900 border ${isActive ? 'border-blue-600' : 'border-slate-200 dark:border-slate-800'} rounded-xl p-5 flex items-center justify-between gap-4">
              <div>
                <div class="font-display font-bold text-base text-slate-900 dark:text-slate-100">${escapeHtml(b.name)}</div>
                <div class="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  ${escapeHtml(b.state)} (${escapeHtml(b.stateCode)}) · FY ${escapeHtml(b.financialYear)}
                  ${b.gstin ? ` · GSTIN ${escapeHtml(b.gstin)}` : ''}
                </div>
              </div>
              ${
                isActive
                  ? `<span class="text-xs font-semibold text-blue-600 dark:text-blue-400">Active</span>`
                  : `<button type="button" data-switch-biz="${b.id}" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">Switch</button>`
              }
            </div>
          `;
          })
          .join('')}
      </div>
    </div>
  `;

  body.querySelectorAll('[data-switch-biz]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = (btn as HTMLElement).dataset.switchBiz!;
      await updateUserProfile(uid, { activeBusinessId: id });
      onSwitchBusiness(id);
      showToast('Switched active business.');
    });
  });

  body.querySelector('#btn-create-another-biz')?.addEventListener('click', () => {
    openModal(
      'Add New Business / Branch',
      `
        <form id="new-biz-form" class="space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="sm:col-span-2">
              <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Business Name *</label>
              <input name="name" required placeholder="e.g. Bharat Hardware & Tools" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">State *</label>
              <select name="stateCode" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100">
                ${INDIAN_STATES.map((s) => `<option value="${s.code}" ${s.code === '27' ? 'selected' : ''}>${s.code} — ${escapeHtml(s.name)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">GSTIN (Optional)</label>
              <input name="gstin" placeholder="27ABCDE1234F1Z5" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Phone</label>
              <input name="phone" placeholder="10-digit mobile" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Financial Year</label>
              <input name="financialYear" value="2026-27" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
            </div>
          </div>
          <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button type="button" data-close-modal class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200">Cancel</button>
            <button type="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer">Create Business</button>
          </div>
        </form>
      `,
      (el) => {
        const form = el.querySelector('#new-biz-form') as HTMLFormElement;
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const sc = String(fd.get('stateCode') || '27');
          const st = INDIAN_STATES.find((s) => s.code === sc);
          try {
            const created = await createBusiness(uid, {
              name: String(fd.get('name') || ''),
              state: st?.name || 'Maharashtra',
              stateCode: sc,
              gstin: String(fd.get('gstin') || ''),
              phone: String(fd.get('phone') || ''),
              email: state.user?.email || '',
              financialYear: String(fd.get('financialYear') || '2026-27'),
            });
            setState({ businesses: [...state.businesses, created] });
            closeModal();
            onSwitchBusiness(created.id);
            showToast(`Created and switched to ${created.name}.`);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to create business', 'error');
          }
        });
      }
    );
  });
}

function renderBusinessCardTab(body: HTMLElement, biz: NonNullable<ReturnType<typeof getActiveBusiness>>): void {
  const storeUrl = `${window.location.origin}${window.location.pathname}?store=${encodeURIComponent(biz.id)}`;
  const qrPayload = biz.storeEnabled ? storeUrl : biz.upiId ? `upi://pay?pa=${biz.upiId}&pn=${encodeURIComponent(biz.name)}` : `${biz.name} | ${biz.phone || ''}`;

  body.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      <div class="bg-slate-900 text-white rounded-2xl p-7 border border-slate-800 space-y-5 shadow-lg">
        <div class="flex items-start justify-between gap-4">
          <div>
            <div class="font-display font-bold text-2xl tracking-tight">${escapeHtml(biz.tradeName || biz.name)}</div>
            <div class="text-xs text-blue-300 mt-1">${escapeHtml(biz.businessType || 'Wholesale & Retail Merchant')}</div>
          </div>
          ${biz.logoDataUrl ? `<img src="${biz.logoDataUrl}" class="w-12 h-12 rounded-lg bg-white p-1 object-contain" alt="Logo" />` : ''}
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-800 items-end">
          <div class="space-y-1.5 text-xs text-slate-300">
            ${biz.phone ? `<div>Phone: <span class="text-white font-mono">${escapeHtml(biz.phone)}</span></div>` : ''}
            ${biz.email ? `<div>Email: <span class="text-white">${escapeHtml(biz.email)}</span></div>` : ''}
            ${biz.gstin ? `<div>GSTIN: <span class="text-white font-mono">${escapeHtml(biz.gstin)}</span></div>` : ''}
            ${biz.upiId ? `<div>UPI: <span class="text-white font-mono">${escapeHtml(biz.upiId)}</span></div>` : ''}
            <div class="pt-1 text-slate-400">${escapeHtml([biz.address, biz.city, biz.state, biz.pincode].filter(Boolean).join(', '))}</div>
          </div>
          <div class="flex sm:justify-end">
            <div class="bg-white p-2 rounded-lg inline-block">
              ${generateQrCodeSvg(qrPayload, 108)}
            </div>
          </div>
        </div>
      </div>

      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <h2 class="font-display font-bold text-base text-slate-900 dark:text-slate-100">Share &amp; Print Visiting Card</h2>
        <p class="text-sm text-slate-500 dark:text-slate-400">Print your digital visiting card with an automatic scannable QR code pointing to your Online Store or UPI payment address.</p>
        <div class="flex flex-wrap gap-3">
          <button type="button" id="btn-print-biz-card" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer">Print Business Card</button>
          <button type="button" id="btn-copy-biz-contact" class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">Copy Contact Details</button>
        </div>
      </div>
    </div>
  `;

  body.querySelector('#btn-print-biz-card')?.addEventListener('click', () => {
    const html = `
      <div style="width: 90mm; border: 2px solid #0f172a; border-radius: 10px; padding: 16px; background: #0f172a; color: #fff;">
        <div style="font-size: 18px; font-weight: 700;">${escapeHtml(biz.tradeName || biz.name)}</div>
        <div style="font-size: 11px; color: #93c5fd; margin-top: 2px;">${escapeHtml(biz.businessType || '')}</div>
        <div class="flex mt-4" style="align-items: flex-end;">
          <div style="font-size: 10px; line-height: 1.6; color: #e2e8f0;">
            ${biz.phone ? `<div>Ph: ${escapeHtml(biz.phone)}</div>` : ''}
            ${biz.email ? `<div>${escapeHtml(biz.email)}</div>` : ''}
            ${biz.gstin ? `<div>GSTIN: ${escapeHtml(biz.gstin)}</div>` : ''}
            ${biz.upiId ? `<div>UPI: ${escapeHtml(biz.upiId)}</div>` : ''}
            <div>${escapeHtml([biz.address, biz.city, biz.state].filter(Boolean).join(', '))}</div>
          </div>
          <div style="background:#fff;padding:4px;border-radius:6px;">${generateQrCodeSvg(qrPayload, 76)}</div>
        </div>
      </div>
    `;
    printHtmlDocument(`Business-Card-${biz.name}`, html);
  });

  body.querySelector('#btn-copy-biz-contact')?.addEventListener('click', async () => {
    const text = [
      biz.tradeName || biz.name,
      biz.phone ? `Phone: ${biz.phone}` : '',
      biz.email ? `Email: ${biz.email}` : '',
      biz.gstin ? `GSTIN: ${biz.gstin}` : '',
      biz.upiId ? `UPI: ${biz.upiId}` : '',
      [biz.address, biz.city, biz.state, biz.pincode].filter(Boolean).join(', '),
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast('Business contact card copied to clipboard.');
    } catch {
      showToast('Unable to copy automatically.', 'error');
    }
  });
}

function renderBackupTab(
  body: HTMLElement,
  uid: string,
  biz: NonNullable<ReturnType<typeof getActiveBusiness>>
): void {
  const backups = [...state.data.backups];

  body.innerHTML = `
    <div class="space-y-6">
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900 dark:text-slate-100">Cloud Backup &amp; JSON Export</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Record a cloud backup checkpoint in Firestore and download a complete portable JSON archive of all collections.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="btn-cloud-backup" class="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer">Save Cloud Checkpoint</button>
            <button type="button" id="btn-download-json" class="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">Download JSON</button>
          </div>
        </div>

        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900 dark:text-slate-100">Restore From JSON Backup</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Upload a previously exported KhataFlow JSON backup to restore products, parties, invoices, and ledger entries.</p>
          </div>
          <div>
            <input type="file" id="input-restore-json" accept="application/json,.json" class="text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200" />
          </div>
        </div>

        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900 dark:text-slate-100">Tally Prime / ERP 9 Export</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Export Ledger Masters, Stock Items, Sales, Purchases, Receipts, and Payments in Tally XML import format.</p>
          </div>
          <div>
            <button type="button" id="btn-export-tally-xml" class="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer">Download Tally XML</button>
          </div>
        </div>
      </div>

      <!-- Cloud Checkpoints Log -->
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div class="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100">
          Backup Checkpoints History (${backups.length})
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="bg-slate-50 dark:bg-slate-800/60 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th class="px-4 py-3">Checkpoint Label</th>
                <th class="px-4 py-3">Records Included</th>
                <th class="px-4 py-3 text-right">Snapshot Size</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              ${
                backups.length === 0
                  ? `<tr><td colspan="3" class="px-4 py-8 text-center text-slate-500">No cloud backup checkpoints recorded yet.</td></tr>`
                  : backups
                      .map((b) => {
                        const counts = b.recordCounts
                          ? Object.entries(b.recordCounts)
                              .map(([k, v]) => `${k}: ${v}`)
                              .join(' · ')
                          : '—';
                        return `
                      <tr>
                        <td class="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">${escapeHtml(b.label)}</td>
                        <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">${escapeHtml(counts)}</td>
                        <td class="px-4 py-3 text-right font-mono text-xs">${(b.sizeBytes / 1024).toFixed(1)} KB</td>
                      </tr>
                    `;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  body.querySelector('#btn-cloud-backup')?.addEventListener('click', async () => {
    try {
      await createCloudBackupRecord(uid, biz, state.data, `Manual Backup ${todayISO()}`);
      showToast('Cloud backup checkpoint saved to Firestore.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Backup failed', 'error');
    }
  });

  body.querySelector('#btn-download-json')?.addEventListener('click', () => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), business: biz, data: state.data }, null, 2);
    downloadFile(`khataflow-backup-${biz.name.replace(/\s+/g, '-').toLowerCase()}-${todayISO()}.json`, payload, 'application/json');
    showToast('Full JSON backup downloaded.');
  });

  body.querySelector('#btn-export-tally-xml')?.addEventListener('click', () => {
    const xml = buildTallyXml(
      biz,
      state.data.parties,
      state.data.products,
      state.data.invoices,
      state.data.payments,
      state.data.expenses,
      state.data.incomes
    );
    downloadFile(`khataflow-tally-${todayISO()}.xml`, xml, 'application/xml');
    showToast('Tally XML exported.');
  });

  const restoreInput = body.querySelector('#input-restore-json') as HTMLInputElement;
  restoreInput.addEventListener('change', async () => {
    const file = restoreInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const count = await restoreFromBackupPayload(uid, biz.id, parsed);
      showToast(`Restored ${count} records into ${biz.name}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid backup file', 'error');
    } finally {
      restoreInput.value = '';
    }
  });
}
