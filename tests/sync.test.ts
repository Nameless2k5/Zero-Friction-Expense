import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSyncPayload,
  generateSyncKey,
  isValidSyncKey,
  mergeRemoteState,
  type RemoteWorkspaceState,
} from '../src/cloudSync.ts';
import { createDefaultData, ensureSyncMeta } from '../src/storage.ts';

test('generateSyncKey produces valid CT3S key format', () => {
  const key = generateSyncKey();
  assert.match(key, /^CT3S-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(isValidSyncKey(key), true);
  assert.equal(isValidSyncKey('short'), false);
});

test('mergeRemoteState resolves expense updates and soft deletes with LWW', () => {
  const local = createDefaultData();
  const meta = ensureSyncMeta(local);

  local.expenses.push(
    {
      id: 'exp-1',
      amount: 45_000,
      categoryId: 'cafe',
      note: 'cf sua da',
      rawInput: '45k cf sua da',
      dateKey: '2026-12-25',
      monthKey: '2026-12',
      createdAt: 1000,
      updatedAt: 2000,
    },
    {
      id: 'exp-2',
      amount: 55_000,
      categoryId: 'food',
      note: 'com trua',
      rawInput: '55k com trua',
      dateKey: '2026-12-25',
      monthKey: '2026-12',
      createdAt: 1000,
      updatedAt: 1000,
    }
  );
  local.monthlyBudgets['2026-12'] = 6_000_000;
  meta.budgetUpdatedAt['2026-12'] = 1500;
  meta.settingsUpdatedAt = 1000;

  const remote: RemoteWorkspaceState = {
    exists: true,
    defaultMonthlyBudget: 8_000_000,
    theme: 'dark',
    settingsUpdatedAt: 3000,
    expenses: [
      {
        id: 'exp-1',
        amount: 40_000,
        categoryId: 'cafe',
        note: 'older remote',
        rawInput: '40k cf',
        dateKey: '2026-12-25',
        monthKey: '2026-12',
        createdAt: 1000,
        updatedAt: 1500, // older than local (2000) -> local wins
        deletedAt: null,
      },
      {
        id: 'exp-2',
        amount: 55_000,
        categoryId: 'food',
        note: 'com trua',
        rawInput: '55k com trua',
        dateKey: '2026-12-25',
        monthKey: '2026-12',
        createdAt: 1000,
        updatedAt: 2500, // newer soft-delete -> removed from active expenses
        deletedAt: 2500,
      },
      {
        id: 'exp-3',
        amount: 120_000,
        categoryId: 'transport',
        note: 'xang',
        rawInput: '120k xang',
        dateKey: '2026-12-25',
        monthKey: '2026-12',
        createdAt: 2600,
        updatedAt: 2600,
        deletedAt: null,
      },
    ],
    monthlyBudgets: {
      '2026-12': { amount: 7_500_000, updatedAt: 2500 },
    },
    customKeywords: {
      matcha: { categoryId: 'cafe', updatedAt: 2200 },
    },
    serverTime: 5000,
  };

  const merged = mergeRemoteState(local, remote);
  assert.equal(merged.defaultMonthlyBudget, 8_000_000);
  assert.equal(merged.theme, 'dark');
  assert.equal(merged.monthlyBudgets['2026-12'], 7_500_000);
  assert.equal(merged.customKeywords.matcha, 'cafe');
  assert.equal(merged.expenses.length, 2);

  const exp1 = merged.expenses.find((e) => e.id === 'exp-1');
  const exp3 = merged.expenses.find((e) => e.id === 'exp-3');
  assert.equal(exp1?.amount, 45_000);
  assert.equal(exp3?.amount, 120_000);
  assert.equal(merged.expenses.find((e) => e.id === 'exp-2'), undefined);
  assert.equal(merged.syncMeta?.deletedExpenses['exp-2']?.deletedAt, 2500);
});

test('buildSyncPayload includes active expenses and deleted tombstones', () => {
  const data = createDefaultData();
  const meta = ensureSyncMeta(data);
  data.expenses.push({
    id: 'active-1',
    amount: 30_000,
    categoryId: 'transport',
    note: 'gui xe',
    rawInput: '30k gui xe',
    dateKey: '2026-12-25',
    monthKey: '2026-12',
    createdAt: 1000,
    updatedAt: 1100,
  });
  meta.deletedExpenses['deleted-1'] = {
    id: 'deleted-1',
    amount: 20_000,
    categoryId: 'food',
    note: 'banh mi',
    rawInput: '20k banh mi',
    dateKey: '2026-12-25',
    monthKey: '2026-12',
    createdAt: 900,
    updatedAt: 1200,
    deletedAt: 1200,
  };

  const payload = buildSyncPayload(data);
  assert.equal(payload.expenses.length, 2);
  assert.equal(payload.expenses.find((e) => e.id === 'active-1')?.deletedAt, null);
  assert.equal(payload.expenses.find((e) => e.id === 'deleted-1')?.deletedAt, 1200);
});
