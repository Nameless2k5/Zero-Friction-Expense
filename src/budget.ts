import {
  formatVnd,
  getLocalDateKey,
  getLocalMonthKey,
  parseMonthKey,
} from './format.ts';
import type { BudgetStatus, BudgetSummary, Expense } from './types.ts';

export interface CalculateBudgetParams {
  monthKey: string;
  monthlyBudget: number;
  expenses: Expense[];
  now?: Date;
}

export function calculateBudgetSummary({
  monthKey,
  monthlyBudget,
  expenses,
  now = new Date(),
}: CalculateBudgetParams): BudgetSummary {
  const { year, month } = parseMonthKey(monthKey);
  const daysInMonth = new Date(year, month, 0).getDate();
  const todayKey = getLocalDateKey(now);
  const currentMonthKey = getLocalMonthKey(now);

  const isCurrentMonth = monthKey === currentMonthKey;
  const isPastMonth = monthKey < currentMonthKey;

  const monthExpenses = expenses.filter((e) => e.monthKey === monthKey);
  const totalSpent = monthExpenses.reduce((sum, e) => sum + e.amount, 0);
  const remainingMonth = monthlyBudget - totalSpent;

  let currentDay = 0;
  let daysRemainingIncludingToday = daysInMonth;
  let spentToday = 0;
  let dailyBudgetToday = 0;
  let todayRemaining = 0;
  let dailyAllowanceRemaining = 0;
  let avgDailySpent = 0;
  let timeElapsedRatio = 0;

  if (isCurrentMonth) {
    currentDay = Math.min(Math.max(1, now.getDate()), daysInMonth);
    daysRemainingIncludingToday = Math.max(1, daysInMonth - currentDay + 1);
    spentToday = monthExpenses
      .filter((e) => e.dateKey === todayKey)
      .reduce((sum, e) => sum + e.amount, 0);
    const spentBeforeToday = totalSpent - spentToday;
    dailyBudgetToday = Math.max(
      0,
      Math.floor((monthlyBudget - spentBeforeToday) / daysRemainingIncludingToday)
    );
    todayRemaining = dailyBudgetToday - spentToday;
    dailyAllowanceRemaining = Math.max(
      0,
      Math.floor(remainingMonth / daysRemainingIncludingToday)
    );
    avgDailySpent = Math.round(totalSpent / currentDay);
    timeElapsedRatio = currentDay / daysInMonth;
  } else if (isPastMonth) {
    currentDay = daysInMonth;
    daysRemainingIncludingToday = 0;
    spentToday = 0;
    dailyBudgetToday = 0;
    todayRemaining = 0;
    dailyAllowanceRemaining = 0;
    avgDailySpent = Math.round(totalSpent / daysInMonth);
    timeElapsedRatio = 1;
  } else {
    currentDay = 0;
    daysRemainingIncludingToday = daysInMonth;
    spentToday = 0;
    dailyBudgetToday = Math.max(0, Math.floor(monthlyBudget / daysInMonth));
    todayRemaining = dailyBudgetToday;
    dailyAllowanceRemaining = Math.max(0, Math.floor(remainingMonth / daysInMonth));
    avgDailySpent = 0;
    timeElapsedRatio = 0;
  }

  const spentRatio =
    monthlyBudget > 0 ? totalSpent / monthlyBudget : totalSpent > 0 ? 1 : 0;

  let status: BudgetStatus = 'safe';
  let statusLabel = 'An toàn';
  let warningMessage = '';

  if (monthlyBudget <= 0) {
    status = 'warning';
    statusLabel = 'Chưa đặt ngân sách';
    warningMessage = 'Chạm để đặt ngân sách tháng và theo dõi hạn mức mỗi ngày.';
  } else if (remainingMonth < 0) {
    status = 'danger';
    statusLabel = 'Vượt ngân sách';
    warningMessage = `Đã vượt ngân sách tháng ${formatVnd(Math.abs(remainingMonth))}.`;
  } else if (remainingMonth === 0) {
    status = 'danger';
    statusLabel = 'Hết ngân sách';
    warningMessage = 'Đã dùng hết 100% ngân sách tháng này.';
  } else if (remainingMonth / monthlyBudget <= 0.1) {
    status = 'danger';
    statusLabel = 'Sắp chạm trần';
    warningMessage = isCurrentMonth
      ? `Chỉ còn ${formatVnd(dailyAllowanceRemaining)}/ngày cho ${daysRemainingIncludingToday} ngày cuối.`
      : `Chỉ còn ${formatVnd(remainingMonth)} (${Math.round((remainingMonth / monthlyBudget) * 100)}% ngân sách).`;
  } else if (
    remainingMonth / monthlyBudget <= 0.3 ||
    (isCurrentMonth && spentRatio > timeElapsedRatio + 0.12)
  ) {
    status = 'warning';
    statusLabel = 'Chi hơi nhanh';
    warningMessage = isCurrentMonth
      ? `Nhịp chi vượt tiến độ tháng — nên giữ tối đa ${formatVnd(dailyAllowanceRemaining)}/ngày.`
      : `Đã dùng ${Math.round(spentRatio * 100)}% ngân sách tháng.`;
  } else {
    status = 'safe';
    if (isPastMonth) {
      statusLabel = 'Tiết kiệm tốt';
      warningMessage = `Tháng đã kết thúc · dư ${formatVnd(remainingMonth)}.`;
    } else if (!isCurrentMonth) {
      statusLabel = 'Sẵn sàng';
      warningMessage = `Dự kiến tối đa ${formatVnd(dailyAllowanceRemaining)}/ngày.`;
    } else {
      statusLabel = 'Tiến độ tốt';
      warningMessage = `Còn ${formatVnd(remainingMonth)} cho ${daysRemainingIncludingToday} ngày còn lại.`;
    }
  }

  return {
    monthKey,
    monthlyBudget,
    totalSpent,
    spentToday,
    remainingMonth,
    daysInMonth,
    currentDay,
    daysRemainingIncludingToday,
    dailyBudgetToday,
    todayRemaining,
    dailyAllowanceRemaining,
    avgDailySpent,
    spentRatio,
    timeElapsedRatio,
    status,
    statusLabel,
    warningMessage,
    isCurrentMonth,
    isPastMonth,
  };
}
