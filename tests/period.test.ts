import assert from 'node:assert/strict';
import test from 'node:test';
import { getWeekBounds, shiftDateKey } from '../src/format.ts';
import { filterExpensesByPeriod, getPeriodInfo } from '../src/period.ts';
import type { Expense } from '../src/types.ts';

const SAMPLE_EXPENSES: Expense[] = [
  {
    id: 'e1',
    amount: 45_000,
    categoryId: 'cafe',
    note: 'cf',
    rawInput: '45k cf',
    dateKey: '2026-12-25',
    monthKey: '2026-12',
    createdAt: 1000,
  },
  {
    id: 'e2',
    amount: 55_000,
    categoryId: 'food',
    note: 'com trua',
    rawInput: '55k com trua',
    dateKey: '2026-12-24',
    monthKey: '2026-12',
    createdAt: 900,
  },
  {
    id: 'e3',
    amount: 120_000,
    categoryId: 'transport',
    note: 'xang',
    rawInput: '120k xang',
    dateKey: '2026-12-21', // Monday of week 21..27
    monthKey: '2026-12',
    createdAt: 800,
  },
  {
    id: 'e4',
    amount: 200_000,
    categoryId: 'shopping',
    note: 'sieu thi',
    rawInput: '200k sieu thi',
    dateKey: '2026-12-10', // earlier in December
    monthKey: '2026-12',
    createdAt: 700,
  },
  {
    id: 'e5',
    amount: 500_000,
    categoryId: 'bills',
    note: 'dien',
    rawInput: '500k dien',
    dateKey: '2026-11-28',
    monthKey: '2026-11',
    createdAt: 600,
  },
];

const FIXED_NOW = new Date(2026, 11, 25, 10, 0, 0); // Friday 2026-12-25

test('getWeekBounds computes Monday to Sunday range in Vietnam standard', () => {
  assert.deepEqual(getWeekBounds('2026-12-25'), {
    startKey: '2026-12-21',
    endKey: '2026-12-27',
  });
  // Sunday belongs to the week ending on that Sunday
  assert.deepEqual(getWeekBounds('2026-12-27'), {
    startKey: '2026-12-21',
    endKey: '2026-12-27',
  });
});

test('shiftDateKey shifts across month boundaries', () => {
  assert.equal(shiftDateKey('2026-12-01', -1), '2026-11-30');
  assert.equal(shiftDateKey('2026-12-31', 1), '2027-01-01');
});

test('filterExpensesByPeriod filters correctly for today, week, month, and specific day', () => {
  const todayItems = filterExpensesByPeriod(SAMPLE_EXPENSES, 'today', '2026-12', '2026-12-25', FIXED_NOW);
  assert.deepEqual(todayItems.map((e) => e.id), ['e1']);

  const weekItems = filterExpensesByPeriod(SAMPLE_EXPENSES, 'week', '2026-12', '2026-12-25', FIXED_NOW);
  assert.deepEqual(weekItems.map((e) => e.id), ['e1', 'e2', 'e3']);

  const monthItems = filterExpensesByPeriod(SAMPLE_EXPENSES, 'month', '2026-12', '2026-12-25', FIXED_NOW);
  assert.deepEqual(monthItems.map((e) => e.id), ['e1', 'e2', 'e3', 'e4']);

  const specificDayItems = filterExpensesByPeriod(SAMPLE_EXPENSES, 'day', '2026-12', '2026-12-24', FIXED_NOW);
  assert.deepEqual(specificDayItems.map((e) => e.id), ['e2']);
});

test('getPeriodInfo returns accurate labels and jumpToday flags', () => {
  const todayInfo = getPeriodInfo('today', '2026-12', '2026-12-25', FIXED_NOW);
  assert.equal(todayInfo.jumpTodayLabel, null);
  assert.equal(todayInfo.chartTitle, 'Cơ cấu chi tiêu hôm nay');

  const pastDayInfo = getPeriodInfo('day', '2026-12', '2026-12-24', FIXED_NOW);
  assert.equal(pastDayInfo.jumpTodayLabel, 'Về hôm nay');
  assert.equal(pastDayInfo.chartTitle, 'Cơ cấu chi tiêu 24/12');

  const prevWeekInfo = getPeriodInfo('week', '2026-12', '2026-12-18', FIXED_NOW);
  assert.equal(prevWeekInfo.jumpTodayLabel, 'Về tuần này');
  assert.equal(prevWeekInfo.startDateKey, '2026-12-14');
  assert.equal(prevWeekInfo.endDateKey, '2026-12-20');
});
