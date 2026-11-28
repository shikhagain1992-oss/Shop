import { signInWithPopup } from 'firebase/auth';
import { auth, googleAuthProvider } from '../firebase';
import { createBusiness, createOnlineOrder } from '../services/db';
import { getActiveBusiness, setState, showToast, state } from '../store';
import { INDIAN_STATES } from '../types';
import { icon } from '../ui/icons';
import { escapeHtml, formatINR, isValidGSTIN } from '../utils/format';

export function renderAuthView(root: HTMLElement): void {
  root.innerHTML = `
    <div class="min-h-screen bg-[#F5F5F7] dark:bg-[#0B0C0E] flex flex-col lg:flex-row">
      <!-- Left Editorial Showcase -->
      <div class="lg:w-[52%] bg-white dark:bg-[#111215] p-8 sm:p-12 lg:p-16 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-black/[0.07] dark:border-white/[0.08]">
        <div>
          <div class="flex items-center gap-3 mb-14">
            <div class="w-10 h-10 rounded-2xl bg-[#0071E3] text-white font-display font-bold text-lg flex items-center justify-center shadow-sm">K</div>
            <div>
              <span class="font-display font-bold text-xl tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">KhataFlow</span>
              <span class="block text-[11px] font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Business &amp; GST Platform</span>
            </div>
          </div>

          <h1 class="font-display font-bold text-3xl sm:text-4xl lg:text-[44px] leading-[1.12] tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] max-w-xl" style="text-wrap: balance;">
            Precision GST Billing, Inventory &amp; Accounting for Modern Indian Shops.
          </h1>
          <p class="mt-5 text-[#6E6E73] dark:text-[#A1A1A6] text-base sm:text-[17px] max-w-lg leading-relaxed">
            Run invoicing with thermal QR receipts, real-time stock control, customer &amp; supplier CRM ledgers, banking, GSTR returns, and double-entry books in one refined workspace.
          </p>
        </div>

        <div class="mt-12 grid grid-cols-1 sm:grid-cols-2 gap-6 pt-8 border-t border-black/[0.07] dark:border-white/[0.08]">
          <div class="space-y-1.5">
            <div class="flex items-center gap-2 text-[#0071E3] dark:text-[#0A84FF]">
              ${icon('gst', 'w-4 h-4')}
              <span class="font-display font-semibold text-sm text-[#1D1D1F] dark:text-[#F5F5F7]">GST &amp; Thermal QR Ready</span>
            </div>
            <p class="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">Automatic CGST, SGST, IGST, HSN summaries, GSTR-1/2/3B/9, E-Way bills, and instant 80mm / 58mm QR billing.</p>
          </div>
          <div class="space-y-1.5">
            <div class="flex items-center gap-2 text-[#0071E3] dark:text-[#0A84FF]">
              ${icon('accounting', 'w-4 h-4')}
              <span class="font-display font-semibold text-sm text-[#1D1D1F] dark:text-[#F5F5F7]">Real-Time Double-Entry Books</span>
            </div>
            <p class="text-xs text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">Atomic stock &amp; party balances, Trial Balance, P&amp;L, Balance Sheet, Cash Flow, and Tally XML export.</p>
          </div>
        </div>
      </div>

      <!-- Right Floating Sign-In Card -->
      <div class="lg:w-[48%] flex items-center justify-center p-6 sm:p-12">
        <div class="apple-card w-full max-w-md p-8 sm:p-10">
          <div class="mb-7">
            <h2 class="font-display font-bold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight">Sign in to KhataFlow</h2>
            <p class="text-[13.5px] text-[#6E6E73] dark:text-[#A1A1A6] mt-2 leading-relaxed">
              Access your cloud-synced shop workspace securely with your Google account.
            </p>
          </div>

          <button
            type="button"
            id="btn-google-signin"
            class="apple-btn-primary w-full flex items-center justify-center gap-3 px-5 py-3.5 text-sm cursor-pointer"
          >
            <svg class="w-5 h-5 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64z"/>
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.09A12 12 0 0 0 12 24z"/>
              <path fill="#FBBC05" d="M5.28 14.29a7.2 7.2 0 0 1 0-4.58V6.62H1.28a12 12 0 0 0 0 10.76l4-3.09z"/>
              <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.09c.95-2.84 3.6-4.96 6.72-4.96z"/>
            </svg>
            Continue with Google
          </button>

          <p id="auth-error" class="hidden mt-4 text-xs text-[#D93025] dark:text-[#FF453A] bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl p-3"></p>

          <div class="mt-8 pt-6 border-t border-black/[0.06] dark:border-white/[0.08] text-xs text-[#6E6E73] dark:text-[#A1A1A6] space-y-2">
            <div class="flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#1D8F4E] dark:bg-[#32D74B] shrink-0"></span>
              <span>Isolated cloud database per owner via Firestore Security Rules</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#0071E3] dark:bg-[#0A84FF] shrink-0"></span>
              <span>Optimized for Desktop, Tablet &amp; Android Mobile browsers</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const btn = root.querySelector('#btn-google-signin') as HTMLButtonElement;
  const errEl = root.querySelector('#auth-error') as HTMLElement;
  btn.onclick = async () => {
    btn.disabled = true;
    btn.textContent = 'Signing in...';
    errEl.classList.add('hidden');
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Continue with Google';
      const rawMsg = err instanceof Error ? err.message : 'Sign-in failed. Please allow popups and try again.';
      errEl.textContent = rawMsg.includes('auth/unauthorized-domain')
        ? `Domain "${window.location.hostname}" is not authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains.`
        : rawMsg;
      errEl.classList.remove('hidden');
    }
  };
}

export function renderBusinessOnboarding(root: HTMLElement, onCreated: (businessId: string) => void): void {
  const user = state.user;
  root.innerHTML = `
    <div class="min-h-screen bg-[#F5F5F7] dark:bg-[#0B0C0E] flex items-center justify-center p-4 sm:p-8">
      <div class="apple-card w-full max-w-2xl p-6 sm:p-8">
        <div class="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-black/[0.07] dark:border-white/[0.08]">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-2xl bg-[#0071E3] text-white font-display font-bold text-lg flex items-center justify-center">K</div>
            <div>
              <h1 class="font-display font-bold text-xl sm:text-2xl text-[#1D1D1F] dark:text-[#F5F5F7]">Set up your Business Profile</h1>
              <p class="text-xs sm:text-sm text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Create your first shop or firm. Add more businesses anytime in Settings.</p>
            </div>
          </div>
          <span class="text-xs text-[#6E6E73] dark:text-[#A1A1A6]">${escapeHtml(user?.email || '')}</span>
        </div>

        <form id="onboarding-biz-form" class="mt-6 space-y-5">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Business / Shop Name *</label>
              <input name="name" required maxlength="150" placeholder="e.g. Sharma Electricals & Hardware" class="apple-input w-full px-3.5 py-2.5 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Business Type</label>
              <select name="businessType" class="apple-input w-full px-3.5 py-2.5 text-sm">
                <option value="Retail Shop">Retail Shop</option>
                <option value="Wholesale & Distribution">Wholesale &amp; Distribution</option>
                <option value="Retail & Wholesale">Retail &amp; Wholesale</option>
                <option value="Manufacturing">Manufacturing</option>
                <option value="Services">Services</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Phone Number *</label>
              <input name="phone" required maxlength="30" placeholder="e.g. 9820012345" class="apple-input w-full px-3.5 py-2.5 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Business Email</label>
              <input name="email" type="email" maxlength="200" value="${escapeHtml(user?.email || '')}" class="apple-input w-full px-3.5 py-2.5 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">State (For GST Place of Supply) *</label>
              <select name="stateCode" required class="apple-input w-full px-3.5 py-2.5 text-sm">
                ${INDIAN_STATES.map((s) => `<option value="${s.code}" ${s.code === '27' ? 'selected' : ''}>${s.code} - ${escapeHtml(s.name)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Financial Year *</label>
              <select name="financialYear" required class="apple-input w-full px-3.5 py-2.5 text-sm">
                <option value="2026-27" selected>FY 2026-27</option>
                <option value="2025-26">FY 2025-26</option>
                <option value="2027-28">FY 2027-28</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">GSTIN (Optional)</label>
              <input name="gstin" maxlength="15" placeholder="27ABCDE1234F1Z5" class="apple-input w-full px-3.5 py-2.5 text-sm uppercase tabular-nums" />
            </div>
            <div>
              <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">UPI ID (For Invoice QR Code)</label>
              <input name="upiId" maxlength="120" placeholder="yourshop@upi" class="apple-input w-full px-3.5 py-2.5 text-sm" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div class="sm:col-span-2">
              <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Shop Address</label>
              <input name="address" maxlength="400" placeholder="Shop No, Market Road, Landmark" class="apple-input w-full px-3.5 py-2.5 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">City</label>
              <input name="city" maxlength="80" placeholder="Mumbai" class="apple-input w-full px-3.5 py-2.5 text-sm" />
            </div>
          </div>

          <div class="flex items-center justify-end gap-3 pt-4 border-t border-black/[0.07] dark:border-white/[0.08]">
            <button type="submit" id="btn-create-biz" class="apple-btn-primary px-6 py-2.5 text-sm cursor-pointer">
              Create Business &amp; Launch Dashboard
            </button>
          </div>
        </form>
      </div>
    </div>
  `;

  const form = root.querySelector('#onboarding-biz-form') as HTMLFormElement;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!user) return;
    const fd = new FormData(form);
    const gstin = String(fd.get('gstin') || '').trim().toUpperCase();
    if (gstin && !isValidGSTIN(gstin)) {
      showToast('Please enter a valid 15-character GSTIN (e.g. 27ABCDE1234F1Z5) or leave blank.', 'error');
      return;
    }
    const stateCode = String(fd.get('stateCode') || '27');
    const stateObj = INDIAN_STATES.find((s) => s.code === stateCode) || INDIAN_STATES[0];
    const btn = form.querySelector('#btn-create-biz') as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = 'Creating business...';
    try {
      const biz = await createBusiness(user.uid, {
        name: String(fd.get('name') || ''),
        businessType: String(fd.get('businessType') || 'Retail & Wholesale'),
        phone: String(fd.get('phone') || ''),
        email: String(fd.get('email') || ''),
        address: String(fd.get('address') || ''),
        city: String(fd.get('city') || ''),
        state: stateObj.name,
        stateCode: stateObj.code,
        gstin,
        upiId: String(fd.get('upiId') || ''),
        financialYear: String(fd.get('financialYear') || '2026-27'),
      });
      setState({ businesses: [...state.businesses, biz], activeBusinessId: biz.id });
      showToast(`${biz.name} created successfully.`);
      onCreated(biz.id);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Create Business & Launch Dashboard';
      showToast(err instanceof Error ? err.message : 'Failed to create business', 'error');
    }
  };
}

/** Public Shareable Online Storefront (?store=businessId) */
export function renderPublicStorefront(root: HTMLElement): void {
  const store = state.publicStoreData;
  if (state.publicStoreLoading) {
    root.innerHTML = `<div class="min-h-screen flex items-center justify-center text-sm text-[#6E6E73]">Loading Online Storefront...</div>`;
    return;
  }
  if (!store || !store.enabled) {
    root.innerHTML = `
      <div class="min-h-screen flex items-center justify-center p-6 bg-[#F5F5F7] dark:bg-[#0B0C0E]">
        <div class="apple-card max-w-md w-full p-8 text-center">
          <h1 class="font-display font-bold text-xl text-[#1D1D1F] dark:text-[#F5F5F7]">Storefront Unavailable</h1>
          <p class="text-sm text-[#6E6E73] dark:text-[#A1A1A6] mt-2">This online store is currently disabled or does not exist.</p>
          <a href="${window.location.pathname}" class="apple-btn-primary inline-block mt-6 px-5 py-2.5 text-sm">Go to KhataFlow App</a>
        </div>
      </div>
    `;
    return;
  }

  const cart = new Map<string, number>();

  const draw = () => {
    const cartItems = store.products
      .filter((p) => (cart.get(p.id) || 0) > 0)
      .map((p) => ({ ...p, qty: cart.get(p.id) || 0 }));
    const cartTotal = cartItems.reduce((s, i) => s + i.qty * i.price, 0);

    root.innerHTML = `
      <div class="min-h-screen bg-[#F5F5F7] dark:bg-[#0B0C0E]">
        <header class="sticky top-0 z-20 apple-glass border-b px-4 sm:px-8 py-4">
          <div class="max-w-6xl mx-auto flex items-center justify-between gap-4">
            <div class="min-w-0">
              <h1 class="font-display font-bold text-xl text-[#1D1D1F] dark:text-[#F5F5F7] truncate">${escapeHtml(store.storeName)}</h1>
              <p class="text-xs text-[#6E6E73] dark:text-[#A1A1A6] truncate">${escapeHtml(store.tagline || '')}${store.city ? ` · ${escapeHtml(store.city)}` : ''}</p>
            </div>
            <div class="flex items-center gap-3 shrink-0">
              <span class="text-sm font-semibold tabular-nums text-[#0071E3] dark:text-[#0A84FF]">${cartItems.reduce((s, i) => s + i.qty, 0)} items · ${formatINR(cartTotal)}</span>
              <a href="${window.location.pathname}" class="apple-btn-secondary px-3 py-1.5 text-xs whitespace-nowrap">Shop Admin</a>
            </div>
          </div>
        </header>

        <main class="max-w-6xl mx-auto px-4 sm:px-8 py-8 grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div class="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
            ${
              store.products.length === 0
                ? `<div class="sm:col-span-2 apple-card p-10 text-center text-sm text-[#6E6E73]">No products published yet.</div>`
                : store.products
                    .map((p) => {
                      const q = cart.get(p.id) || 0;
                      return `
                      <div class="apple-card apple-card-hover p-4 flex flex-col justify-between">
                        <div>
                          ${
                            p.imageDataUrl
                              ? `<img src="${escapeHtml(p.imageDataUrl)}" alt="${escapeHtml(p.name)}" referrerpolicy="no-referrer" class="w-full h-36 object-cover rounded-xl mb-3 bg-black/[0.04] dark:bg-white/[0.04]" />`
                              : `<div class="w-full h-28 rounded-xl mb-3 bg-black/[0.03] dark:bg-white/[0.04] flex items-center justify-center text-xs font-medium text-[#86868B]">${escapeHtml(p.category)}</div>`
                          }
                          <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6]">${escapeHtml(p.category)} · ${escapeHtml(p.unit)}${p.gstRate ? ` · GST ${p.gstRate}%` : ''}</div>
                          <h3 class="font-display font-semibold text-[15px] text-[#1D1D1F] dark:text-[#F5F5F7] mt-1">${escapeHtml(p.name)}</h3>
                          ${p.description ? `<p class="text-xs text-[#6E6E73] dark:text-[#A1A1A6] mt-1 line-clamp-2">${escapeHtml(p.description)}</p>` : ''}
                        </div>
                        <div class="mt-4 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
                          <span class="font-display font-bold text-base tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">${formatINR(p.price)}</span>
                          ${
                            !p.inStock
                              ? `<span class="text-xs text-[#D93025] dark:text-[#FF453A] font-medium">Out of Stock</span>`
                              : q === 0
                              ? `<button type="button" data-add="${escapeHtml(p.id)}" class="apple-btn-primary px-3.5 py-1.5 text-xs cursor-pointer">Add to Cart</button>`
                              : `<div class="flex items-center gap-2">
                                  <button type="button" data-dec="${escapeHtml(p.id)}" class="apple-btn-secondary w-7 h-7 text-sm font-bold cursor-pointer">-</button>
                                  <span class="tabular-nums text-sm font-semibold w-5 text-center">${q}</span>
                                  <button type="button" data-add="${escapeHtml(p.id)}" class="apple-btn-primary w-7 h-7 text-sm font-bold cursor-pointer">+</button>
                                </div>`
                          }
                        </div>
                      </div>`;
                    })
                    .join('')
            }
          </div>

          <div class="apple-card p-5 h-fit sticky top-24">
            <h2 class="font-display font-semibold text-base text-[#1D1D1F] dark:text-[#F5F5F7] pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">Your Order Cart</h2>
            ${
              cartItems.length === 0
                ? `<p class="text-xs text-[#6E6E73] dark:text-[#A1A1A6] py-8 text-center">Add items from the catalog to place an order.</p>`
                : `
                <div class="divide-y divide-black/[0.05] dark:divide-white/[0.06] my-3">
                  ${cartItems
                    .map(
                      (item) => `
                    <div class="py-2.5 flex items-center justify-between text-sm gap-2">
                      <div class="min-w-0">
                        <div class="font-medium text-[#1D1D1F] dark:text-[#F5F5F7] truncate">${escapeHtml(item.name)}</div>
                        <div class="text-xs text-[#6E6E73] tabular-nums">${item.qty} × ${formatINR(item.price)}</div>
                      </div>
                      <span class="tabular-nums font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] shrink-0">${formatINR(item.qty * item.price)}</span>
                    </div>`
                    )
                    .join('')}
                </div>
                <div class="flex items-center justify-between pt-3 border-t border-black/[0.06] dark:border-white/[0.08] font-bold text-base">
                  <span>Estimated Total</span>
                  <span class="tabular-nums text-[#0071E3] dark:text-[#0A84FF]">${formatINR(cartTotal)}</span>
                </div>
                <form id="public-order-form" class="mt-4 space-y-3">
                  <input name="customerName" required placeholder="Your Full Name *" class="apple-input w-full px-3 py-2 text-sm" />
                  <input name="customerPhone" required placeholder="WhatsApp / Mobile Number *" class="apple-input w-full px-3 py-2 text-sm" />
                  <textarea name="customerAddress" rows="2" placeholder="Delivery Address" class="apple-input w-full px-3 py-2 text-sm"></textarea>
                  <button type="submit" class="apple-btn-primary w-full py-2.5 text-sm cursor-pointer">
                    Place Order
                  </button>
                </form>
                `
            }
          </div>
        </main>
      </div>
    `;

    root.querySelectorAll<HTMLButtonElement>('[data-add]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.add!;
        cart.set(id, (cart.get(id) || 0) + 1);
        draw();
      };
    });
    root.querySelectorAll<HTMLButtonElement>('[data-dec]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.dec!;
        const next = Math.max(0, (cart.get(id) || 0) - 1);
        if (next === 0) cart.delete(id);
        else cart.set(id, next);
        draw();
      };
    });

    const orderForm = root.querySelector('#public-order-form') as HTMLFormElement | null;
    if (orderForm) {
      orderForm.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(orderForm);
        const custName = String(fd.get('customerName') || '');
        const custPhone = String(fd.get('customerPhone') || '');
        const custAddr = String(fd.get('customerAddress') || '');

        const biz = getActiveBusiness();
        if (state.user && biz && biz.id === store.businessId) {
          await createOnlineOrder(state.user.uid, biz.id, state.data.onlineOrders.length, {
            customerName: custName,
            customerPhone: custPhone,
            customerAddress: custAddr,
            items: cartItems.map((i) => ({
              productId: i.id,
              name: i.name,
              qty: i.qty,
              price: i.price,
              unit: i.unit,
              gstRate: i.gstRate,
              hsnCode: i.hsnCode,
            })),
            notes: 'Placed via Online Storefront',
          });
          cart.clear();
          showToast('Order submitted to shop database!');
          draw();
        } else {
          const summary = `New Order for ${store.storeName}\nCustomer: ${custName} (${custPhone})\nAddress: ${custAddr}\nItems:\n${cartItems.map((i) => `- ${i.name} x ${i.qty} = ${formatINR(i.qty * i.price)}`).join('\n')}\nTotal: ${formatINR(cartTotal)}`;
          await navigator.clipboard?.writeText(summary).catch(() => {});
          showToast('Order details copied! Send via WhatsApp to ' + (store.whatsapp || store.storeName), 'info');
          cart.clear();
          draw();
        }
      };
    }
  };

  draw();
}
