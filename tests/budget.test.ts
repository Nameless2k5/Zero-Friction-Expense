import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateBudgetSummary } from '../src/budget.ts';
import type { Expense } from '../src/types.ts';

function makeExpense(amount: number, dateKey: string, id = '1'): Expense {
  return {
    id,
    amount,
    categoryId: 'food',
    note: 'test',
    rawInput: `${amount} test`,
    dateKey,
    monthKey: dateKey.slice(0, 7),
    createdAt: Date.now(),
  };
}

test('calculates safe status on day 10 of 30-day month', () => {
  const now = new Date(2026, 3, 10, 12, 0, 0); // 10 Apr 2026 (30 days)
  const summary = calculateBudgetSummary({
    monthKey: '2026-04',
    monthlyBudget: 6_000_000,
    expenses: [
      makeExpense(1_500_000, '2026-04-05', '1'),
      makeExpense(100_000, '2026-04-10', '2'),
    ],
    now,
  });

  assert.equal(summary.status, 'safe');
  assert.equal(summary.daysInMonth, 30);
  assert.equal(summary.currentDay, 10);
  assert.equal(summary.daysRemainingIncludingToday, 21);
  assert.equal(summary.totalSpent, 1_600_000);
  assert.equal(summary.spentToday, 100_000);
  assert.equal(summary.remainingMonth, 4_400_000);
  assert.equal(summary.dailyAllowanceRemaining, Math.floor(4_400_000 / 21));
  assert.equal(summary.dailyBudgetToday, Math.floor(4_500_000 / 21));
});

test('flags warning when spending pace exceeds calendar pace', () => {
  const now = new Date(2026, 11, 6, 12, 0, 0); // 6 Dec 2026 (31 days, ~19% elapsed)
  const summary = calculateBudgetSummary({
    monthKey: '2026-12',
    monthlyBudget: 5_000_000,
    expenses: [makeExpense(2_000_000, '2026-12-03', '1')], // 40% spent
    now,
  });

  assert.equal(summary.status, 'warning');
  assert.equal(summary.remainingMonth, 3_000_000);
});

test('flags danger when remaining <= 10% or overspent', () => {
  const now = new Date(2026, 11, 24, 15, 0, 0);
  const nearlyOut = calculateBudgetSummary({
    monthKey: '2026-12',
    monthlyBudget: 5_000_000,
    expenses: [makeExpense(4_600_000, '2026-12-10', '1')], // 8% left
    now,
  });
  assert.equal(nearlyOut.status, 'danger');
  assert.equal(nearlyOut.dailyAllowanceRemaining, Math.floor(400_000 / 8));

  const overspent = calculateBudgetSummary({
    monthKey: '2026-12',
    monthlyBudget: 5_000_000,
    expenses: [makeExpense(5_300_000, '2026-12-15', '1')],
    now,
  });
  assert.equal(overspent.status, 'danger');
  assert.equal(overspent.remainingMonth, -300_000);
  assert.equal(overspent.dailyAllowanceRemaining, 0);
});

test('handles last day of month without division by zero', () => {
  const now = new Date(2026, 11, 31, 22, 0, 0);
  const summary = calculateBudgetSummary({
    monthKey: '2026-12',
    monthlyBudget: 3_000_000,
    expenses: [makeExpense(2_800_000, '2026-12-20', '1')],
    now,
  });

  assert.equal(summary.daysRemainingIncludingToday, 1);
  assert.equal(summary.dailyAllowanceRemaining, 200_000);
  assert.equal(summary.dailyBudgetToday, 200_000);
});

test('handles past and future months properly', () => {
  const now = new Date(2026, 11, 24, 15, 0, 0);

  const past = calculateBudgetSummary({
    monthKey: '2026-11',
    monthlyBudget: 5_000_000,
    expenses: [makeExpense(3_000_000, '2026-11-12', '1')],
    now,
  });
  assert.equal(past.isPastMonth, true);
  assert.equal(past.isCurrentMonth, false);
  assert.equal(past.daysRemainingIncludingToday, 0);
  assert.equal(past.avgDailySpent, 100_000);
  assert.equal(past.status, 'safe');

  const future = calculateBudgetSummary({
    monthKey: '2027-01',
    monthlyBudget: 6_200_000,
    expenses: [],
    now,
  });
  assert.equal(future.isPastMonth, false);
  assert.equal(future.isCurrentMonth, false);
  assert.equal(future.daysInMonth, 31);
  assert.equal(future.dailyAllowanceRemaining, 200_000);
});
