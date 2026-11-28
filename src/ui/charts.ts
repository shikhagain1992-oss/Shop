import { escapeHtml, formatCompactINR, formatINR } from '../utils/format';

export interface SeriesPoint {
  label: string;
  values: number[];
}

export interface SeriesConfig {
  name: string;
  color: string;
}

/** Smooth cubic-bezier SVG path through coordinates */
function smoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

/**
 * Interactive Apple-inspired SVG Area / Line Chart with hover crosshair, floating tooltip, and clickable series legend.
 */
export function mountInteractiveLineChart(
  container: HTMLElement,
  points: SeriesPoint[],
  series: SeriesConfig[],
  height = 250
): void {
  const hidden = new Set<number>();

  const render = () => {
    const W = 680;
    const H = height;
    const padL = 58;
    const padR = 18;
    const padT = 18;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const visibleSeries = series.map((s, i) => ({ ...s, idx: i })).filter((s) => !hidden.has(s.idx));
    const allVals: number[] = [0];
    for (const pt of points) {
      for (const s of visibleSeries) {
        allVals.push(pt.values[s.idx] || 0);
      }
    }
    const maxVal = Math.max(100, ...allVals) * 1.12;
    const minVal = Math.min(0, ...allVals);
    const span = Math.max(1, maxVal - minVal);

    const xAt = (i: number) =>
      points.length <= 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
    const yAt = (v: number) => padT + plotH - ((v - minVal) / span) * plotH;
    const baselineY = yAt(0);

    const gridSteps = 4;
    const gridLines = Array.from({ length: gridSteps + 1 }, (_, i) => {
      const val = minVal + (span * i) / gridSteps;
      const y = yAt(val);
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-opacity="0.08" stroke-dasharray="${i === 0 ? '' : '3 3'}" />
        <text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="currentColor" fill-opacity="0.52" font-size="10.5" font-weight="500">${escapeHtml(formatCompactINR(val))}</text>
      `;
    }).join('');

    const defs = visibleSeries
      .map(
        (s) => `
        <linearGradient id="kf-area-${s.idx}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${s.color}" stop-opacity="0.22" />
          <stop offset="100%" stop-color="${s.color}" stop-opacity="0.01" />
        </linearGradient>
      `
      )
      .join('');

    const paths = visibleSeries
      .map((s) => {
        const coords = points.map((pt, i) => ({ x: xAt(i), y: yAt(pt.values[s.idx] || 0) }));
        const lineD = smoothPath(coords);
        const areaD =
          coords.length > 0
            ? `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
            : '';
        return `
          <path d="${areaD}" fill="url(#kf-area-${s.idx})" />
          <path d="${lineD}" fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
          ${coords
            .map(
              (c, i) =>
                `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.5" fill="var(--apple-surface)" stroke="${s.color}" stroke-width="2.2" data-dot="${i}" class="transition-all" />`
            )
            .join('')}
        `;
      })
      .join('');

    const xLabels = points
      .map((pt, i) => {
        const step = points.length > 8 ? 2 : 1;
        if (i % step !== 0 && i !== points.length - 1) return '';
        return `<text x="${xAt(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="currentColor" fill-opacity="0.55" font-size="10.5" font-weight="500">${escapeHtml(pt.label)}</text>`;
      })
      .join('');

    const hitCols = points
      .map((_, i) => {
        const colW = points.length <= 1 ? plotW : plotW / points.length;
        const x = Math.max(padL, xAt(i) - colW / 2);
        return `<rect x="${x.toFixed(1)}" y="${padT}" width="${colW.toFixed(1)}" height="${plotH}" fill="transparent" data-hover-idx="${i}" class="cursor-crosshair" />`;
      })
      .join('');

    container.innerHTML = `
      <div class="relative">
        <div class="flex flex-wrap items-center gap-3 mb-3">
          ${series
            .map((s, i) => {
              const isOff = hidden.has(i);
              return `
                <button type="button" data-toggle-series="${i}" class="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-lg transition-all cursor-pointer ${
                  isOff
                    ? 'opacity-40 line-through text-[#6E6E73] dark:text-[#A1A1A6]'
                    : 'text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                }">
                  <span class="w-2.5 h-2.5 rounded-full" style="background:${s.color}"></span>
                  <span>${escapeHtml(s.name)}</span>
                </button>
              `;
            })
            .join('')}
        </div>
        <div class="relative select-none">
          <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto text-[#1D1D1F] dark:text-[#F5F5F7] overflow-visible">
            <defs>${defs}</defs>
            ${gridLines}
            <line id="kf-crosshair" x1="0" y1="${padT}" x2="0" y2="${padT + plotH}" stroke="#0071E3" stroke-opacity="0.35" stroke-width="1.2" stroke-dasharray="3 3" style="display:none" />
            ${paths}
            ${xLabels}
            ${hitCols}
          </svg>
          <div id="kf-chart-tooltip" class="hidden pointer-events-none absolute top-2 z-20 apple-popover px-3.5 py-2.5 text-xs min-w-[170px]"></div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-toggle-series]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number((btn as HTMLElement).dataset.toggleSeries);
        if (hidden.has(idx)) hidden.delete(idx);
        else if (hidden.size < series.length - 1) hidden.add(idx);
        render();
      });
    });

    const tooltip = container.querySelector('#kf-chart-tooltip') as HTMLElement;
    const crosshair = container.querySelector('#kf-crosshair') as SVGLineElement;
    const svg = container.querySelector('svg') as SVGSVGElement;

    container.querySelectorAll('[data-hover-idx]').forEach((rect) => {
      rect.addEventListener('mouseenter', () => {
        const idx = Number((rect as HTMLElement).dataset.hoverIdx);
        const pt = points[idx];
        if (!pt) return;
        const xCoord = xAt(idx);
        crosshair.setAttribute('x1', xCoord.toFixed(1));
        crosshair.setAttribute('x2', xCoord.toFixed(1));
        crosshair.style.display = 'block';

        tooltip.innerHTML = `
          <div class="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">${escapeHtml(pt.label)}</div>
          <div class="space-y-1">
            ${visibleSeries
              .map(
                (s) => `
              <div class="flex items-center justify-between gap-4">
                <span class="inline-flex items-center gap-1.5 text-[#6E6E73] dark:text-[#A1A1A6]">
                  <span class="w-2 h-2 rounded-full" style="background:${s.color}"></span>${escapeHtml(s.name)}
                </span>
                <span class="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">${formatINR(pt.values[s.idx] || 0)}</span>
              </div>
            `
              )
              .join('')}
          </div>
        `;
        tooltip.classList.remove('hidden');
        const pct = (xCoord / W) * 100;
        if (pct > 62) {
          tooltip.style.left = 'auto';
          tooltip.style.right = `${Math.max(2, 100 - pct + 2)}%`;
        } else {
          tooltip.style.right = 'auto';
          tooltip.style.left = `${Math.min(68, pct + 2)}%`;
        }
      });
    });

    svg.addEventListener('mouseleave', () => {
      crosshair.style.display = 'none';
      tooltip.classList.add('hidden');
    });
  };

  render();
}

/**
 * Interactive Apple-inspired Grouped Bar Chart for Monthly/Yearly Sales vs Purchases vs Profit.
 */
export function mountInteractiveBarChart(
  container: HTMLElement,
  points: SeriesPoint[],
  series: SeriesConfig[],
  height = 250
): void {
  const hidden = new Set<number>();

  const render = () => {
    const W = 680;
    const H = height;
    const padL = 58;
    const padR = 16;
    const padT = 18;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const visibleSeries = series.map((s, i) => ({ ...s, idx: i })).filter((s) => !hidden.has(s.idx));
    const maxVal = Math.max(
      100,
      ...points.flatMap((p) => visibleSeries.map((s) => Math.max(0, p.values[s.idx] || 0)))
    ) * 1.14;

    const yAt = (v: number) => padT + plotH - (Math.max(0, v) / maxVal) * plotH;
    const groupW = plotW / Math.max(1, points.length);
    const barGap = 4;
    const maxBarW = Math.min(26, Math.max(8, (groupW * 0.68) / Math.max(1, visibleSeries.length) - barGap));
    const clusterW = visibleSeries.length * maxBarW + Math.max(0, visibleSeries.length - 1) * barGap;

    const gridLines = [0, 0.25, 0.5, 0.75, 1]
      .map((r) => {
        const val = maxVal * r;
        const y = yAt(val);
        return `
          <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-opacity="0.08" stroke-dasharray="${r === 0 ? '' : '3 3'}" />
          <text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="currentColor" fill-opacity="0.52" font-size="10.5" font-weight="500">${escapeHtml(formatCompactINR(val))}</text>
        `;
      })
      .join('');

    const bars = points
      .map((pt, i) => {
        const cx = padL + i * groupW + groupW / 2;
        const startX = cx - clusterW / 2;
        return `
          <g data-bar-group="${i}" class="cursor-pointer">
            <rect x="${(padL + i * groupW + 2).toFixed(1)}" y="${padT}" width="${Math.max(4, groupW - 4).toFixed(1)}" height="${plotH}" rx="8" fill="currentColor" fill-opacity="0" class="bar-hover-bg transition-all" />
            ${visibleSeries
              .map((s, si) => {
                const val = Math.max(0, pt.values[s.idx] || 0);
                const y = yAt(val);
                const h = Math.max(val > 0 ? 3 : 0, padT + plotH - y);
                const x = startX + si * (maxBarW + barGap);
                return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${maxBarW.toFixed(1)}" height="${h.toFixed(1)}" rx="4.5" fill="${s.color}" fill-opacity="0.9" />`;
              })
              .join('')}
            <text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="currentColor" fill-opacity="0.58" font-size="10.5" font-weight="500">${escapeHtml(pt.label)}</text>
          </g>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="relative">
        <div class="flex flex-wrap items-center gap-3 mb-3">
          ${series
            .map((s, i) => {
              const isOff = hidden.has(i);
              return `
                <button type="button" data-bar-toggle="${i}" class="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-lg transition-all cursor-pointer ${
                  isOff
                    ? 'opacity-40 line-through text-[#6E6E73] dark:text-[#A1A1A6]'
                    : 'text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                }">
                  <span class="w-2.5 h-2.5 rounded-sm" style="background:${s.color}"></span>
                  <span>${escapeHtml(s.name)}</span>
                </button>
              `;
            })
            .join('')}
        </div>
        <div class="relative select-none">
          <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto text-[#1D1D1F] dark:text-[#F5F5F7] overflow-visible">
            ${gridLines}
            ${bars}
          </svg>
          <div id="kf-bar-tooltip" class="hidden pointer-events-none absolute top-2 z-20 apple-popover px-3.5 py-2.5 text-xs min-w-[170px]"></div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-bar-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number((btn as HTMLElement).dataset.barToggle);
        if (hidden.has(idx)) hidden.delete(idx);
        else if (hidden.size < series.length - 1) hidden.add(idx);
        render();
      });
    });

    const tooltip = container.querySelector('#kf-bar-tooltip') as HTMLElement;
    const svg = container.querySelector('svg') as SVGSVGElement;

    container.querySelectorAll('[data-bar-group]').forEach((g) => {
      const idx = Number((g as HTMLElement).dataset.barGroup);
      const bg = g.querySelector('.bar-hover-bg') as SVGRectElement | null;
      g.addEventListener('mouseenter', () => {
        if (bg) bg.setAttribute('fill-opacity', '0.04');
        const pt = points[idx];
        if (!pt) return;
        tooltip.innerHTML = `
          <div class="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">${escapeHtml(pt.label)}</div>
          <div class="space-y-1">
            ${visibleSeries
              .map(
                (s) => `
              <div class="flex items-center justify-between gap-4">
                <span class="inline-flex items-center gap-1.5 text-[#6E6E73] dark:text-[#A1A1A6]">
                  <span class="w-2 h-2 rounded-sm" style="background:${s.color}"></span>${escapeHtml(s.name)}
                </span>
                <span class="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">${formatINR(pt.values[s.idx] || 0)}</span>
              </div>
            `
              )
              .join('')}
          </div>
        `;
        tooltip.classList.remove('hidden');
        const pct = ((idx + 0.5) / Math.max(1, points.length)) * 100;
        if (pct > 62) {
          tooltip.style.left = 'auto';
          tooltip.style.right = `${Math.max(2, 100 - pct + 4)}%`;
        } else {
          tooltip.style.right = 'auto';
          tooltip.style.left = `${Math.min(68, pct + 4)}%`;
        }
      });
      g.addEventListener('mouseleave', () => {
        if (bg) bg.setAttribute('fill-opacity', '0');
      });
    });

    svg.addEventListener('mouseleave', () => {
      tooltip.classList.add('hidden');
    });
  };

  render();
}

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

export const APPLE_CHART_PALETTE = [
  '#0071E3',
  '#30B0C7',
  '#34C759',
  '#FF9500',
  '#AF52DE',
  '#FF3B30',
  '#5856D6',
  '#8E8E93',
];

/**
 * Interactive SVG Donut / Pie Chart with hover center readout and interactive legend.
 */
export function mountInteractiveDonutChart(
  container: HTMLElement,
  slices: DonutSlice[],
  options: { centerLabel?: string; isPie?: boolean; emptyText?: string } = {}
): void {
  const valid = slices.filter((s) => s.value > 0);
  const total = valid.reduce((sum, s) => sum + s.value, 0);

  if (valid.length === 0 || total <= 0) {
    container.innerHTML = `<div class="py-10 text-center text-xs text-[#6E6E73] dark:text-[#A1A1A6]">${escapeHtml(options.emptyText || 'No data recorded for this period yet.')}</div>`;
    return;
  }

  const size = 164;
  const cx = size / 2;
  const cy = size / 2;
  const r = options.isPie ? 40 : 62;
  const strokeW = options.isPie ? 80 : 22;
  const circumference = 2 * Math.PI * r;

  let offset = 0;
  const arcs = valid
    .map((s, idx) => {
      const frac = s.value / total;
      const dash = frac * circumference;
      const gap = valid.length > 1 ? 2 : 0;
      const strokeDasharray = `${Math.max(0, dash - gap).toFixed(2)} ${(circumference - Math.max(0, dash - gap)).toFixed(2)}`;
      const strokeDashoffset = (-offset).toFixed(2);
      offset += dash;
      return `
        <circle
          cx="${cx}" cy="${cy}" r="${r}"
          fill="none"
          stroke="${s.color}"
          stroke-width="${strokeW}"
          stroke-dasharray="${strokeDasharray}"
          stroke-dashoffset="${strokeDashoffset}"
          data-slice-idx="${idx}"
          class="cursor-pointer transition-opacity duration-150"
        />
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="flex flex-col sm:flex-row items-center gap-5">
      <div class="relative shrink-0" style="width:${size}px;height:${size}px">
        <svg viewBox="0 0 ${size} ${size}" class="w-full h-full -rotate-90">
          ${arcs}
        </svg>
        ${
          options.isPie
            ? ''
            : `
          <div class="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
            <span id="kf-donut-lbl" class="text-[10.5px] font-medium text-[#6E6E73] dark:text-[#A1A1A6] truncate max-w-[96px]">${escapeHtml(options.centerLabel || 'Total')}</span>
            <span id="kf-donut-val" class="text-[15px] font-display font-bold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums mt-0.5">${formatCompactINR(total)}</span>
          </div>
        `
        }
      </div>
      <div class="flex-1 w-full space-y-2 min-w-0">
        ${valid
          .slice(0, 6)
          .map((s, idx) => {
            const pct = ((s.value / total) * 100).toFixed(1);
            return `
              <div data-legend-idx="${idx}" class="flex items-center justify-between gap-2 px-2 py-1 rounded-lg hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer text-xs">
                <span class="inline-flex items-center gap-2 min-w-0">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${s.color}"></span>
                  <span class="text-[#1D1D1F] dark:text-[#F5F5F7] truncate">${escapeHtml(s.label)}</span>
                </span>
                <span class="shrink-0 tabular-nums text-[#6E6E73] dark:text-[#A1A1A6]">
                  <strong class="text-[#1D1D1F] dark:text-[#F5F5F7] font-semibold">${formatINR(s.value)}</strong> · ${pct}%
                </span>
              </div>
            `;
          })
          .join('')}
      </div>
    </div>
  `;

  const centerLbl = container.querySelector('#kf-donut-lbl');
  const centerVal = container.querySelector('#kf-donut-val');
  const circles = Array.from(container.querySelectorAll('[data-slice-idx]')) as SVGCircleElement[];

  const highlight = (idx: number | null) => {
    circles.forEach((c, i) => {
      c.style.opacity = idx === null || idx === i ? '1' : '0.32';
    });
    if (centerLbl && centerVal) {
      if (idx !== null && valid[idx]) {
        centerLbl.textContent = valid[idx].label;
        centerVal.textContent = formatCompactINR(valid[idx].value);
      } else {
        centerLbl.textContent = options.centerLabel || 'Total';
        centerVal.textContent = formatCompactINR(total);
      }
    }
  };

  circles.forEach((c, i) => {
    c.addEventListener('mouseenter', () => highlight(i));
    c.addEventListener('mouseleave', () => highlight(null));
  });
  container.querySelectorAll('[data-legend-idx]').forEach((row) => {
    const idx = Number((row as HTMLElement).dataset.legendIdx);
    row.addEventListener('mouseenter', () => highlight(idx));
    row.addEventListener('mouseleave', () => highlight(null));
  });
}
