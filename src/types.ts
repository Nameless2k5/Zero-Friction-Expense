export type CategoryId =
  | 'food'
  | 'cafe'
  | 'transport'
  | 'shopping'
  | 'bills'
  | 'health'
  | 'entertainment'
  | 'other';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface CategoryDef {
  id: CategoryId;
  name: string;
  shortName: string;
  icon: string;
  color: string;
  keywords: string[];
}

export interface Expense {
  id: string;
  amount: number;
  categoryId: CategoryId;
  note: string;
  rawInput: string;
  dateKey: string; // YYYY-MM-DD (local time)
  monthKey: string; // YYYY-MM (local time)
  createdAt: number;
}

export interface ParsedExpense {
  amount: number;
  categoryId: CategoryId;
  note: string;
  matchedKeyword: string | null;
  assumedThousands: boolean;
}

export type BudgetStatus = 'safe' | 'warning' | 'danger';

export interface BudgetSummary {
  monthKey: string;
  monthlyBudget: number;
  totalSpent: number;
  spentToday: number;
  remainingMonth: number;
  daysInMonth: number;
  currentDay: number;
  daysRemainingIncludingToday: number;
  dailyBudgetToday: number;
  todayRemaining: number;
  dailyAllowanceRemaining: number;
  avgDailySpent: number;
  spentRatio: number;
  timeElapsedRatio: number;
  status: BudgetStatus;
  statusLabel: string;
  warningMessage: string;
  isCurrentMonth: boolean;
  isPastMonth: boolean;
}

export interface AppData {
  version: 1;
  expenses: Expense[];
  defaultMonthlyBudget: number;
  monthlyBudgets: Record<string, number>;
  customKeywords: Record<string, CategoryId>;
  theme: ThemeMode;
}
