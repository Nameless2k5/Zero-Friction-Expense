import {
  formatDayHeader,
  formatMonthLabel,
  formatShortDate,
  getLocalDateKey,
  getLocalMonthKey,
  getWeekBounds,
} from './format.ts';
import type { Expense, ViewScope } from './types.ts';

export interface PeriodInfo {
  scope: ViewScope;
  navLabel: string;
  chartTitle: string;
  chartCenterLabel: string;
  emptyChartMessage: string;
  emptyListMessage: string;
  jumpTodayLabel: string | null;
  budgetMonthKey: string;
  startDateKey: string | null;
  endDateKey: string | null;
}

export function getPeriodInfo(
  scope: ViewScope,
  selectedMonthKey: string,
  selectedDateKey: string,
  now: Date = new Date()
): PeriodInfo {
  const todayKey = getLocalDateKey(now);
  const currentMonthKey = getLocalMonthKey(now);

  if (scope === 'today') {
    const shortToday = formatShortDate(todayKey);
    return {
      scope,
      navLabel: `Hôm nay · ${shortToday}`,
      chartTitle: 'Cơ cấu chi tiêu hôm nay',
      chartCenterLabel: 'Tổng chi hôm nay',
      emptyChartMessage: 'Hôm nay chưa có khoản chi nào.',
      emptyListMessage: 'Hôm nay chưa có giao dịch nào.',
      jumpTodayLabel: null,
      budgetMonthKey: currentMonthKey,
      startDateKey: todayKey,
      endDateKey: todayKey,
    };
  }

  if (scope === 'day') {
    const dayHeader = formatDayHeader(selectedDateKey, todayKey);
    const shortDate = formatShortDate(selectedDateKey);
    const isToday = selectedDateKey === todayKey;
    return {
      scope,
      navLabel: isToday ? `Hôm nay · ${shortDate}` : dayHeader,
      chartTitle: isToday ? 'Cơ cấu chi tiêu hôm nay' : `Cơ cấu chi tiêu ${shortDate}`,
      chartCenterLabel: isToday ? 'Tổng chi hôm nay' : `Ngày ${shortDate}`,
      emptyChartMessage: isToday
        ? 'Hôm nay chưa có khoản chi nào.'
        : `Ngày ${shortDate} chưa có khoản chi nào.`,
      emptyListMessage: isToday
        ? 'Hôm nay chưa có giao dịch nào.'
        : `Ngày ${shortDate} chưa có giao dịch nào.`,
      jumpTodayLabel: isToday ? null : 'Về hôm nay',
      budgetMonthKey: selectedDateKey.slice(0, 7),
      startDateKey: selectedDateKey,
      endDateKey: selectedDateKey,
    };
  }

  if (scope === 'week') {
    const bounds = getWeekBounds(selectedDateKey);
    const currentBounds = getWeekBounds(todayKey);
    const isCurrentWeek = bounds.startKey === currentBounds.startKey;
    const rangeLabel = `${formatShortDate(bounds.startKey)} – ${formatShortDate(bounds.endKey)}`;
    return {
      scope,
      navLabel: isCurrentWeek ? `Tuần này · ${rangeLabel}` : `Tuần ${rangeLabel}`,
      chartTitle: isCurrentWeek ? 'Cơ cấu chi tiêu tuần này' : `Cơ cấu tuần ${rangeLabel}`,
      chartCenterLabel: isCurrentWeek ? 'Tổng chi tuần' : rangeLabel,
      emptyChartMessage: isCurrentWeek
        ? 'Tuần này chưa có khoản chi nào.'
        : `Tuần ${rangeLabel} chưa có khoản chi nào.`,
      emptyListMessage: isCurrentWeek
        ? 'Tuần này chưa có giao dịch nào.'
        : `Tuần ${rangeLabel} chưa có giao dịch nào.`,
      jumpTodayLabel: isCurrentWeek ? null : 'Về tuần này',
      budgetMonthKey: isCurrentWeek ? currentMonthKey : selectedDateKey.slice(0, 7),
      startDateKey: bounds.startKey,
      endDateKey: bounds.endKey,
    };
  }

  const isCurrentMonth = selectedMonthKey === currentMonthKey;
  return {
    scope: 'month',
    navLabel: formatMonthLabel(selectedMonthKey),
    chartTitle: 'Cơ cấu chi tiêu tháng',
    chartCenterLabel: 'Tổng chi tháng',
    emptyChartMessage: 'Chưa có khoản chi nào trong tháng này.',
    emptyListMessage: 'Tháng này chưa có giao dịch nào.',
    jumpTodayLabel: isCurrentMonth ? null : 'Về tháng này',
    budgetMonthKey: selectedMonthKey,
    startDateKey: null,
    endDateKey: null,
  };
}

export function filterExpensesByPeriod(
  expenses: Expense[],
  scope: ViewScope,
  selectedMonthKey: string,
  selectedDateKey: string,
  now: Date = new Date()
): Expense[] {
  if (scope === 'month') {
    return expenses.filter((e) => e.monthKey === selectedMonthKey);
  }
  const info = getPeriodInfo(scope, selectedMonthKey, selectedDateKey, now);
  if (!info.startDateKey || !info.endDateKey) {
    return expenses.filter((e) => e.monthKey === selectedMonthKey);
  }
  return expenses.filter(
    (e) => e.dateKey >= info.startDateKey! && e.dateKey <= info.endDateKey!
  );
}
