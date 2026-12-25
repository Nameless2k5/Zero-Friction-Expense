import { getCategory } from './categories.ts';
import { formatCompactVnd, formatVnd } from './format.ts';
import type { CategoryId, Expense } from './types.ts';

export interface CategorySlice {
  categoryId: CategoryId;
  total: number;
  count: number;
  percent: number;
  color: string;
  name: string;
  icon: string;
}

export function computeCategorySlices(expenses: Expense[]): CategorySlice[] {
  const map = new Map<CategoryId, { total: number; count: number }>();
  let grandTotal = 0;

  for (const e of expenses) {
    grandTotal += e.amount;
    const prev = map.get(e.categoryId) ?? { total: 0, count: 0 };
    prev.total += e.amount;
    prev.count += 1;
    map.set(e.categoryId, prev);
  }

  if (grandTotal <= 0) return [];

  return Array.from(map.entries())
    .map(([categoryId, stats]) => {
      const cat = getCategory(categoryId);
      return {
        categoryId,
        total: stats.total,
        count: stats.count,
        percent: (stats.total / grandTotal) * 100,
        color: cat.color,
        name: cat.name,
        icon: cat.icon,
      };
    })
    .sort((a, b) => b.total - a.total);
}

export interface DonutChartOptions {
  expenses: Expense[];
  activeCategoryId: CategoryId | null;
  onSelectCategory: (categoryId: CategoryId | null) => void;
  totalLabel?: string;
  emptyMessage?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderDonutChart(
  container: HTMLElement,
  {
    expenses,
    activeCategoryId,
    onSelectCategory,
    totalLabel = 'Tổng chi tháng',
    emptyMessage = 'Chưa có khoản chi nào trong tháng này.',
  }: DonutChartOptions
): void {
  const slices = computeCategorySlices(expenses);
  const grandTotal = slices.reduce((sum, s) => sum + s.total, 0);

  if (slices.length === 0) {
    container.innerHTML = `
      <div class="donut-empty">
        <div class="donut-empty-ring" aria-hidden="true">
          <span>0 ₫</span>
        </div>
        <p class="donut-empty-text">${escapeHtml(emptyMessage)}<br/>Gõ <strong>45k cf</strong> ở trên để xem biểu đồ ngay.</p>
      </div>
    `;
    return;
  }

  const size = 200;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 74;
  const strokeWidth = 28;
  const circumference = 2 * Math.PI * radius;
  const gap = slices.length > 1 ? 2.5 : 0;

  let offset = 0;
  const circlesHtml = slices
    .map((slice) => {
      const rawLen = (slice.total / grandTotal) * circumference;
      const dashLen = Math.max(0.5, rawLen - gap);
      const dashOffset = -offset;
      offset += rawLen;

      const isActive = activeCategoryId === slice.categoryId;
      const isDimmed = activeCategoryId !== null && !isActive;

      return `
        <circle
          class="donut-slice ${isActive ? 'is-active' : ''} ${isDimmed ? 'is-dimmed' : ''}"
          data-category-id="${slice.categoryId}"
          cx="${cx}"
          cy="${cy}"
          r="${radius}"
          fill="none"
          stroke="${slice.color}"
          stroke-width="${isActive ? strokeWidth + 5 : strokeWidth}"
          stroke-dasharray="${dashLen.toFixed(2)} ${circumference.toFixed(2)}"
          stroke-dashoffset="${dashOffset.toFixed(2)}"
          transform="rotate(-90 ${cx} ${cy})"
          role="button"
          tabindex="0"
          aria-label="${escapeHtml(slice.name)}: ${escapeHtml(formatVnd(slice.total))} (${slice.percent.toFixed(1)}%)"
        >
          <title>${escapeHtml(slice.name)}: ${escapeHtml(formatVnd(slice.total))} (${slice.percent.toFixed(1)}%)</title>
        </circle>
      `;
    })
    .join('');

  const activeSlice = activeCategoryId
    ? slices.find((s) => s.categoryId === activeCategoryId) ?? null
    : null;

  const centerTitle = activeSlice ? `${activeSlice.icon} ${getCategory(activeSlice.categoryId).shortName}` : totalLabel;
  const centerValue = activeSlice ? formatCompactVnd(activeSlice.total) : formatCompactVnd(grandTotal);
  const centerSub = activeSlice
    ? `${activeSlice.percent.toFixed(0)}% · ${activeSlice.count} khoản`
    : `${expenses.length} khoản chi`;

  const legendHtml = slices
    .map((slice) => {
      const isActive = activeCategoryId === slice.categoryId;
      const isDimmed = activeCategoryId !== null && !isActive;
      const pctText = slice.percent >= 10 ? slice.percent.toFixed(0) : slice.percent.toFixed(1);

      return `
        <button
          type="button"
          class="legend-row ${isActive ? 'is-active' : ''} ${isDimmed ? 'is-dimmed' : ''}"
          data-category-id="${slice.categoryId}"
          aria-pressed="${isActive ? 'true' : 'false'}"
        >
          <span class="legend-top">
            <span class="legend-label">
              <span class="legend-dot" style="background:${slice.color}"></span>
              <span class="legend-icon" aria-hidden="true">${slice.icon}</span>
              <span class="legend-name">${escapeHtml(slice.name)}</span>
              <span class="legend-pct">${pctText}%</span>
            </span>
            <span class="legend-amount">${escapeHtml(formatVnd(slice.total))}</span>
          </span>
          <span class="legend-bar-track" aria-hidden="true">
            <span class="legend-bar-fill" style="width:${Math.max(2, slice.percent).toFixed(1)}%;background:${slice.color}"></span>
          </span>
        </button>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="donut-layout">
      <div class="donut-svg-wrap">
        <svg viewBox="0 0 ${size} ${size}" class="donut-svg" role="img" aria-label="Biểu đồ tròn chi tiêu theo danh mục">
          <circle
            cx="${cx}"
            cy="${cy}"
            r="${radius}"
            fill="none"
            stroke="var(--surface-muted)"
            stroke-width="${strokeWidth}"
          />
          ${circlesHtml}
        </svg>
        <div class="donut-center">
          <span class="donut-center-label" data-center-label>${escapeHtml(centerTitle)}</span>
          <strong class="donut-center-value" data-center-value>${escapeHtml(centerValue)}</strong>
          <span class="donut-center-sub" data-center-sub>${escapeHtml(centerSub)}</span>
        </div>
      </div>
      <div class="legend-list">
        ${legendHtml}
      </div>
    </div>
  `;

  const labelEl = container.querySelector<HTMLElement>('[data-center-label]');
  const valueEl = container.querySelector<HTMLElement>('[data-center-value]');
  const subEl = container.querySelector<HTMLElement>('[data-center-sub]');

  const setCenter = (slice: CategorySlice | null) => {
    if (!labelEl || !valueEl || !subEl) return;
    if (slice) {
      labelEl.textContent = `${slice.icon} ${getCategory(slice.categoryId).shortName}`;
      valueEl.textContent = formatCompactVnd(slice.total);
      subEl.textContent = `${slice.percent.toFixed(0)}% · ${slice.count} khoản`;
    } else if (activeSlice) {
      labelEl.textContent = `${activeSlice.icon} ${getCategory(activeSlice.categoryId).shortName}`;
      valueEl.textContent = formatCompactVnd(activeSlice.total);
      subEl.textContent = `${activeSlice.percent.toFixed(0)}% · ${activeSlice.count} khoản`;
    } else {
      labelEl.textContent = totalLabel;
      valueEl.textContent = formatCompactVnd(grandTotal);
      subEl.textContent = `${expenses.length} khoản chi`;
    }
  };

  container.querySelectorAll<Element>('[data-category-id]').forEach((el) => {
    const id = el.getAttribute('data-category-id') as CategoryId;
    const slice = slices.find((s) => s.categoryId === id) ?? null;

    const trigger = () => {
      onSelectCategory(activeCategoryId === id ? null : id);
    };

    el.addEventListener('click', trigger);
    el.addEventListener('mouseenter', () => setCenter(slice));
    el.addEventListener('mouseleave', () => setCenter(null));
    if (el.tagName.toLowerCase() === 'circle') {
      el.addEventListener('keydown', (event) => {
        const keyEvent = event as KeyboardEvent;
        if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
          keyEvent.preventDefault();
          trigger();
        }
      });
    }
  });
}
