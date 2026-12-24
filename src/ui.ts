import { calculateBudgetSummary } from './budget.ts';
import { CATEGORIES, getCategory, normalizeVietnamese } from './categories.ts';
import { renderDonutChart } from './donutChart.ts';
import {
  formatCompactVnd,
  formatDayHeader,
  formatMonthLabel,
  formatTime,
  formatVnd,
  getLocalDateKey,
  getLocalMonthKey,
  shiftMonthKey,
} from './format.ts';
import { extractLearningKey, parseAmountToken, parseExpenseInput } from './parser.ts';
import {
  createDefaultData,
  exportBackupJson,
  exportMonthCsv,
  getBudgetForMonth,
  hydrateFromIndexedDB,
  importBackupJson,
  loadSync,
  saveData,
} from './storage.ts';
import type { AppData, CategoryId, Expense, ParsedExpense } from './types.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const STARTER_SUGGESTIONS = ['45k cf', '120k xăng', '55k cơm trưa', '30k gửi xe'];
const BUDGET_PRESETS = [3_000_000, 5_000_000, 8_000_000, 10_000_000, 15_000_000];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `exp_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function downloadTextFile(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function isIosStandaloneNeeded(): boolean {
  const ua = navigator.userAgent.toLowerCase();
  const isIos = /iphone|ipad|ipod/.test(ua);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as unknown as { standalone?: boolean }).standalone);
  return isIos && !isStandalone;
}

export class ExpenseApp {
  private root: HTMLElement;
  private data: AppData;
  private selectedMonthKey: string;
  private activeCategoryId: CategoryId | null = null;
  private searchQuery = '';
  private quickInputValue = '';
  private manualCategoryOverride: CategoryId | null = null;
  private showQuickCategoryPicker = false;
  private deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
  private isOnline: boolean = navigator.onLine;
  private toastTimer: number | null = null;
  private undoAction: (() => void) | null = null;

  // Cached DOM references
  private quickInputEl!: HTMLInputElement;
  private quickSubmitEl!: HTMLButtonElement;
  private previewEl!: HTMLElement;
  private categoryPickerEl!: HTMLElement;
  private suggestionsEl!: HTMLElement;
  private monthLabelEl!: HTMLElement;
  private currentMonthBtnEl!: HTMLButtonElement;
  private offlineBadgeEl!: HTMLElement;
  private installBtnEl!: HTMLButtonElement;
  private themeBtnEl!: HTMLButtonElement;
  private budgetCardEl!: HTMLElement;
  private donutContainerEl!: HTMLElement;
  private filterBarEl!: HTMLElement;
  private searchWrapEl!: HTMLElement;
  private listEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private modalHostEl!: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
    this.data = loadSync();
    this.selectedMonthKey = getLocalMonthKey();

    this.applyTheme();
    this.renderShell();
    this.bindEvents();
    this.updateAll();
    this.focusQuickInput();
    this.hydrateBackup();
  }

  private async hydrateBackup(): Promise<void> {
    const idbData = await hydrateFromIndexedDB();
    if (!idbData) return;

    const localCount = this.data.expenses.length;
    const idbCount = idbData.expenses.length;
    if (localCount === 0 && idbCount > 0) {
      this.data = idbData;
      saveData(this.data);
      this.applyTheme();
      this.updateAll();
    }
  }

  private applyTheme(): void {
    const docEl = document.documentElement;
    if (this.data.theme === 'system') {
      docEl.removeAttribute('data-theme');
    } else {
      docEl.setAttribute('data-theme', this.data.theme);
    }

    const prefersDark =
      this.data.theme === 'dark' ||
      (this.data.theme === 'system' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);

    const metaTheme = document.getElementById('meta-theme-color');
    if (metaTheme) {
      metaTheme.setAttribute('content', prefersDark ? '#0f172a' : '#0f766e');
    }
    if (this.themeBtnEl) {
      this.themeBtnEl.textContent = prefersDark ? '☀️' : '🌙';
      this.themeBtnEl.setAttribute(
        'aria-label',
        prefersDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'
      );
    }
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <div class="app-shell">
        <header class="topbar">
          <div class="brand">
            <img src="/icon.svg" alt="" class="brand-icon" width="32" height="32" />
            <div class="brand-text">
              <h1 class="brand-title">Chi Tiêu 3s</h1>
              <span class="offline-pill" data-offline-badge>
                <span class="offline-dot" aria-hidden="true"></span>
                <span data-offline-text>Offline 100%</span>
              </span>
            </div>
          </div>

          <div class="topbar-actions">
            <button type="button" class="icon-btn install-btn hidden" data-install-btn title="Cài lên màn hình chính">
              📲 <span>Cài app</span>
            </button>
            <button type="button" class="icon-btn" data-theme-btn title="Đổi giao diện" aria-label="Đổi giao diện">🌙</button>
            <button type="button" class="icon-btn" data-settings-btn title="Sao lưu & dữ liệu" aria-label="Sao lưu và cài đặt">⚙️</button>
          </div>
        </header>

        <nav class="month-nav" aria-label="Chọn tháng">
          <button type="button" class="month-arrow" data-month-prev aria-label="Tháng trước">‹</button>
          <div class="month-center">
            <strong class="month-label" data-month-label></strong>
            <button type="button" class="month-today-btn hidden" data-month-today>Về tháng này</button>
          </div>
          <button type="button" class="month-arrow" data-month-next aria-label="Tháng sau">›</button>
        </nav>

        <main class="main-content">
          <section class="card quick-card" aria-label="Nhập chi tiêu siêu tốc">
            <form class="quick-form" data-quick-form novalidate>
              <label for="quick-input" class="sr-only">Nhập nhanh chi tiêu, ví dụ 45k cf hoặc 120k xăng</label>
              <div class="quick-input-wrap">
                <span class="quick-bolt" aria-hidden="true">⚡</span>
                <input
                  id="quick-input"
                  data-quick-input
                  type="text"
                  inputmode="text"
                  enterkeyhint="done"
                  autocomplete="off"
                  autocorrect="off"
                  spellcheck="false"
                  placeholder="45k cf, 120k xăng, 2tr5 nhà..."
                />
                <button type="submit" class="quick-submit" data-quick-submit disabled>
                  Lưu ↵
                </button>
              </div>
            </form>

            <div class="quick-preview hidden" data-quick-preview></div>
            <div class="quick-category-picker hidden" data-quick-category-picker></div>

            <div class="suggestions-strip" data-suggestions></div>
          </section>

          <section class="card budget-card" data-budget-card aria-label="Ngân sách và cảnh báo mỗi ngày"></section>

          <section class="card chart-card" aria-label="Biểu đồ tròn theo tháng">
            <div class="card-header">
              <h2 class="card-title">Cơ cấu chi tiêu tháng</h2>
              <span class="card-hint">Chạm để lọc</span>
            </div>
            <div data-donut-container></div>
          </section>

          <section class="card list-card" aria-label="Lịch sử chi tiêu">
            <div class="card-header">
              <h2 class="card-title">Chi tiết giao dịch</h2>
              <div class="search-wrap hidden" data-search-wrap>
                <input
                  type="search"
                  class="search-input"
                  data-search-input
                  placeholder="Tìm ghi chú..."
                  aria-label="Tìm giao dịch"
                />
              </div>
            </div>
            <div class="filter-bar hidden" data-filter-bar></div>
            <div class="expense-list" data-expense-list></div>
          </section>
        </main>

        <footer class="app-footer">
          Lưu cục bộ trên thiết bị (localStorage + IndexedDB) · Không cần mạng
        </footer>
      </div>

      <div class="toast hidden" data-toast role="status" aria-live="polite"></div>
      <div class="modal-host hidden" data-modal-host></div>
    `;

    this.quickInputEl = this.root.querySelector('[data-quick-input]')!;
    this.quickSubmitEl = this.root.querySelector('[data-quick-submit]')!;
    this.previewEl = this.root.querySelector('[data-quick-preview]')!;
    this.categoryPickerEl = this.root.querySelector('[data-quick-category-picker]')!;
    this.suggestionsEl = this.root.querySelector('[data-suggestions]')!;
    this.monthLabelEl = this.root.querySelector('[data-month-label]')!;
    this.currentMonthBtnEl = this.root.querySelector('[data-month-today]')!;
    this.offlineBadgeEl = this.root.querySelector('[data-offline-badge]')!;
    this.installBtnEl = this.root.querySelector('[data-install-btn]')!;
    this.themeBtnEl = this.root.querySelector('[data-theme-btn]')!;
    this.budgetCardEl = this.root.querySelector('[data-budget-card]')!;
    this.donutContainerEl = this.root.querySelector('[data-donut-container]')!;
    this.filterBarEl = this.root.querySelector('[data-filter-bar]')!;
    this.searchWrapEl = this.root.querySelector('[data-search-wrap]')!;
    this.listEl = this.root.querySelector('[data-expense-list]')!;
    this.toastEl = this.root.querySelector('[data-toast]')!;
    this.modalHostEl = this.root.querySelector('[data-modal-host]')!;
  }

  private bindEvents(): void {
    const form = this.root.querySelector<HTMLFormElement>('[data-quick-form]')!;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.commitQuickEntry();
    });

    this.quickInputEl.addEventListener('input', () => {
      this.quickInputValue = this.quickInputEl.value;
      if (!this.quickInputValue.trim()) {
        this.manualCategoryOverride = null;
        this.showQuickCategoryPicker = false;
      }
      this.renderQuickPreview();
    });

    this.root.querySelector('[data-month-prev]')!.addEventListener('click', () => {
      this.selectedMonthKey = shiftMonthKey(this.selectedMonthKey, -1);
      this.activeCategoryId = null;
      this.updateAll();
    });

    this.root.querySelector('[data-month-next]')!.addEventListener('click', () => {
      this.selectedMonthKey = shiftMonthKey(this.selectedMonthKey, 1);
      this.activeCategoryId = null;
      this.updateAll();
    });

    this.currentMonthBtnEl.addEventListener('click', () => {
      this.selectedMonthKey = getLocalMonthKey();
      this.activeCategoryId = null;
      this.updateAll();
    });

    this.themeBtnEl.addEventListener('click', () => {
      const currentlyDark =
        this.data.theme === 'dark' ||
        (this.data.theme === 'system' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      this.data.theme = currentlyDark ? 'light' : 'dark';
      saveData(this.data);
      this.applyTheme();
    });

    this.root.querySelector('[data-settings-btn]')!.addEventListener('click', () => {
      this.openSettingsModal();
    });

    this.installBtnEl.addEventListener('click', async () => {
      if (!this.deferredInstallPrompt) return;
      await this.deferredInstallPrompt.prompt();
      const choice = await this.deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        this.deferredInstallPrompt = null;
        this.installBtnEl.classList.add('hidden');
      }
    });

    const searchInput = this.root.querySelector<HTMLInputElement>('[data-search-input]')!;
    searchInput.addEventListener('input', () => {
      this.searchQuery = searchInput.value;
      this.renderExpenseList();
    });

    window.addEventListener('online', () => {
      this.isOnline = true;
      this.renderOfflineStatus();
    });

    window.addEventListener('offline', () => {
      this.isOnline = false;
      this.renderOfflineStatus();
    });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e as BeforeInstallPromptEvent;
      this.installBtnEl.classList.remove('hidden');
    });

    window.addEventListener('appinstalled', () => {
      this.deferredInstallPrompt = null;
      this.installBtnEl.classList.add('hidden');
      this.showToast('Đã cài Sổ Chi Tiêu 3 Giây lên màn hình chính');
    });

    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (this.data.theme === 'system') this.applyTheme();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.modalHostEl.classList.contains('hidden')) {
        this.closeModal();
      } else if (
        e.key === '/' &&
        document.activeElement !== this.quickInputEl &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        this.modalHostEl.classList.contains('hidden')
      ) {
        e.preventDefault();
        this.focusQuickInput();
      }
    });

    this.modalHostEl.addEventListener('click', (e) => {
      if (e.target === this.modalHostEl) this.closeModal();
    });
  }

  private focusQuickInput(): void {
    window.requestAnimationFrame(() => {
      this.quickInputEl.focus({ preventScroll: true });
    });
  }

  private getCurrentParsed(): ParsedExpense | null {
    const parsed = parseExpenseInput(this.quickInputValue, this.data.customKeywords);
    if (!parsed) return null;
    if (this.manualCategoryOverride) {
      return { ...parsed, categoryId: this.manualCategoryOverride };
    }
    return parsed;
  }

  private getTargetDateForNewExpense(): { dateKey: string; monthKey: string } {
    const now = new Date();
    const currentMonthKey = getLocalMonthKey(now);
    if (this.selectedMonthKey === currentMonthKey) {
      return { dateKey: getLocalDateKey(now), monthKey: currentMonthKey };
    }
    // If user is explicitly browsing another month, log on day 1 of that month or keep today?
    // Better UX for "Zero-Friction": always log to today and jump back to current month.
    return { dateKey: getLocalDateKey(now), monthKey: currentMonthKey };
  }

  private commitQuickEntry(): void {
    const parsed = this.getCurrentParsed();
    if (!parsed) {
      this.quickInputEl.classList.remove('shake');
      void this.quickInputEl.offsetWidth;
      this.quickInputEl.classList.add('shake');
      this.focusQuickInput();
      return;
    }

    const cat = getCategory(parsed.categoryId);
    const { dateKey, monthKey } = this.getTargetDateForNewExpense();
    const rawInput = this.quickInputValue.trim();

    // Learn user's category override for short phrases
    if (this.manualCategoryOverride && parsed.note) {
      const key = extractLearningKey(parsed.note);
      if (key) {
        this.data.customKeywords[key] = this.manualCategoryOverride;
      }
    }

    const expense: Expense = {
      id: generateId(),
      amount: parsed.amount,
      categoryId: parsed.categoryId,
      note: parsed.note || cat.shortName,
      rawInput,
      dateKey,
      monthKey,
      createdAt: Date.now(),
    };

    this.data.expenses.unshift(expense);
    saveData(this.data);

    // Clear input immediately for next entry
    this.quickInputValue = '';
    this.quickInputEl.value = '';
    this.manualCategoryOverride = null;
    this.showQuickCategoryPicker = false;
    this.selectedMonthKey = monthKey;

    this.updateAll();
    this.focusQuickInput();

    this.showToast(
      `Đã lưu ${cat.icon} ${formatVnd(expense.amount)} · ${expense.note}`,
      () => {
        this.data.expenses = this.data.expenses.filter((e) => e.id !== expense.id);
        saveData(this.data);
        this.updateAll();
      }
    );
  }

  private renderOfflineStatus(): void {
    const textEl = this.offlineBadgeEl.querySelector('[data-offline-text]');
    if (!textEl) return;
    if (this.isOnline) {
      this.offlineBadgeEl.classList.remove('is-offline');
      textEl.textContent = 'Offline 100%';
    } else {
      this.offlineBadgeEl.classList.add('is-offline');
      textEl.textContent = 'Đang ngoại tuyến';
    }
  }

  private renderMonthNav(): void {
    const currentMonthKey = getLocalMonthKey();
    this.monthLabelEl.textContent = formatMonthLabel(this.selectedMonthKey);
    if (this.selectedMonthKey === currentMonthKey) {
      this.currentMonthBtnEl.classList.add('hidden');
    } else {
      this.currentMonthBtnEl.classList.remove('hidden');
    }
  }

  private renderQuickPreview(): void {
    const parsed = this.getCurrentParsed();
    const trimmed = this.quickInputValue.trim();

    if (!trimmed) {
      this.previewEl.classList.add('hidden');
      this.categoryPickerEl.classList.add('hidden');
      this.quickSubmitEl.disabled = true;
      return;
    }

    if (!parsed) {
      this.previewEl.classList.remove('hidden');
      this.previewEl.innerHTML = `
        <span class="preview-hint">Gõ kèm số tiền nhé, ví dụ: <strong>45k cf</strong> hoặc <strong>120k xăng</strong></span>
      `;
      this.categoryPickerEl.classList.add('hidden');
      this.quickSubmitEl.disabled = true;
      return;
    }

    this.quickSubmitEl.disabled = false;
    const cat = getCategory(parsed.categoryId);
    const noteDisplay = parsed.note || cat.shortName;
    const assumedNote = parsed.assumedThousands
      ? `<span class="preview-assumed" title="Tự hiểu theo nghìn đồng">(hiểu ×1.000)</span>`
      : '';

    this.previewEl.classList.remove('hidden');
    this.previewEl.innerHTML = `
      <div class="preview-row">
        <span class="preview-amount">${escapeHtml(formatVnd(parsed.amount))}</span>
        ${assumedNote}
        <span class="preview-sep" aria-hidden="true">·</span>
        <span class="preview-note">${escapeHtml(noteDisplay)}</span>
        <button
          type="button"
          class="preview-cat-btn"
          data-toggle-cat-picker
          style="--cat-color:${cat.color}"
          aria-expanded="${this.showQuickCategoryPicker ? 'true' : 'false'}"
          title="Chạm để đổi danh mục"
        >
          <span>${cat.icon}</span>
          <span>${escapeHtml(cat.shortName)}</span>
          <span class="preview-caret" aria-hidden="true">▾</span>
        </button>
      </div>
    `;

    this.previewEl.querySelector('[data-toggle-cat-picker]')?.addEventListener('click', () => {
      this.showQuickCategoryPicker = !this.showQuickCategoryPicker;
      this.renderQuickPreview();
    });

    if (this.showQuickCategoryPicker) {
      this.categoryPickerEl.classList.remove('hidden');
      this.categoryPickerEl.innerHTML = CATEGORIES.map((c) => {
        const active = c.id === parsed.categoryId;
        return `
          <button
            type="button"
            class="cat-chip ${active ? 'is-active' : ''}"
            data-pick-cat="${c.id}"
            style="--cat-color:${c.color}"
          >
            <span>${c.icon}</span>
            <span>${escapeHtml(c.shortName)}</span>
          </button>
        `;
      }).join('');

      this.categoryPickerEl.querySelectorAll<HTMLButtonElement>('[data-pick-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.manualCategoryOverride = btn.dataset.pickCat as CategoryId;
          this.showQuickCategoryPicker = false;
          this.renderQuickPreview();
          this.focusQuickInput();
        });
      });
    } else {
      this.categoryPickerEl.classList.add('hidden');
    }
  }

  private getSuggestionItems(): string[] {
    const counts = new Map<string, number>();
    for (const e of this.data.expenses.slice(0, 60)) {
      const normalized = e.rawInput.trim().toLowerCase();
      if (!normalized || normalized.length > 22) continue;
      counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
    }

    const topRecent = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([raw]) => raw)
      .slice(0, 4);

    if (topRecent.length >= 4) return topRecent;

    const merged = [...topRecent];
    for (const starter of STARTER_SUGGESTIONS) {
      if (!merged.includes(starter.toLowerCase())) {
        merged.push(starter);
      }
      if (merged.length >= 4) break;
    }
    return merged;
  }

  private renderSuggestions(): void {
    const items = this.getSuggestionItems();
    this.suggestionsEl.innerHTML = `
      <span class="suggestions-label">Thử nhanh:</span>
      ${items
        .map(
          (item) => `
          <button type="button" class="suggestion-chip" data-suggestion="${escapeHtml(item)}">
            ${escapeHtml(item)}
          </button>
        `
        )
        .join('')}
    `;

    this.suggestionsEl.querySelectorAll<HTMLButtonElement>('[data-suggestion]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const value = btn.dataset.suggestion ?? '';
        this.quickInputValue = value;
        this.quickInputEl.value = value;
        this.manualCategoryOverride = null;
        this.showQuickCategoryPicker = false;
        this.renderQuickPreview();
        this.focusQuickInput();
      });
    });
  }

  private renderBudgetCard(): void {
    const budget = getBudgetForMonth(this.data, this.selectedMonthKey);
    const summary = calculateBudgetSummary({
      monthKey: this.selectedMonthKey,
      monthlyBudget: budget,
      expenses: this.data.expenses,
    });

    const spentPct = Math.round(summary.spentRatio * 100);
    const clampedSpentWidth = Math.min(100, Math.max(0, summary.spentRatio * 100));
    const pacePct = Math.min(100, Math.max(0, summary.timeElapsedRatio * 100));

    const headlineLabel = summary.isCurrentMonth
      ? 'Còn tiêu mỗi ngày'
      : summary.isPastMonth
        ? 'Chi trung bình mỗi ngày'
        : 'Dự kiến tiêu mỗi ngày';

    const headlineValue = summary.isCurrentMonth
      ? summary.dailyAllowanceRemaining
      : summary.isPastMonth
        ? summary.avgDailySpent
        : summary.dailyAllowanceRemaining;

    const statusIcon =
      summary.status === 'danger' ? '🚨' : summary.status === 'warning' ? '⚠️' : '✅';

    const todayMetaHtml = summary.isCurrentMonth
      ? `
        <div class="metric-item">
          <span class="metric-label">Hôm nay đã tiêu</span>
          <strong class="metric-value">${escapeHtml(formatVnd(summary.spentToday))}</strong>
        </div>
        <div class="metric-item">
          <span class="metric-label">Còn lại hôm nay</span>
          <strong class="metric-value ${summary.todayRemaining < 0 ? 'is-danger' : ''}">
            ${escapeHtml(formatVnd(summary.todayRemaining))}
          </strong>
        </div>
      `
      : `
        <div class="metric-item">
          <span class="metric-label">Đã tiêu tháng</span>
          <strong class="metric-value">${escapeHtml(formatVnd(summary.totalSpent))}</strong>
        </div>
        <div class="metric-item">
          <span class="metric-label">Còn lại tháng</span>
          <strong class="metric-value ${summary.remainingMonth < 0 ? 'is-danger' : ''}">
            ${escapeHtml(formatVnd(summary.remainingMonth))}
          </strong>
        </div>
      `;

    this.budgetCardEl.className = `card budget-card status-${summary.status}`;
    this.budgetCardEl.innerHTML = `
      <div class="budget-status-bar">
        <span class="budget-status-pill">
          <span aria-hidden="true">${statusIcon}</span>
          <span>${escapeHtml(summary.statusLabel)}</span>
        </span>
        <button type="button" class="budget-edit-btn" data-edit-budget>
          Ngân sách: <strong>${escapeHtml(formatCompactVnd(summary.monthlyBudget))}</strong> ✎
        </button>
      </div>

      <div class="budget-hero">
        <span class="budget-hero-label">${headlineLabel}</span>
        <div class="budget-hero-value">
          <strong>${escapeHtml(formatVnd(headlineValue))}</strong>
          <span class="budget-hero-unit">/ngày</span>
        </div>
        <p class="budget-warning-msg">${escapeHtml(summary.warningMessage)}</p>
      </div>

      <div class="budget-progress-wrap">
        <div class="budget-progress-meta">
          <span>Đã chi <strong>${escapeHtml(formatVnd(summary.totalSpent))}</strong> (${spentPct}%)</span>
          <span>Còn <strong>${summary.daysRemainingIncludingToday}</strong> ngày</span>
        </div>
        <div class="budget-progress-track" role="progressbar" aria-valuenow="${Math.min(100, spentPct)}" aria-valuemin="0" aria-valuemax="100">
          <div class="budget-progress-fill" style="width:${clampedSpentWidth.toFixed(1)}%"></div>
          ${
            summary.isCurrentMonth
              ? `<div class="budget-pace-marker" style="left:${pacePct.toFixed(1)}%" title="Tiến độ thời gian tháng: ${Math.round(pacePct)}%"></div>`
              : ''
          }
        </div>
        ${
          summary.isCurrentMonth
            ? `<div class="budget-pace-note">Vạch dọc = ngày ${summary.currentDay}/${summary.daysInMonth} (${Math.round(pacePct)}% tháng đã trôi qua)</div>`
            : ''
        }
      </div>

      <div class="budget-metrics">
        ${todayMetaHtml}
        <div class="metric-item">
          <span class="metric-label">TB / ngày</span>
          <strong class="metric-value">${escapeHtml(formatVnd(summary.avgDailySpent))}</strong>
        </div>
      </div>
    `;

    this.budgetCardEl.querySelector('[data-edit-budget]')?.addEventListener('click', () => {
      this.openBudgetModal();
    });
  }

  private getMonthExpenses(): Expense[] {
    return this.data.expenses.filter((e) => e.monthKey === this.selectedMonthKey);
  }

  private renderChart(): void {
    const monthExpenses = this.getMonthExpenses();
    renderDonutChart(this.donutContainerEl, {
      expenses: monthExpenses,
      activeCategoryId: this.activeCategoryId,
      onSelectCategory: (catId) => {
        this.activeCategoryId = catId;
        this.renderChart();
        this.renderExpenseList();
      },
    });
  }

  private renderExpenseList(): void {
    const monthExpenses = this.getMonthExpenses();

    // Show quick search only when there are enough expenses
    if (monthExpenses.length >= 6 || this.searchQuery.trim()) {
      this.searchWrapEl.classList.remove('hidden');
    } else {
      this.searchWrapEl.classList.add('hidden');
    }

    // Active category filter pill
    if (this.activeCategoryId) {
      const cat = getCategory(this.activeCategoryId);
      this.filterBarEl.classList.remove('hidden');
      this.filterBarEl.innerHTML = `
        <span class="filter-chip" style="--cat-color:${cat.color}">
          <span>${cat.icon} Đang lọc: <strong>${escapeHtml(cat.name)}</strong></span>
          <button type="button" class="filter-clear" data-clear-filter aria-label="Bỏ lọc">×</button>
        </span>
      `;
      this.filterBarEl.querySelector('[data-clear-filter]')?.addEventListener('click', () => {
        this.activeCategoryId = null;
        this.renderChart();
        this.renderExpenseList();
      });
    } else {
      this.filterBarEl.classList.add('hidden');
      this.filterBarEl.innerHTML = '';
    }

    const q = normalizeVietnamese(this.searchQuery);
    const filtered = monthExpenses
      .filter((e) => (this.activeCategoryId ? e.categoryId === this.activeCategoryId : true))
      .filter((e) => {
        if (!q) return true;
        const cat = getCategory(e.categoryId);
        return (
          normalizeVietnamese(e.note).includes(q) ||
          normalizeVietnamese(e.rawInput).includes(q) ||
          normalizeVietnamese(cat.name).includes(q)
        );
      })
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.createdAt - a.createdAt);

    if (filtered.length === 0) {
      const message =
        monthExpenses.length === 0
          ? 'Tháng này chưa có giao dịch nào.'
          : 'Không tìm thấy giao dịch phù hợp bộ lọc.';
      this.listEl.innerHTML = `<p class="list-empty">${message}</p>`;
      return;
    }

    // Group by dateKey
    const groups = new Map<string, Expense[]>();
    for (const e of filtered) {
      const arr = groups.get(e.dateKey) ?? [];
      arr.push(e);
      groups.set(e.dateKey, arr);
    }

    const todayKey = getLocalDateKey();
    const html = Array.from(groups.entries())
      .map(([dateKey, items]) => {
        const dayTotal = items.reduce((sum, e) => sum + e.amount, 0);
        const rows = items
          .map((e) => {
            const cat = getCategory(e.categoryId);
            return `
              <button type="button" class="expense-row" data-expense-id="${escapeHtml(e.id)}">
                <span class="expense-icon" style="--cat-color:${cat.color}" aria-hidden="true">${cat.icon}</span>
                <span class="expense-info">
                  <strong class="expense-note">${escapeHtml(e.note || cat.shortName)}</strong>
                  <span class="expense-meta">${escapeHtml(cat.shortName)} · ${formatTime(e.createdAt)}</span>
                </span>
                <strong class="expense-amount">-${escapeHtml(formatVnd(e.amount))}</strong>
              </button>
            `;
          })
          .join('');

        return `
          <div class="day-group">
            <div class="day-header">
              <span class="day-title">${escapeHtml(formatDayHeader(dateKey, todayKey))}</span>
              <span class="day-total">${escapeHtml(formatVnd(dayTotal))}</span>
            </div>
            <div class="day-items">${rows}</div>
          </div>
        `;
      })
      .join('');

    this.listEl.innerHTML = html;

    this.listEl.querySelectorAll<HTMLButtonElement>('[data-expense-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.expenseId;
        const expense = this.data.expenses.find((e) => e.id === id);
        if (expense) this.openEditExpenseModal(expense);
      });
    });
  }

  private updateAll(): void {
    this.renderOfflineStatus();
    this.renderMonthNav();
    this.renderQuickPreview();
    this.renderSuggestions();
    this.renderBudgetCard();
    this.renderChart();
    this.renderExpenseList();
  }

  private showToast(message: string, onUndo?: () => void): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.undoAction = onUndo ?? null;

    this.toastEl.innerHTML = `
      <span class="toast-msg">${escapeHtml(message)}</span>
      ${onUndo ? `<button type="button" class="toast-undo" data-toast-undo>Hoàn tác</button>` : ''}
    `;
    this.toastEl.classList.remove('hidden');

    if (onUndo) {
      this.toastEl.querySelector('[data-toast-undo]')?.addEventListener('click', () => {
        const fn = this.undoAction;
        this.undoAction = null;
        this.hideToast();
        fn?.();
      });
    }

    this.toastTimer = window.setTimeout(() => {
      this.hideToast();
    }, 4000);
  }

  private hideToast(): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.undoAction = null;
    this.toastEl.classList.add('hidden');
  }

  private openModal(contentHtml: string): void {
    this.modalHostEl.innerHTML = `<div class="modal-sheet" role="dialog" aria-modal="true">${contentHtml}</div>`;
    this.modalHostEl.classList.remove('hidden');
    this.modalHostEl.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeModal());
    });
  }

  private closeModal(): void {
    this.modalHostEl.classList.add('hidden');
    this.modalHostEl.innerHTML = '';
  }

  private openBudgetModal(): void {
    const currentBudget = getBudgetForMonth(this.data, this.selectedMonthKey);
    const monthLabel = formatMonthLabel(this.selectedMonthKey);

    this.openModal(`
      <div class="modal-header">
        <h3>Ngân sách ${escapeHtml(monthLabel)}</h3>
        <button type="button" class="modal-close" data-close-modal aria-label="Đóng">×</button>
      </div>
      <form data-budget-form class="modal-body">
        <label class="field-label" for="budget-input">Nhập số tiền (hỗ trợ 5tr, 8.5tr, 6000k...)</label>
        <input
          id="budget-input"
          class="field-input"
          type="text"
          value="${escapeHtml(formatCompactVnd(currentBudget))}"
          autocomplete="off"
          required
        />
        <div class="preset-chips">
          ${BUDGET_PRESETS.map(
            (v) => `
            <button type="button" class="preset-chip ${v === currentBudget ? 'is-active' : ''}" data-preset="${v}">
              ${formatCompactVnd(v)}
            </button>
          `
          ).join('')}
        </div>
        <label class="checkbox-row">
          <input type="checkbox" data-apply-default checked />
          <span>Áp dụng làm ngân sách mặc định cho các tháng mới</span>
        </label>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" data-close-modal>Hủy</button>
          <button type="submit" class="btn btn-primary">Lưu ngân sách</button>
        </div>
      </form>
    `);

    const input = this.modalHostEl.querySelector<HTMLInputElement>('#budget-input')!;
    const applyDefaultEl = this.modalHostEl.querySelector<HTMLInputElement>('[data-apply-default]')!;
    input.focus();
    input.select();

    this.modalHostEl.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.preset);
        input.value = formatCompactVnd(val);
        this.modalHostEl.querySelectorAll('.preset-chip').forEach((p) => p.classList.remove('is-active'));
        btn.classList.add('is-active');
      });
    });

    this.modalHostEl.querySelector<HTMLFormElement>('[data-budget-form]')!.addEventListener('submit', (e) => {
      e.preventDefault();
      const parsed = parseAmountToken(input.value.trim());
      if (!parsed || parsed.value <= 0) {
        input.focus();
        input.classList.add('shake');
        return;
      }
      this.data.monthlyBudgets[this.selectedMonthKey] = parsed.value;
      if (applyDefaultEl.checked) {
        this.data.defaultMonthlyBudget = parsed.value;
      }
      saveData(this.data);
      this.closeModal();
      this.renderBudgetCard();
      this.showToast(`Đã đặt ngân sách ${monthLabel}: ${formatVnd(parsed.value)}`);
    });
  }

  private openEditExpenseModal(expense: Expense): void {
    let selectedCat: CategoryId = expense.categoryId;

    this.openModal(`
      <div class="modal-header">
        <h3>Sửa giao dịch</h3>
        <button type="button" class="modal-close" data-close-modal aria-label="Đóng">×</button>
      </div>
      <form data-edit-form class="modal-body">
        <label class="field-label" for="edit-amount">Số tiền (vd: 45k, 120k, 1.5tr)</label>
        <input id="edit-amount" class="field-input" type="text" value="${escapeHtml(formatCompactVnd(expense.amount))}" required />

        <label class="field-label" for="edit-note">Ghi chú</label>
        <input id="edit-note" class="field-input" type="text" value="${escapeHtml(expense.note)}" />

        <label class="field-label" for="edit-date">Ngày</label>
        <input id="edit-date" class="field-input" type="date" value="${escapeHtml(expense.dateKey)}" required />

        <span class="field-label">Danh mục</span>
        <div class="cat-grid">
          ${CATEGORIES.map(
            (c) => `
            <button
              type="button"
              class="cat-chip ${c.id === selectedCat ? 'is-active' : ''}"
              data-edit-cat="${c.id}"
              style="--cat-color:${c.color}"
            >
              <span>${c.icon}</span>
              <span>${escapeHtml(c.shortName)}</span>
            </button>
          `
          ).join('')}
        </div>

        <div class="modal-actions split">
          <button type="button" class="btn btn-danger-outline" data-delete-expense>Xóa</button>
          <div class="modal-actions-right">
            <button type="button" class="btn btn-secondary" data-close-modal>Hủy</button>
            <button type="submit" class="btn btn-primary">Lưu</button>
          </div>
        </div>
      </form>
    `);

    const amountEl = this.modalHostEl.querySelector<HTMLInputElement>('#edit-amount')!;
    const noteEl = this.modalHostEl.querySelector<HTMLInputElement>('#edit-note')!;
    const dateEl = this.modalHostEl.querySelector<HTMLInputElement>('#edit-date')!;

    this.modalHostEl.querySelectorAll<HTMLButtonElement>('[data-edit-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedCat = btn.dataset.editCat as CategoryId;
        this.modalHostEl.querySelectorAll('[data-edit-cat]').forEach((el) => {
          el.classList.toggle('is-active', el === btn);
        });
      });
    });

    this.modalHostEl.querySelector('[data-delete-expense]')!.addEventListener('click', () => {
      const removed = { ...expense };
      const idx = this.data.expenses.findIndex((e) => e.id === expense.id);
      if (idx >= 0) {
        this.data.expenses.splice(idx, 1);
        saveData(this.data);
      }
      this.closeModal();
      this.updateAll();
      this.showToast(`Đã xóa ${formatVnd(removed.amount)} · ${removed.note}`, () => {
        this.data.expenses.splice(Math.min(idx, this.data.expenses.length), 0, removed);
        saveData(this.data);
        this.updateAll();
      });
    });

    this.modalHostEl.querySelector<HTMLFormElement>('[data-edit-form]')!.addEventListener('submit', (e) => {
      e.preventDefault();
      const parsedAmount = parseAmountToken(amountEl.value.trim());
      if (!parsedAmount || parsedAmount.value <= 0) {
        amountEl.focus();
        amountEl.classList.add('shake');
        return;
      }

      const target = this.data.expenses.find((item) => item.id === expense.id);
      if (!target) return;

      const oldCat = target.categoryId;
      const newNote = noteEl.value.trim() || getCategory(selectedCat).shortName;
      const newDate = /^\d{4}-\d{2}-\d{2}$/.test(dateEl.value) ? dateEl.value : target.dateKey;

      target.amount = parsedAmount.value;
      target.note = newNote;
      target.categoryId = selectedCat;
      target.dateKey = newDate;
      target.monthKey = newDate.slice(0, 7);

      // Remember keyword when user manually corrects a category
      if (selectedCat !== oldCat) {
        const key = extractLearningKey(newNote);
        if (key) this.data.customKeywords[key] = selectedCat;
      }

      saveData(this.data);
      this.closeModal();
      this.updateAll();
      this.showToast('Đã cập nhật giao dịch');
    });
  }

  private openSettingsModal(): void {
    const totalCount = this.data.expenses.length;
    const learnedCount = Object.keys(this.data.customKeywords).length;
    const iosTip = isIosStandaloneNeeded()
      ? `<div class="ios-tip">📱 <strong>Trên iPhone/iPad:</strong> Nhấn nút <em>Chia sẻ</em> → <em>Thêm vào MH chính</em> để mở full-screen trong 1 chạm.</div>`
      : '';

    this.openModal(`
      <div class="modal-header">
        <h3>Dữ liệu & Sao lưu</h3>
        <button type="button" class="modal-close" data-close-modal aria-label="Đóng">×</button>
      </div>
      <div class="modal-body">
        ${iosTip}
        <div class="stats-grid">
          <div class="stat-box">
            <strong>${totalCount}</strong>
            <span>Giao dịch đã lưu</span>
          </div>
          <div class="stat-box">
            <strong>${learnedCount}</strong>
            <span>Từ khóa tự học</span>
          </div>
        </div>

        <div class="settings-actions">
          <button type="button" class="btn btn-secondary btn-block" data-export-json>
            ⬇️ Xuất sao lưu JSON (toàn bộ)
          </button>
          <button type="button" class="btn btn-secondary btn-block" data-export-csv>
            📊 Xuất CSV ${escapeHtml(formatMonthLabel(this.selectedMonthKey))}
          </button>
          <button type="button" class="btn btn-secondary btn-block" data-import-trigger>
            ⬆️ Nhập file sao lưu JSON
          </button>
          <input type="file" accept="application/json,.json" class="hidden" data-import-file />
          <button type="button" class="btn btn-danger-outline btn-block" data-clear-all>
            🗑️ Xóa toàn bộ dữ liệu trên máy
          </button>
        </div>

        <p class="settings-note">
          Mọi dữ liệu chỉ nằm trên thiết bị của bạn (localStorage + IndexedDB), không gửi lên máy chủ nào.
        </p>
      </div>
    `);

    this.modalHostEl.querySelector('[data-export-json]')!.addEventListener('click', () => {
      const json = exportBackupJson(this.data);
      const stamp = getLocalDateKey();
      downloadTextFile(json, `chi-tieu-3s-backup-${stamp}.json`, 'application/json');
      this.showToast('Đã xuất file sao lưu JSON');
    });

    this.modalHostEl.querySelector('[data-export-csv]')!.addEventListener('click', () => {
      const csv = exportMonthCsv(this.data.expenses, this.selectedMonthKey);
      downloadTextFile(
        csv,
        `chi-tieu-3s-${this.selectedMonthKey}.csv`,
        'text/csv;charset=utf-8'
      );
      this.showToast(`Đã xuất CSV ${formatMonthLabel(this.selectedMonthKey)}`);
    });

    const importFileInput = this.modalHostEl.querySelector<HTMLInputElement>('[data-import-file]')!;
    this.modalHostEl.querySelector('[data-import-trigger]')!.addEventListener('click', () => {
      importFileInput.click();
    });

    importFileInput.addEventListener('change', async () => {
      const file = importFileInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const imported = importBackupJson(text);
        this.data = imported;
        saveData(this.data);
        this.applyTheme();
        this.closeModal();
        this.updateAll();
        this.showToast(`Đã khôi phục ${imported.expenses.length} giao dịch`);
      } catch {
        this.showToast('File sao lưu không hợp lệ hoặc bị lỗi');
      }
    });

    this.modalHostEl.querySelector('[data-clear-all]')!.addEventListener('click', () => {
      if (!window.confirm('Bạn chắc chắn muốn xóa toàn bộ dữ liệu chi tiêu trên thiết bị này?')) {
        return;
      }
      this.data = createDefaultData();
      this.activeCategoryId = null;
      saveData(this.data);
      this.closeModal();
      this.updateAll();
      this.showToast('Đã xóa toàn bộ dữ liệu');
    });
  }
}
