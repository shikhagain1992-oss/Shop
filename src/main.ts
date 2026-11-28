import './index.css';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { Unsubscribe } from 'firebase/firestore';
import { auth, testConnection } from './firebase';
import {
  ensureUserProfile,
  loadPublicStore,
  loadUserBusinesses,
  subscribeBusinessData,
  updateUserProfile,
} from './services/db';
import {
  ThemePreference,
  applyThemeClass,
  emptyBusinessData,
  getActiveBusiness,
  getAllowedModules,
  initSystemThemeWatcher,
  navigate,
  setState,
  showToast,
  state,
  subscribe,
} from './store';
import { ALL_MODULES, ModuleKey } from './types';
import { avatarTone, getInitials } from './ui/components';
import { icon } from './ui/icons';
import { openGlobalSearchModal, openQuickPartySubModal, openQuickProductSubModal } from './ui/smartSearch';
import { escapeHtml, formatDate, formatINR, todayISO } from './utils/format';
import { renderAccountingView } from './views/accounting';
import { renderAuthView, renderBusinessOnboarding, renderPublicStorefront } from './views/auth';
import { renderBankingView } from './views/banking';
import { openInvoiceBuilderModal, openInvoicePreviewModal, renderBillingView } from './views/billing';
import { renderDashboardView } from './views/dashboard';
import { renderEmployeesView } from './views/employees';
import { openExpenseModal, renderExpensesView, renderIncomesView } from './views/expensesIncome';
import { renderGstView } from './views/gst';
import { openProductModal, renderInventoryView } from './views/inventory';
import { renderOnlineStoreView } from './views/onlineStore';
import { renderDeliveryView, renderOrdersView } from './views/ordersDelivery';
import { openPartyCrmModal, renderPartiesView } from './views/parties';
import { openRecordPaymentModal, renderPaymentsView } from './views/payments';
import { renderReportsView } from './views/reports';
import { renderSettingsView } from './views/settings';

interface NavItem {
  id: string;
  key: ModuleKey;
  subTab?: string;
  label: string;
  iconName: string;
}

const NAV_GROUPS: { id: string; title: string; items: NavItem[] }[] = [
  {
    id: 'overview',
    title: 'Overview & Sales',
    items: [
      { id: 'dashboard', key: 'dashboard', label: 'Dashboard', iconName: 'dashboard' },
      { id: 'billing', key: 'billing', label: 'Sales & Billing', iconName: 'billing' },
      { id: 'quotations', key: 'billing', subTab: 'quotation', label: 'Quotations', iconName: 'file_text' },
      { id: 'purchases', key: 'purchases', label: 'Purchases', iconName: 'purchases' },
      { id: 'inventory', key: 'inventory', label: 'Inventory & Stock', iconName: 'inventory' },
    ],
  },
  {
    id: 'parties',
    title: 'Parties & Money',
    items: [
      { id: 'customers', key: 'customers', label: 'Customers', iconName: 'customers' },
      { id: 'suppliers', key: 'suppliers', label: 'Suppliers', iconName: 'suppliers' },
      { id: 'payments', key: 'payments', label: 'Payments', iconName: 'payments' },
      { id: 'expenses', key: 'expenses', label: 'Expenses', iconName: 'expenses' },
      { id: 'incomes', key: 'incomes', label: 'Other Income', iconName: 'incomes' },
      { id: 'banking', key: 'banking', label: 'Banking & Cash', iconName: 'banking' },
    ],
  },
  {
    id: 'orders',
    title: 'Orders & Online Store',
    items: [
      { id: 'orders', key: 'orders', label: 'Orders', iconName: 'orders' },
      { id: 'delivery', key: 'delivery', label: 'Delivery Challans', iconName: 'delivery' },
      { id: 'online_store', key: 'online_store', label: 'Online Store', iconName: 'online_store' },
    ],
  },
  {
    id: 'books',
    title: 'Books & GST',
    items: [
      { id: 'accounting', key: 'accounting', label: 'Accounting', iconName: 'accounting' },
      { id: 'gst', key: 'gst', label: 'GST & Returns', iconName: 'gst' },
      { id: 'reports', key: 'reports', label: 'Business Reports', iconName: 'reports' },
    ],
  },
  {
    id: 'admin',
    title: 'Administration',
    items: [
      { id: 'employees', key: 'employees', label: 'Team & Roles', iconName: 'employees' },
      { id: 'settings', key: 'settings', label: 'Backup & Settings', iconName: 'settings' },
    ],
  },
];

let unsubscribeBusiness: Unsubscribe | null = null;

function stopBusinessSubscription(): void {
  if (unsubscribeBusiness) {
    unsubscribeBusiness();
    unsubscribeBusiness = null;
  }
}

function attachBusinessSubscription(uid: string, businessId: string): void {
  stopBusinessSubscription();
  const nextData = emptyBusinessData();
  setState({
    activeBusinessId: businessId,
    data: nextData,
    dataLoading: true,
    activeEmployeePreviewId: null,
  });

  let loadedCols = 0;
  unsubscribeBusiness = subscribeBusinessData(
    uid,
    businessId,
    (key, rows) => {
      state.data[key] = rows as never;
      loadedCols += 1;
      if (state.dataLoading && loadedCols >= 5) {
        state.dataLoading = false;
      }
      setState({});
    },
    (err) => {
      const msg = err instanceof Error ? err.message : 'Database sync error.';
      setState({ fatalError: msg, dataLoading: false });
    }
  );
}

function openSpotlight(initialQuery = ''): void {
  if (!state.user || !getActiveBusiness()) return;
  openGlobalSearchModal(
    {
      onOpenInvoice: (invoiceId) => {
        const inv = state.data.invoices.find((i) => i.id === invoiceId);
        if (inv) openInvoicePreviewModal(inv);
      },
      onOpenParty: (partyId) => {
        const party = state.data.parties.find((p) => p.id === partyId);
        if (party) openPartyCrmModal(party, 'overview');
      },
      onOpenProduct: (productId) => {
        const product = state.data.products.find((p) => p.id === productId);
        if (product) openProductModal(product);
      },
      onCreateInvoice: () => openInvoiceBuilderModal('sale_gst'),
    },
    initialQuery
  );
}

function setThemePref(pref: ThemePreference): void {
  setState({ themePreference: pref });
  if (state.user) {
    // Firestore rules restrict profile.theme to 'light' | 'dark'
    updateUserProfile(state.user.uid, { theme: state.theme }).catch(() => {});
  }
}

function getAlerts(): { title: string; detail: string; route: ModuleKey; tone: 'amber' | 'red' }[] {
  const alerts: { title: string; detail: string; route: ModuleKey; tone: 'amber' | 'red' }[] = [];
  const today = todayISO();
  const in30Days = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  for (const p of state.data.products) {
    if (p.itemType === 'service') continue;
    if (p.currentStock <= p.minStock) {
      alerts.push({
        title: `Low Stock: ${p.name}`,
        detail: `${p.currentStock} ${p.unit} remaining (min ${p.minStock})`,
        route: 'inventory',
        tone: p.currentStock <= 0 ? 'red' : 'amber',
      });
    }
    if (p.expiryDate && p.expiryDate <= in30Days) {
      alerts.push({
        title: p.expiryDate < today ? `Expired Batch: ${p.name}` : `Expiring Soon: ${p.name}`,
        detail: `Expiry ${formatDate(p.expiryDate)}${p.batchNumber ? ` · Batch ${p.batchNumber}` : ''}`,
        route: 'inventory',
        tone: p.expiryDate < today ? 'red' : 'amber',
      });
    }
  }

  for (const inv of state.data.invoices) {
    if (inv.status === 'cancelled' || inv.balanceAmount <= 0.01) continue;
    if (inv.dueDate && inv.dueDate < today) {
      alerts.push({
        title: `Overdue Bill: ${inv.invoiceNumber}`,
        detail: `${inv.partyName} · Due ${formatINR(inv.balanceAmount)}`,
        route: 'payments',
        tone: 'red',
      });
    }
  }

  for (const tx of state.data.bankTransactions) {
    if (tx.chequeStatus === 'pending') {
      alerts.push({
        title: `Pending Cheque #${tx.chequeNumber || 'N/A'}`,
        detail: `${tx.accountName} · ${formatINR(tx.amount)}`,
        route: 'banking',
        tone: 'amber',
      });
    }
  }

  return alerts.slice(0, 15);
}

function renderActiveRoute(contentEl: HTMLElement): void {
  const allowed = getAllowedModules();
  if (!allowed.has(state.route)) {
    const fallback = Array.from(allowed)[0] || 'dashboard';
    state.route = fallback;
  }

  switch (state.route) {
    case 'dashboard':
      renderDashboardView(contentEl);
      break;
    case 'billing':
      renderBillingView(contentEl, 'sales');
      break;
    case 'purchases':
      renderBillingView(contentEl, 'purchases');
      break;
    case 'inventory':
      renderInventoryView(contentEl);
      break;
    case 'customers':
      renderPartiesView(contentEl, 'customers');
      break;
    case 'suppliers':
      renderPartiesView(contentEl, 'suppliers');
      break;
    case 'payments':
      renderPaymentsView(contentEl);
      break;
    case 'expenses':
      renderExpensesView(contentEl);
      break;
    case 'incomes':
      renderIncomesView(contentEl);
      break;
    case 'accounting':
      renderAccountingView(contentEl);
      break;
    case 'gst':
      renderGstView(contentEl);
      break;
    case 'reports':
      renderReportsView(contentEl);
      break;
    case 'orders':
      renderOrdersView(contentEl);
      break;
    case 'delivery':
      renderDeliveryView(contentEl);
      break;
    case 'banking':
      renderBankingView(contentEl);
      break;
    case 'online_store':
      renderOnlineStoreView(contentEl);
      break;
    case 'employees':
      renderEmployeesView(contentEl);
      break;
    case 'settings':
      renderSettingsView(contentEl, (bizId) => {
        if (state.user) attachBusinessSubscription(state.user.uid, bizId);
      });
      break;
    default:
      renderDashboardView(contentEl);
  }
}

function renderSidebarInner(
  activeBiz: ReturnType<typeof getActiveBusiness>,
  allowed: Set<ModuleKey>,
  collapsed: boolean,
  isMobileDrawer: boolean
): string {
  const userName = state.user?.displayName || state.user?.email || 'Owner';
  const showCollapsed = collapsed && !isMobileDrawer;

  return `
    <!-- Brand Header -->
    <div class="h-16 px-3.5 flex items-center ${showCollapsed ? 'justify-center' : 'justify-between'} border-b border-black/[0.06] dark:border-white/[0.07] shrink-0">
      <button type="button" data-nav="dashboard" class="flex items-center gap-2.5 min-w-0 cursor-pointer text-left">
        <div class="w-8 h-8 rounded-[10px] bg-gradient-to-br from-[#0071E3] to-[#0055B3] text-white font-display font-bold text-[15px] flex items-center justify-center shrink-0 shadow-xs">K</div>
        ${
          showCollapsed
            ? ''
            : `
          <div class="min-w-0">
            <div class="font-display font-semibold text-[15px] text-[#1D1D1F] dark:text-[#F5F5F7] leading-none tracking-tight truncate">KhataFlow</div>
            <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6] truncate mt-1">${escapeHtml(activeBiz?.tradeName || activeBiz?.name || '')}</div>
          </div>
        `
        }
      </button>
      ${
        isMobileDrawer
          ? `<button type="button" data-close-mobile-nav class="w-8 h-8 rounded-full flex items-center justify-center text-[#6E6E73] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer" aria-label="Close navigation">
              ${icon('x', 'w-4 h-4')}
            </button>`
          : ''
      }
    </div>

    <!-- Navigation Groups -->
    <nav class="flex-1 overflow-y-auto ${showCollapsed ? 'px-2 py-3 space-y-3' : 'px-3 py-4 space-y-4'}">
      ${NAV_GROUPS.map((group) => {
        const visibleItems = group.items.filter((it) => allowed.has(it.key));
        if (visibleItems.length === 0) return '';
        const isGroupCollapsed = !showCollapsed && state.collapsedNavGroups.includes(group.id);
        return `
          <div>
            ${
              showCollapsed
                ? `<div class="h-px bg-black/[0.06] dark:bg-white/[0.07] mx-2 mb-2"></div>`
                : `
                <button
                  type="button"
                  data-toggle-group="${group.id}"
                  class="w-full px-2.5 mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.04em] text-[#86868B] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] transition-colors cursor-pointer"
                >
                  <span>${group.title}</span>
                  <span class="transition-transform duration-150 ${isGroupCollapsed ? '-rotate-90' : ''}">${icon('chevron_down', 'w-3 h-3')}</span>
                </button>
              `
            }
            ${
              isGroupCollapsed
                ? ''
                : `
              <div class="space-y-0.5">
                ${visibleItems
                  .map((it) => {
                    const active = it.subTab
                      ? state.route === it.key && state.subTab === it.subTab
                      : state.route === it.key && !(it.key === 'billing' && state.subTab === 'quotation');
                    return `
                      <button
                        type="button"
                        data-nav="${it.key}"
                        data-nav-sub="${it.subTab || ''}"
                        class="sidebar-collapsed-item relative w-full flex items-center ${
                          showCollapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-2.5 py-2'
                        } rounded-[10px] text-[13.5px] transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0071E3]/10 dark:bg-[#0A84FF]/18 text-[#0071E3] dark:text-[#0A84FF] font-semibold'
                            : 'text-[#515154] dark:text-[#C7C7CC] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-[#1D1D1F] dark:hover:text-white font-medium'
                        }"
                        ${showCollapsed ? `aria-label="${it.label}"` : ''}
                      >
                        ${icon(it.iconName, 'w-[17px] h-[17px]')}
                        ${showCollapsed ? `<span class="sidebar-tooltip">${it.label}</span>` : `<span class="truncate">${it.label}</span>`}
                      </button>
                    `;
                  })
                  .join('')}
              </div>
            `
            }
          </div>
        `;
      }).join('')}
    </nav>

    <!-- Bottom Account Strip -->
    <div class="p-3 border-t border-black/[0.06] dark:border-white/[0.07] shrink-0">
      ${
        showCollapsed
          ? `
        <div class="flex flex-col items-center gap-2">
          <button type="button" data-nav="settings" title="${escapeHtml(userName)}" class="w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold ${avatarTone(userName)} cursor-pointer">
            ${getInitials(userName)}
          </button>
        </div>
      `
          : `
        <div class="flex items-center justify-between gap-2 px-1.5 py-1">
          <button type="button" data-nav="settings" class="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group">
            <div class="w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${avatarTone(userName)}">
              ${getInitials(userName)}
            </div>
            <div class="min-w-0">
              <div class="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate group-hover:text-[#0071E3] dark:group-hover:text-[#0A84FF] transition-colors">${escapeHtml(userName)}</div>
              <div class="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6] truncate">FY ${escapeHtml(activeBiz?.financialYear || '')}</div>
            </div>
          </button>
          <button type="button" data-signout-btn title="Sign Out" class="p-2 rounded-lg text-[#6E6E73] hover:text-[#D93025] dark:hover:text-[#FF453A] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer" aria-label="Sign Out">
            ${icon('logout', 'w-4 h-4')}
          </button>
        </div>
      `
      }
    </div>
  `;
}

function renderApp(): void {
  const root = document.getElementById('app');
  if (!root) return;

  // 1. Public Online Storefront Mode (?store=businessId)
  if (state.publicStoreId) {
    renderPublicStorefront(root);
    return;
  }

  // 2. Auth Loading Splash
  if (!state.authReady) {
    root.innerHTML = `
      <div class="min-h-screen bg-[#F5F5F7] dark:bg-[#0B0C0E] flex items-center justify-center p-6">
        <div class="flex flex-col items-center gap-3.5 animate-fade-in">
          <div class="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#0071E3] to-[#0055B3] text-white font-display font-bold text-2xl flex items-center justify-center shadow-lg">K</div>
          <div class="text-[13px] font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Opening KhataFlow workspace...</div>
        </div>
      </div>
    `;
    return;
  }

  // 3. Signed Out -> Auth View
  if (!state.user) {
    renderAuthView(root);
    return;
  }

  // 4. Signed In but no Business yet -> Onboarding
  const activeBiz = getActiveBusiness();
  if (state.businesses.length === 0 || !activeBiz) {
    renderBusinessOnboarding(root, (bizId) => {
      if (state.user) attachBusinessSubscription(state.user.uid, bizId);
    });
    return;
  }

  // 5. Full Apple-Inspired Application Workspace Shell
  const allowed = getAllowedModules();
  const alerts = getAlerts();
  const currentMod = ALL_MODULES.find((m) => m.key === state.route);
  const pageTitle = state.route === 'billing' && state.subTab === 'quotation' ? 'Quotations' : currentMod?.label || 'Dashboard';
  const previewEmp = state.activeEmployeePreviewId
    ? state.data.employees.find((e) => e.id === state.activeEmployeePreviewId)
    : null;
  const userName = state.user.displayName || state.user.email || 'Owner';

  const desktopSidebarHtml = renderSidebarInner(activeBiz, allowed, state.sidebarCollapsed, false);
  const mobileSidebarHtml = renderSidebarInner(activeBiz, allowed, false, true);

  root.innerHTML = `
    <div class="min-h-screen bg-[#F5F5F7] dark:bg-[#0B0C0E] text-[#1D1D1F] dark:text-[#F5F5F7] flex">
      <!-- Desktop Apple Minimal Collapsible Sidebar -->
      <aside class="hidden lg:flex lg:flex-col ${
        state.sidebarCollapsed ? 'w-[72px]' : 'w-[252px]'
      } bg-white/95 dark:bg-[#141518] border-r border-black/[0.06] dark:border-white/[0.08] shrink-0 sticky top-0 h-screen transition-[width] duration-200 ease-out z-30">
        ${desktopSidebarHtml}
      </aside>

      <!-- Mobile Sidebar Drawer -->
      ${
        state.mobileMenuOpen
          ? `
        <div id="mobile-nav-backdrop" class="fixed inset-0 z-50 bg-black/40 dark:bg-black/60 backdrop-blur-xs lg:hidden flex">
          <aside class="animate-drawer-in w-[280px] max-w-[85vw] bg-white dark:bg-[#141518] h-full flex flex-col border-r border-black/[0.08] dark:border-white/[0.08] shadow-2xl">
            ${mobileSidebarHtml}
          </aside>
        </div>
      `
          : ''
      }

      <!-- Main Column -->
      <div class="flex-1 min-w-0 flex flex-col">
        <!-- Role Preview Banner -->
        ${
          previewEmp
            ? `
          <div class="bg-[#FF9F0A]/12 border-b border-[#FF9F0A]/25 px-4 py-2 flex items-center justify-between gap-3 text-xs">
            <span class="font-medium text-[#9A5B00] dark:text-[#FFD60A]">
              Previewing access as <strong>${escapeHtml(previewEmp.name)}</strong> (${escapeHtml(previewEmp.role)}) — ${previewEmp.permissions.length} modules enabled.
            </span>
            <button type="button" id="btn-exit-role-preview" class="px-2.5 py-1 rounded-lg bg-[#B26A00] text-white font-semibold hover:opacity-90 cursor-pointer shrink-0">Exit Preview</button>
          </div>
        `
            : ''
        }

        <!-- Fatal Error Boundary Banner -->
        ${
          state.fatalError
            ? `
          <div class="bg-[#FF453A]/10 border-b border-[#FF453A]/25 px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
            <span class="text-[#D93025] dark:text-[#FF453A] font-medium">${escapeHtml(state.fatalError)}</span>
            <button type="button" id="btn-dismiss-fatal" class="px-2.5 py-1 rounded-lg bg-[#D93025] text-white font-semibold cursor-pointer shrink-0">Dismiss</button>
          </div>
        `
            : ''
        }

        <!-- Apple Floating Glass Topbar -->
        <header class="h-16 apple-glass border-b border-black/[0.06] dark:border-white/[0.08] px-3 sm:px-5 lg:px-7 flex items-center justify-between gap-3 sticky top-0 z-30">
          <!-- Left: Sidebar Toggle & Title -->
          <div class="flex items-center gap-2.5 min-w-0">
            <button type="button" id="btn-open-mobile-nav" class="lg:hidden w-9 h-9 rounded-xl flex items-center justify-center text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer" aria-label="Open menu">
              ${icon('menu', 'w-5 h-5')}
            </button>
            <button type="button" id="btn-collapse-sidebar" class="hidden lg:inline-flex w-9 h-9 rounded-xl items-center justify-center text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer" title="${state.sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}" aria-label="Toggle sidebar">
              ${icon('sidebar_left', 'w-[18px] h-[18px]')}
            </button>
            <div class="hidden sm:block font-display font-semibold text-[15px] text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight truncate">
              ${escapeHtml(pageTitle)}
            </div>
          </div>

          <!-- Center: Spotlight Global Smart Search Trigger -->
          <div class="flex-1 max-w-md">
            <button
              type="button"
              id="btn-open-spotlight"
              class="w-full h-9 px-3 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.065] dark:hover:bg-white/[0.1] border border-black/[0.05] dark:border-white/[0.08] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
            >
              <span class="flex items-center gap-2 min-w-0 text-[13px] text-[#6E6E73] dark:text-[#A1A1A6]">
                ${icon('search', 'w-4 h-4 text-[#86868B]')}
                <span class="truncate">Search parties, products, invoices, reports...</span>
              </span>
              <kbd class="hidden md:inline-flex items-center px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-white/[0.08] border border-black/[0.08] dark:border-white/[0.1] text-[10.5px] font-medium text-[#6E6E73] dark:text-[#A1A1A6] shrink-0">⌘K</kbd>
            </button>
          </div>

          <!-- Right: Business Switcher, Quick Actions, Alerts, 3-Way Theme, Profile & Primary CTA -->
          <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
            ${
              state.businesses.length > 1
                ? `
              <select id="header-biz-switcher" aria-label="Switch Business" class="hidden xl:block apple-input text-xs font-medium px-2.5 py-1.5 max-w-[155px] truncate">
                ${state.businesses.map((b) => `<option value="${b.id}" ${b.id === activeBiz.id ? 'selected' : ''}>${escapeHtml(b.name)}</option>`).join('')}
              </select>
            `
                : ''
            }

            <!-- Quick Actions Menu (+) -->
            <div class="relative" data-popover-root>
              <button
                type="button"
                id="btn-toggle-quick-actions"
                class="w-9 h-9 rounded-xl flex items-center justify-center text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                title="Quick Create"
                aria-label="Quick actions"
              >
                ${icon('zap', 'w-[18px] h-[18px]')}
              </button>
              ${
                state.quickActionsOpen
                  ? `
                <div class="apple-popover animate-modal-in absolute right-0 mt-2 w-56 z-40 overflow-hidden p-1.5">
                  <div class="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">Quick Create</div>
                  ${
                    allowed.has('billing')
                      ? `
                    <button type="button" data-qa="sale" class="w-full px-2.5 py-2 rounded-lg text-left text-[13px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer">${icon('billing', 'w-4 h-4 text-[#0071E3] dark:text-[#0A84FF]')} Sale Invoice</button>
                    <button type="button" data-qa="quotation" class="w-full px-2.5 py-2 rounded-lg text-left text-[13px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer">${icon('file_text', 'w-4 h-4 text-[#6E6E73]')} New Quotation</button>
                  `
                      : ''
                  }
                  ${
                    allowed.has('purchases')
                      ? `<button type="button" data-qa="purchase" class="w-full px-2.5 py-2 rounded-lg text-left text-[13px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer">${icon('purchases', 'w-4 h-4 text-[#6E6E73]')} Purchase Bill</button>`
                      : ''
                  }
                  ${
                    allowed.has('payments')
                      ? `<button type="button" data-qa="payment_in" class="w-full px-2.5 py-2 rounded-lg text-left text-[13px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer">${icon('payments', 'w-4 h-4 text-[#1D8F4E] dark:text-[#32D74B]')} Receive Payment</button>`
                      : ''
                  }
                  <div class="my-1 h-px bg-black/[0.06] dark:bg-white/[0.07]"></div>
                  ${
                    allowed.has('inventory')
                      ? `<button type="button" data-qa="product" class="w-full px-2.5 py-2 rounded-lg text-left text-[13px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer">${icon('inventory', 'w-4 h-4 text-[#6E6E73]')} Add Product</button>`
                      : ''
                  }
                  ${
                    allowed.has('customers')
                      ? `<button type="button" data-qa="customer" class="w-full px-2.5 py-2 rounded-lg text-left text-[13px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer">${icon('user_plus', 'w-4 h-4 text-[#6E6E73]')} Add Customer</button>`
                      : ''
                  }
                  ${
                    allowed.has('expenses')
                      ? `<button type="button" data-qa="expense" class="w-full px-2.5 py-2 rounded-lg text-left text-[13px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer">${icon('expenses', 'w-4 h-4 text-[#D93025] dark:text-[#FF453A]')} Record Expense</button>`
                      : ''
                  }
                </div>
              `
                  : ''
              }
            </div>

            <!-- Alerts Bell -->
            <div class="relative" data-popover-root>
              <button type="button" id="btn-toggle-alerts" class="relative w-9 h-9 rounded-xl flex items-center justify-center text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer" aria-label="Notifications">
                ${icon('bell', 'w-[18px] h-[18px]')}
                ${
                  alerts.length > 0
                    ? `<span class="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#D93025] dark:bg-[#FF453A] ring-2 ring-white dark:ring-[#16171A]"></span>`
                    : ''
                }
              </button>
              ${
                state.notificationsOpen
                  ? `
                <div class="apple-popover animate-modal-in absolute right-0 mt-2 w-80 max-w-[92vw] z-40 overflow-hidden">
                  <div class="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
                    <span class="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">Alerts (${alerts.length})</span>
                    <button type="button" id="btn-close-alerts" class="text-xs text-[#6E6E73] hover:text-[#1D1D1F] dark:hover:text-white cursor-pointer">Done</button>
                  </div>
                  <div class="max-h-80 overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                    ${
                      alerts.length === 0
                        ? `<div class="p-6 text-center text-xs text-[#6E6E73] dark:text-[#A1A1A6]">All clear — no low stock, expiring batches, or overdue bills.</div>`
                        : alerts
                            .map(
                              (a) => `
                          <button type="button" data-alert-nav="${a.route}" class="w-full text-left px-4 py-3 hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors cursor-pointer block">
                            <div class="text-xs font-semibold ${a.tone === 'red' ? 'text-[#D93025] dark:text-[#FF453A]' : 'text-[#B26A00] dark:text-[#FFD60A]'}">${escapeHtml(a.title)}</div>
                            <div class="text-xs text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">${escapeHtml(a.detail)}</div>
                          </button>
                        `
                            )
                            .join('')
                    }
                  </div>
                </div>
              `
                  : ''
              }
            </div>

            <!-- 3-Way Theme Switcher (Desktop: Auto / Light / Dark) -->
            <div class="hidden md:inline-flex items-center p-0.5 rounded-xl bg-black/[0.045] dark:bg-white/[0.07] border border-black/[0.04] dark:border-white/[0.06]" role="group" aria-label="Appearance mode">
              <button type="button" data-theme-pref="system" title="System Auto" class="w-7 h-7 rounded-[9px] flex items-center justify-center transition-all cursor-pointer ${
                state.themePreference === 'system'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-white shadow-xs'
                  : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
              }">${icon('monitor', 'w-3.5 h-3.5')}</button>
              <button type="button" data-theme-pref="light" title="Light Mode" class="w-7 h-7 rounded-[9px] flex items-center justify-center transition-all cursor-pointer ${
                state.themePreference === 'light'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-white shadow-xs'
                  : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
              }">${icon('sun', 'w-3.5 h-3.5')}</button>
              <button type="button" data-theme-pref="dark" title="Dark Mode" class="w-7 h-7 rounded-[9px] flex items-center justify-center transition-all cursor-pointer ${
                state.themePreference === 'dark'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-white shadow-xs'
                  : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
              }">${icon('moon', 'w-3.5 h-3.5')}</button>
            </div>

            <!-- Primary Sale CTA -->
            ${
              allowed.has('billing')
                ? `
              <button type="button" id="btn-quick-invoice" class="hidden sm:inline-flex items-center gap-1.5 apple-btn-primary px-3.5 py-2 text-[12.5px] whitespace-nowrap cursor-pointer">
                ${icon('plus', 'w-4 h-4')}
                <span>Sale Invoice</span>
              </button>
            `
                : ''
            }

            <!-- User Profile Popover -->
            <div class="relative" data-popover-root>
              <button
                type="button"
                id="btn-toggle-profile"
                class="w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold ${avatarTone(userName)} ring-1 ring-black/10 dark:ring-white/15 cursor-pointer"
                aria-label="User profile menu"
              >
                ${getInitials(userName)}
              </button>
              ${
                state.profileMenuOpen
                  ? `
                <div class="apple-popover animate-modal-in absolute right-0 mt-2 w-64 z-40 overflow-hidden">
                  <div class="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08]">
                    <div class="text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">${escapeHtml(userName)}</div>
                    <div class="text-[11.5px] text-[#6E6E73] dark:text-[#A1A1A6] truncate">${escapeHtml(state.user.email || '')}</div>
                    <div class="text-[11px] text-[#0071E3] dark:text-[#0A84FF] font-medium mt-1 truncate">${escapeHtml(activeBiz.name)} · FY ${escapeHtml(activeBiz.financialYear)}</div>
                  </div>
                  <div class="p-2 border-b border-black/[0.06] dark:border-white/[0.08]">
                    <div class="px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#86868B]">Appearance</div>
                    <div class="grid grid-cols-3 gap-1">
                      ${(['system', 'light', 'dark'] as ThemePreference[])
                        .map(
                          (pref) => `
                        <button type="button" data-theme-pref="${pref}" class="px-2 py-1.5 rounded-lg text-[11.5px] font-medium capitalize cursor-pointer transition-colors ${
                          state.themePreference === pref
                            ? 'bg-[#0071E3] text-white'
                            : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.08] dark:hover:bg-white/[0.1]'
                        }">${pref === 'system' ? 'Auto' : pref}</button>
                      `
                        )
                        .join('')}
                    </div>
                  </div>
                  <div class="p-1.5 space-y-0.5">
                    <button type="button" data-nav="settings" class="w-full px-2.5 py-2 rounded-lg text-left text-[13px] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2 cursor-pointer">
                      ${icon('settings', 'w-4 h-4 text-[#6E6E73]')} Business Settings
                    </button>
                    <button type="button" data-signout-btn class="w-full px-2.5 py-2 rounded-lg text-left text-[13px] text-[#D93025] dark:text-[#FF453A] hover:bg-[#FF453A]/10 flex items-center gap-2 cursor-pointer">
                      ${icon('logout', 'w-4 h-4')} Sign Out
                    </button>
                  </div>
                </div>
              `
                  : ''
              }
            </div>
          </div>
        </header>

        <!-- Active View Container -->
        <main id="view-content" class="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto pb-mobile-nav"></main>
      </div>

      <!-- Hybrid Mobile Bottom Navigation Bar -->
      <nav class="lg:hidden fixed bottom-0 inset-x-0 z-40 apple-glass border-t border-black/[0.08] dark:border-white/[0.08] px-2 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom,0px))]" aria-label="Mobile Navigation">
        <div class="grid grid-cols-5 gap-1 max-w-lg mx-auto">
          ${[
            { key: 'dashboard' as ModuleKey, label: 'Home', iconName: 'dashboard' },
            { key: 'billing' as ModuleKey, label: 'Billing', iconName: 'billing' },
            { key: 'inventory' as ModuleKey, label: 'Stock', iconName: 'inventory' },
            { key: 'customers' as ModuleKey, label: 'Parties', iconName: 'customers' },
          ]
            .map((tab) => {
              const isAct = state.route === tab.key || (tab.key === 'customers' && state.route === 'suppliers');
              return `
                <button
                  type="button"
                  data-nav="${tab.key}"
                  class="flex flex-col items-center justify-center py-1 rounded-xl transition-colors cursor-pointer ${
                    isAct
                      ? 'text-[#0071E3] dark:text-[#0A84FF]'
                      : 'text-[#6E6E73] dark:text-[#A1A1A6]'
                  }"
                >
                  ${icon(tab.iconName, 'w-5 h-5')}
                  <span class="text-[10px] font-medium mt-0.5">${tab.label}</span>
                </button>
              `;
            })
            .join('')}
          <button
            type="button"
            id="btn-mobile-bottom-more"
            class="flex flex-col items-center justify-center py-1 rounded-xl text-[#6E6E73] dark:text-[#A1A1A6] cursor-pointer"
          >
            ${icon('menu', 'w-5 h-5')}
            <span class="text-[10px] font-medium mt-0.5">More</span>
          </button>
        </div>
      </nav>
    </div>
  `;

  // ==================== WIRE SHELL INTERACTIONS ====================

  root.querySelectorAll<HTMLElement>('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.nav as ModuleKey;
      const sub = btn.dataset.navSub || '';
      navigate(target, sub);
    });
  });

  root.querySelectorAll<HTMLElement>('[data-toggle-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const gid = btn.dataset.toggleGroup || '';
      const next = state.collapsedNavGroups.includes(gid)
        ? state.collapsedNavGroups.filter((g) => g !== gid)
        : [...state.collapsedNavGroups, gid];
      setState({ collapsedNavGroups: next });
    });
  });

  root.querySelector('#btn-collapse-sidebar')?.addEventListener('click', () => {
    setState({ sidebarCollapsed: !state.sidebarCollapsed });
  });

  root.querySelector('#btn-open-mobile-nav')?.addEventListener('click', () => {
    setState({ mobileMenuOpen: true });
  });
  root.querySelector('#btn-mobile-bottom-more')?.addEventListener('click', () => {
    setState({ mobileMenuOpen: true });
  });
  root.querySelectorAll('[data-close-mobile-nav]').forEach((btn) => {
    btn.addEventListener('click', () => setState({ mobileMenuOpen: false }));
  });
  root.querySelector('#mobile-nav-backdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) setState({ mobileMenuOpen: false });
  });

  root.querySelectorAll('[data-signout-btn]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      stopBusinessSubscription();
      await signOut(auth);
    });
  });

  root.querySelector('#btn-exit-role-preview')?.addEventListener('click', () => {
    setState({ activeEmployeePreviewId: null });
    showToast('Returned to full Owner access.', 'info');
  });

  root.querySelector('#btn-dismiss-fatal')?.addEventListener('click', () => {
    setState({ fatalError: null });
  });

  root.querySelector('#btn-open-spotlight')?.addEventListener('click', () => {
    openSpotlight();
  });

  root.querySelectorAll<HTMLElement>('[data-theme-pref]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pref = btn.dataset.themePref as ThemePreference;
      setThemePref(pref);
    });
  });

  root.querySelector('#btn-toggle-quick-actions')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setState({
      quickActionsOpen: !state.quickActionsOpen,
      notificationsOpen: false,
      profileMenuOpen: false,
    });
  });

  root.querySelectorAll<HTMLElement>('[data-qa]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qa = btn.dataset.qa;
      setState({ quickActionsOpen: false });
      if (qa === 'sale') openInvoiceBuilderModal('sale_gst');
      else if (qa === 'quotation') openInvoiceBuilderModal('quotation');
      else if (qa === 'purchase') openInvoiceBuilderModal('purchase');
      else if (qa === 'payment_in') openRecordPaymentModal('payment_in');
      else if (qa === 'product') openQuickProductSubModal('', () => showToast('Product added to catalog.'));
      else if (qa === 'customer') openQuickPartySubModal('customer', '', () => showToast('Customer added to directory.'));
      else if (qa === 'expense') openExpenseModal();
    });
  });

  root.querySelector('#btn-toggle-alerts')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setState({
      notificationsOpen: !state.notificationsOpen,
      quickActionsOpen: false,
      profileMenuOpen: false,
    });
  });
  root.querySelector('#btn-close-alerts')?.addEventListener('click', () => {
    setState({ notificationsOpen: false });
  });
  root.querySelectorAll('[data-alert-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigate((btn as HTMLElement).dataset.alertNav as ModuleKey);
    });
  });

  root.querySelector('#btn-toggle-profile')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setState({
      profileMenuOpen: !state.profileMenuOpen,
      notificationsOpen: false,
      quickActionsOpen: false,
    });
  });

  root.querySelector('#btn-quick-invoice')?.addEventListener('click', () => {
    openInvoiceBuilderModal('sale_gst');
  });

  root.querySelector('#header-biz-switcher')?.addEventListener('change', async (e) => {
    const bizId = (e.target as HTMLSelectElement).value;
    if (state.user && bizId) {
      await updateUserProfile(state.user.uid, { activeBusinessId: bizId }).catch(() => {});
      attachBusinessSubscription(state.user.uid, bizId);
      showToast('Switched business workspace.');
    }
  });

  // Render active route content
  const viewContainer = root.querySelector('#view-content') as HTMLElement;
  renderActiveRoute(viewContainer);
}

// ==================== BOOTSTRAP ====================

async function bootstrap(): Promise<void> {
  applyThemeClass(state.theme);
  initSystemThemeWatcher();
  subscribe(renderApp);
  renderApp();

  // Global Spotlight Shortcut (Cmd/Ctrl + K)
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSpotlight();
    }
  });

  // Close floating popovers when clicking outside
  document.addEventListener('click', (e) => {
    if (!state.notificationsOpen && !state.quickActionsOpen && !state.profileMenuOpen) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('[data-popover-root]')) return;
    setState({ notificationsOpen: false, quickActionsOpen: false, profileMenuOpen: false });
  });

  // Global uncaught promise/error safeguard
  window.addEventListener('unhandledrejection', (ev) => {
    const msg = ev.reason instanceof Error ? ev.reason.message : String(ev.reason || 'Unexpected error');
    console.error('[KhataFlow Unhandled Rejection]', ev.reason);
    if (!state.fatalError) {
      showToast(msg.slice(0, 140), 'error');
    }
  });

  // Handle Public Storefront URL (?store=businessId)
  if (state.publicStoreId) {
    try {
      const storeData = await loadPublicStore(state.publicStoreId);
      setState({ publicStoreData: storeData, publicStoreLoading: false });
    } catch {
      setState({ publicStoreData: null, publicStoreLoading: false });
    }
    return;
  }

  // Verify Firestore connectivity in background
  testConnection();

  onAuthStateChanged(auth, async (user) => {
    stopBusinessSubscription();
    if (!user) {
      setState({
        authReady: true,
        user: null,
        profile: null,
        businesses: [],
        activeBusinessId: null,
        data: emptyBusinessData(),
        dataLoading: false,
      });
      return;
    }

    try {
      const [profile, businesses] = await Promise.all([
        ensureUserProfile(user),
        loadUserBusinesses(user.uid),
      ]);

      const hasExplicitLocalPref = Boolean(localStorage.getItem('khataflow_theme_pref'));
      const chosenBizId =
        businesses.find((b) => b.id === profile.activeBusinessId)?.id ||
        businesses[0]?.id ||
        null;

      setState({
        authReady: true,
        user,
        profile,
        businesses,
        activeBusinessId: chosenBizId,
        ...(hasExplicitLocalPref ? {} : profile.theme ? { themePreference: profile.theme } : {}),
        fatalError: null,
      });

      if (chosenBizId) {
        attachBusinessSubscription(user.uid, chosenBizId);
      }
    } catch (err) {
      setState({
        authReady: true,
        user,
        fatalError: err instanceof Error ? err.message : 'Failed to load business workspace.',
      });
    }
  });
}

bootstrap();
