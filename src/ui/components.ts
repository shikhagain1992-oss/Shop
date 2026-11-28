import { escapeHtml } from '../utils/format';
import { icon } from './icons';

/** Safely highlights matching substring inside escaped HTML text */
export function highlightMatch(text: string, query: string): string {
  const safe = escapeHtml(text || '');
  const q = (query || '').trim();
  if (!q) return safe;
  const escapedQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  try {
    const regex = new RegExp(`(${escapedQ})`, 'ig');
    return safe.replace(regex, '<mark class="search-hl">$1</mark>');
  } catch {
    return safe;
  }
}

export function getInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_TONES = [
  'bg-[#0071E3]/12 text-[#0071E3] dark:bg-[#0A84FF]/20 dark:text-[#64B5FF]',
  'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  'bg-indigo-500/12 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300',
  'bg-amber-500/12 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
  'bg-rose-500/12 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  'bg-cyan-500/12 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300',
];

export function avatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

export function renderStatusText(label: string, tone: 'green' | 'amber' | 'red' | 'blue' | 'muted'): string {
  const dot =
    tone === 'green'
      ? 'bg-[#1D8F4E] dark:bg-[#32D74B]'
      : tone === 'amber'
      ? 'bg-[#C97A00] dark:bg-[#FFD60A]'
      : tone === 'red'
      ? 'bg-[#D93025] dark:bg-[#FF453A]'
      : tone === 'blue'
      ? 'bg-[#0071E3] dark:bg-[#0A84FF]'
      : 'bg-[#86868B]';
  const text =
    tone === 'green'
      ? 'text-[#1D8F4E] dark:text-[#32D74B]'
      : tone === 'amber'
      ? 'text-[#B26A00] dark:text-[#FFD60A]'
      : tone === 'red'
      ? 'text-[#D93025] dark:text-[#FF453A]'
      : tone === 'blue'
      ? 'text-[#0071E3] dark:text-[#0A84FF]'
      : 'text-[#6E6E73] dark:text-[#A1A1A6]';
  return `<span class="inline-flex items-center gap-1.5 text-xs font-medium ${text}"><span class="w-1.5 h-1.5 rounded-full ${dot}"></span>${escapeHtml(label)}</span>`;
}

export function renderEmptyState(
  iconName: string,
  title: string,
  description: string,
  actionHtml = ''
): string {
  return `
    <div class="py-12 px-6 text-center flex flex-col items-center justify-center">
      <div class="w-12 h-12 rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] text-[#6E6E73] dark:text-[#A1A1A6] flex items-center justify-center mb-3.5">
        ${icon(iconName, 'w-5 h-5')}
      </div>
      <h4 class="font-display font-semibold text-[15px] text-[#1D1D1F] dark:text-[#F5F5F7]">${escapeHtml(title)}</h4>
      <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-1 max-w-sm">${escapeHtml(description)}</p>
      ${actionHtml ? `<div class="mt-4">${actionHtml}</div>` : ''}
    </div>
  `;
}

export function renderPaginationBar(
  totalItems: number,
  page: number,
  pageSize: number,
  prefix: string
): string {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  return `
    <div class="px-4 py-3 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
      <div>Showing <span class="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">${start}–${end}</span> of <span class="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">${totalItems}</span></div>
      <div class="flex items-center gap-2">
        <select id="${prefix}-pagesize" aria-label="Rows per page" class="px-2 py-1 rounded-lg border border-black/10 dark:border-white/12 bg-white dark:bg-[#1C1D21] text-xs text-[#1D1D1F] dark:text-[#F5F5F7] cursor-pointer">
          ${[10, 20, 50, 100]
            .map((n) => `<option value="${n}" ${n === pageSize ? 'selected' : ''}>${n} / page</option>`)
            .join('')}
        </select>
        <div class="flex items-center gap-1">
          <button type="button" id="${prefix}-prev" ${safePage <= 1 ? 'disabled' : ''} class="px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/12 bg-white dark:bg-[#1C1D21] text-[#1D1D1F] dark:text-[#F5F5F7] disabled:opacity-40 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer disabled:cursor-not-allowed transition-colors" aria-label="Previous page">
            ${icon('chevron_left', 'w-3.5 h-3.5')}
          </button>
          <span class="px-2.5 font-medium text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">${safePage} / ${totalPages}</span>
          <button type="button" id="${prefix}-next" ${safePage >= totalPages ? 'disabled' : ''} class="px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/12 bg-white dark:bg-[#1C1D21] text-[#1D1D1F] dark:text-[#F5F5F7] disabled:opacity-40 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer disabled:cursor-not-allowed transition-colors" aria-label="Next page">
            ${icon('chevron_right', 'w-3.5 h-3.5')}
          </button>
        </div>
      </div>
    </div>
  `;
}

export function renderSkeletonMetrics(count = 4): string {
  return `
    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      ${Array.from({ length: count })
        .map(
          () => `
        <div class="apple-card p-5 space-y-3">
          <div class="apple-skeleton h-3 w-24"></div>
          <div class="apple-skeleton h-7 w-36"></div>
          <div class="apple-skeleton h-3 w-28"></div>
        </div>
      `
        )
        .join('')}
    </div>
  `;
}
