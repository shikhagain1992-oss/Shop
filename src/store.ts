import { User } from 'firebase/auth';
import {
  ALL_MODULES,
  Business,
  BusinessData,
  Employee,
  ModuleKey,
  PublicStore,
  ThemeMode,
  UserProfile,
} from './types';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface ToastItem {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}

export interface AppState {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  businesses: Business[];
  activeBusinessId: string | null;
  dataLoading: boolean;
  data: BusinessData;
  route: ModuleKey;
  subTab: string;
  searchQuery: string;
  themePreference: ThemePreference;
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  collapsedNavGroups: string[];
  mobileMenuOpen: boolean;
  notificationsOpen: boolean;
  quickActionsOpen: boolean;
  profileMenuOpen: boolean;
  globalSearchOpen: boolean;
  activeEmployeePreviewId: string | null;
  publicStoreId: string | null;
  publicStoreData: PublicStore | null;
  publicStoreLoading: boolean;
  fatalError: string | null;
}

export function emptyBusinessData(): BusinessData {
  return {
    categories: [],
    products: [],
    parties: [],
    invoices: [],
    payments: [],
    expenses: [],
    incomes: [],
    stockTransactions: [],
    accounts: [],
    bankTransactions: [],
    ledgerEntries: [],
    employees: [],
    onlineOrders: [],
    backups: [],
  };
}

const urlParams = new URLSearchParams(window.location.search);
const storeParam = urlParams.get('store');

export function resolveSystemTheme(): ThemeMode {
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function resolveTheme(pref: ThemePreference): ThemeMode {
  return pref === 'system' ? resolveSystemTheme() : pref;
}

const storedPref = localStorage.getItem('khataflow_theme_pref') as ThemePreference | null;
const legacyTheme = localStorage.getItem('khataflow_theme') as ThemeMode | null;
const initialThemePref: ThemePreference =
  storedPref === 'system' || storedPref === 'light' || storedPref === 'dark'
    ? storedPref
    : legacyTheme === 'light' || legacyTheme === 'dark'
    ? legacyTheme
    : 'system';

const savedSidebarCollapsed = localStorage.getItem('khataflow_sidebar_collapsed') === '1';

export const state: AppState = {
  authReady: false,
  user: null,
  profile: null,
  businesses: [],
  activeBusinessId: null,
  dataLoading: false,
  data: emptyBusinessData(),
  route: 'dashboard',
  subTab: '',
  searchQuery: '',
  themePreference: initialThemePref,
  theme: resolveTheme(initialThemePref),
  sidebarCollapsed: savedSidebarCollapsed,
  collapsedNavGroups: [],
  mobileMenuOpen: false,
  notificationsOpen: false,
  quickActionsOpen: false,
  profileMenuOpen: false,
  globalSearchOpen: false,
  activeEmployeePreviewId: null,
  publicStoreId: storeParam,
  publicStoreData: null,
  publicStoreLoading: Boolean(storeParam),
  fatalError: null,
};

type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let scheduled = false;
export function notify(): void {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    listeners.forEach((fn) => fn());
  });
}

export function setState(patch: Partial<AppState>): void {
  Object.assign(state, patch);
  if (patch.themePreference !== undefined) {
    localStorage.setItem('khataflow_theme_pref', patch.themePreference);
    const resolved = resolveTheme(patch.themePreference);
    state.theme = resolved;
    localStorage.setItem('khataflow_theme', resolved);
    applyThemeClass(resolved);
  } else if (patch.theme !== undefined) {
    localStorage.setItem('khataflow_theme', patch.theme);
    applyThemeClass(patch.theme);
  }
  if (patch.sidebarCollapsed !== undefined) {
    localStorage.setItem('khataflow_sidebar_collapsed', patch.sidebarCollapsed ? '1' : '0');
  }
  notify();
}

export function applyThemeClass(theme: ThemeMode): void {
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
}

export function initSystemThemeWatcher(): void {
  if (!window.matchMedia) return;
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => {
    if (state.themePreference === 'system') {
      const resolved = resolveSystemTheme();
      state.theme = resolved;
      applyThemeClass(resolved);
      notify();
    }
  };
  if (mq.addEventListener) {
    mq.addEventListener('change', onChange);
  }
}

export function getActiveBusiness(): Business | null {
  return state.businesses.find((b) => b.id === state.activeBusinessId) || null;
}

export function getAllowedModules(): Set<ModuleKey> {
  if (!state.activeEmployeePreviewId) {
    return new Set(ALL_MODULES.map((m) => m.key));
  }
  const emp: Employee | undefined = state.data.employees.find((e) => e.id === state.activeEmployeePreviewId);
  if (!emp || emp.role === 'owner') {
    return new Set(ALL_MODULES.map((m) => m.key));
  }
  return new Set(emp.permissions);
}

export function navigate(route: ModuleKey, subTab = ''): void {
  const allowed = getAllowedModules();
  if (!allowed.has(route)) {
    showToast('Access restricted for the active employee role.', 'error');
    return;
  }
  setState({
    route,
    subTab,
    mobileMenuOpen: false,
    notificationsOpen: false,
    quickActionsOpen: false,
    profileMenuOpen: false,
    globalSearchOpen: false,
  });
}

// Apple-style Floating Toast Manager (DOM-managed without re-rendering whole app)
export function showToast(message: string, type: 'success' | 'error' | 'info' = 'success'): void {
  let host = document.getElementById('toast-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toast-host';
    host.className = 'fixed bottom-20 lg:bottom-5 right-4 z-[95] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0';
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  const dotColor =
    type === 'error'
      ? 'bg-[#FF453A]'
      : type === 'info'
      ? 'bg-[#0071E3] dark:bg-[#0A84FF]'
      : 'bg-[#1D8F4E] dark:bg-[#32D74B]';
  el.className =
    'pointer-events-auto px-4 py-3 rounded-2xl shadow-xl border border-black/10 dark:border-white/12 bg-white/95 dark:bg-[#1C1D21]/95 backdrop-blur-xl text-[#1D1D1F] dark:text-[#F5F5F7] text-[13px] font-medium flex items-center justify-between gap-3 transition-all duration-200 animate-modal-in';
  const left = document.createElement('div');
  left.className = 'flex items-center gap-2.5 min-w-0';
  const dot = document.createElement('span');
  dot.className = `w-2 h-2 rounded-full shrink-0 ${dotColor}`;
  const span = document.createElement('span');
  span.className = 'truncate';
  span.textContent = message;
  left.appendChild(dot);
  left.appendChild(span);

  const btn = document.createElement('button');
  btn.className = 'text-[#86868B] hover:text-[#1D1D1F] dark:hover:text-white text-base leading-none px-1 cursor-pointer shrink-0';
  btn.setAttribute('aria-label', 'Dismiss notification');
  btn.textContent = '×';
  btn.onclick = () => el.remove();
  el.appendChild(left);
  el.appendChild(btn);
  host.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 200);
  }, 4200);
}

// Primary Modal Host Manager (Apple Floating Sheet with focus & Escape handling)
export function openModal(title: string, bodyHtml: string, onMount?: (container: HTMLElement) => void, maxWidth = 'max-w-2xl'): void {
  closeModal();
  const overlay = document.createElement('div');
  overlay.id = 'app-modal-overlay';
  overlay.className =
    'fixed inset-0 z-[70] bg-black/45 dark:bg-black/65 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto';
  overlay.innerHTML = `
    <div class="animate-modal-in bg-white dark:bg-[#16171A] border border-black/8 dark:border-white/10 rounded-2xl shadow-2xl w-full ${maxWidth} max-h-[92vh] flex flex-col overflow-hidden my-auto" role="dialog" aria-modal="true">
      <div class="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-black/8 dark:border-white/8 shrink-0 bg-white/80 dark:bg-[#16171A]/80 backdrop-blur-md">
        <h3 class="font-display font-semibold text-base sm:text-[17px] text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight truncate pr-4"></h3>
        <button type="button" data-close-modal class="w-8 h-8 rounded-full flex items-center justify-center text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#A1A1A6] dark:hover:text-white bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] transition-colors shrink-0 cursor-pointer" aria-label="Close modal">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div id="app-modal-body" class="p-5 sm:p-6 overflow-y-auto flex-1"></div>
    </div>
  `;
  const heading = overlay.querySelector('h3');
  if (heading) heading.textContent = title;
  const body = overlay.querySelector('#app-modal-body') as HTMLElement;
  body.innerHTML = bodyHtml;

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || (e.target as HTMLElement).closest('[data-close-modal]')) {
      closeModal();
    }
  });

  const onEsc = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      // Do not close primary modal if a sub-modal is open above it
      if (document.getElementById('app-submodal-overlay')) return;
      closeModal();
      document.removeEventListener('keydown', onEsc);
    }
  };
  document.addEventListener('keydown', onEsc);
  (overlay as HTMLElement & { _escHandler?: (e: KeyboardEvent) => void })._escHandler = onEsc;

  document.body.appendChild(overlay);
  if (onMount) onMount(body);
}

export function closeModal(): void {
  const overlay = document.getElementById('app-modal-overlay') as (HTMLElement & { _escHandler?: (e: KeyboardEvent) => void }) | null;
  if (overlay) {
    if (overlay._escHandler) document.removeEventListener('keydown', overlay._escHandler);
    overlay.remove();
  }
}

// Nested Sub-Modal Host (z-[80]) — enables inline "+ Create New Customer" / "+ Quick Add Product" without leaving Invoice Builder!
export function openSubModal(title: string, bodyHtml: string, onMount?: (container: HTMLElement) => void, maxWidth = 'max-w-lg'): void {
  closeSubModal();
  const overlay = document.createElement('div');
  overlay.id = 'app-submodal-overlay';
  overlay.className =
    'fixed inset-0 z-[80] bg-black/50 dark:bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto';
  overlay.innerHTML = `
    <div class="animate-modal-in bg-white dark:bg-[#1C1D21] border border-black/10 dark:border-white/12 rounded-2xl shadow-2xl w-full ${maxWidth} max-h-[88vh] flex flex-col overflow-hidden my-auto" role="dialog" aria-modal="true">
      <div class="flex items-center justify-between px-5 py-3.5 border-b border-black/8 dark:border-white/8 shrink-0">
        <h3 class="font-display font-semibold text-[15px] text-[#1D1D1F] dark:text-[#F5F5F7] truncate pr-4"></h3>
        <button type="button" data-close-submodal class="w-8 h-8 rounded-full flex items-center justify-center text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#A1A1A6] dark:hover:text-white bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] transition-colors shrink-0 cursor-pointer" aria-label="Close dialog">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div id="app-submodal-body" class="p-5 overflow-y-auto flex-1"></div>
    </div>
  `;
  const heading = overlay.querySelector('h3');
  if (heading) heading.textContent = title;
  const body = overlay.querySelector('#app-submodal-body') as HTMLElement;
  body.innerHTML = bodyHtml;

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || (e.target as HTMLElement).closest('[data-close-submodal]')) {
      closeSubModal();
    }
  });

  const onEsc = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      closeSubModal();
      document.removeEventListener('keydown', onEsc);
    }
  };
  document.addEventListener('keydown', onEsc);
  (overlay as HTMLElement & { _escHandler?: (e: KeyboardEvent) => void })._escHandler = onEsc;

  document.body.appendChild(overlay);
  if (onMount) onMount(body);
}

export function closeSubModal(): void {
  const overlay = document.getElementById('app-submodal-overlay') as (HTMLElement & { _escHandler?: (e: KeyboardEvent) => void }) | null;
  if (overlay) {
    if (overlay._escHandler) document.removeEventListener('keydown', overlay._escHandler);
    overlay.remove();
  }
}

export function openConfirmModal(title: string, message: string, confirmLabel: string, onConfirm: () => Promise<void> | void, danger = true): void {
  openModal(
    title,
    `
      <p class="text-[14px] text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed mb-6">${message}</p>
      <div class="flex items-center justify-end gap-2.5">
        <button type="button" data-close-modal class="apple-btn-secondary px-4 py-2 text-[13px] whitespace-nowrap cursor-pointer">Cancel</button>
        <button type="button" id="confirm-modal-btn" class="px-4 py-2 text-[13px] font-semibold rounded-[10px] text-white whitespace-nowrap cursor-pointer transition-colors ${
          danger ? 'bg-[#D93025] hover:bg-[#B8251B] dark:bg-[#FF453A] dark:hover:bg-[#FF2D20]' : 'bg-[#0071E3] hover:bg-[#0077ED]'
        }">${confirmLabel}</button>
      </div>
    `,
    (el) => {
      const btn = el.querySelector('#confirm-modal-btn') as HTMLButtonElement;
      btn.onclick = async () => {
        btn.disabled = true;
        btn.textContent = 'Processing...';
        try {
          await onConfirm();
          closeModal();
        } catch (err) {
          btn.disabled = false;
          btn.textContent = confirmLabel;
          showToast(err instanceof Error ? err.message : 'Action failed', 'error');
        }
      };
    },
    'max-w-md'
  );
}
