import { getCategory } from './categories.ts';
import {
  createDefaultData,
  ensureSyncMeta,
  readSyncKeyFromIndexedDB,
  saveSyncKeyToIndexedDB,
} from './storage.ts';
import type {
  AppData,
  CategoryId,
  DeletedExpenseTombstone,
  Expense,
  ThemeMode,
} from './types.ts';

const SYNC_KEY_LS = 'so-chi-tieu-3s:syncKey';
const KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const TOMBSTONE_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

export interface RemoteExpense {
  id: string;
  amount: number;
  categoryId: CategoryId;
  note: string;
  rawInput: string;
  dateKey: string;
  monthKey: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface RemoteWorkspaceState {
  exists: boolean;
  defaultMonthlyBudget: number;
  theme: ThemeMode;
  settingsUpdatedAt: number;
  expenses: RemoteExpense[];
  monthlyBudgets: Record<string, { amount: number; updatedAt: number }>;
  customKeywords: Record<string, { categoryId: CategoryId; updatedAt: number }>;
  serverTime: number;
}

export function getApiBase(): string {
  const configured =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env !== 'undefined' &&
    typeof import.meta.env.VITE_API_BASE === 'string'
      ? import.meta.env.VITE_API_BASE.trim()
      : '';
  return configured.replace(/\/+$/, '');
}

export function generateSyncKey(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => KEY_ALPHABET[b % KEY_ALPHABET.length]);
  return `CT3S-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}

export function normalizeSyncKey(raw: string): string {
  return raw.trim();
}

export function isValidSyncKey(raw: string): boolean {
  const clean = normalizeSyncKey(raw);
  return clean.length >= 6 && clean.length <= 128;
}

export function loadOrCreateSyncKeySync(): string {
  try {
    const existing = window.localStorage.getItem(SYNC_KEY_LS);
    if (existing && isValidSyncKey(existing)) {
      return normalizeSyncKey(existing);
    }
  } catch {
    // ignore
  }
  const fresh = generateSyncKey();
  persistSyncKey(fresh);
  return fresh;
}

export function persistSyncKey(key: string): string {
  const clean = normalizeSyncKey(key);
  try {
    window.localStorage.setItem(SYNC_KEY_LS, clean);
  } catch {
    // ignore
  }
  saveSyncKeyToIndexedDB(clean);
  return clean;
}

export async function recoverSyncKeyFromIndexedDB(): Promise<string | null> {
  return readSyncKeyFromIndexedDB();
}

export function buildSyncPayload(data: AppData) {
  const meta = ensureSyncMeta(data);

  const expenses: RemoteExpense[] = [
    ...data.expenses.map((e) => ({
      id: e.id,
      amount: e.amount,
      categoryId: e.categoryId,
      note: e.note,
      rawInput: e.rawInput,
      dateKey: e.dateKey,
      monthKey: e.monthKey,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt ?? e.createdAt,
      deletedAt: null,
    })),
    ...Object.values(meta.deletedExpenses).map((t) => ({
      id: t.id,
      amount: t.amount,
      categoryId: t.categoryId,
      note: t.note,
      rawInput: t.rawInput,
      dateKey: t.dateKey,
      monthKey: t.monthKey,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      deletedAt: t.deletedAt,
    })),
  ];

  const monthlyBudgets: Record<string, { amount: number; updatedAt: number }> = {};
  for (const [monthKey, amount] of Object.entries(data.monthlyBudgets)) {
    monthlyBudgets[monthKey] = {
      amount,
      updatedAt: meta.budgetUpdatedAt[monthKey] ?? meta.settingsUpdatedAt ?? Date.now(),
    };
  }

  const customKeywords: Record<string, { categoryId: CategoryId; updatedAt: number }> = {};
  for (const [kw, categoryId] of Object.entries(data.customKeywords)) {
    customKeywords[kw] = {
      categoryId,
      updatedAt: meta.keywordUpdatedAt[kw] ?? meta.settingsUpdatedAt ?? Date.now(),
    };
  }

  return {
    defaultMonthlyBudget: data.defaultMonthlyBudget,
    theme: data.theme,
    settingsUpdatedAt: meta.settingsUpdatedAt,
    expenses,
    monthlyBudgets,
    customKeywords,
  };
}

export function mergeRemoteState(local: AppData, remote: RemoteWorkspaceState): AppData {
  const localMeta = ensureSyncMeta(local);
  const now = remote.serverTime || Date.now();

  // Merge expenses + tombstones using Last-Write-Wins on updatedAt
  const mergedMap = new Map<string, RemoteExpense>();

  for (const e of local.expenses) {
    mergedMap.set(e.id, {
      id: e.id,
      amount: e.amount,
      categoryId: getCategory(e.categoryId).id,
      note: e.note,
      rawInput: e.rawInput,
      dateKey: e.dateKey,
      monthKey: e.monthKey,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt ?? e.createdAt,
      deletedAt: null,
    });
  }

  for (const t of Object.values(localMeta.deletedExpenses)) {
    const existing = mergedMap.get(t.id);
    if (!existing || t.updatedAt >= existing.updatedAt) {
      mergedMap.set(t.id, {
        ...t,
        categoryId: getCategory(t.categoryId).id,
      });
    }
  }

  for (const r of remote.expenses) {
    const existing = mergedMap.get(r.id);
    if (!existing || r.updatedAt >= existing.updatedAt) {
      mergedMap.set(r.id, {
        ...r,
        categoryId: getCategory(r.categoryId).id,
      });
    }
  }

  const expenses: Expense[] = [];
  const deletedExpenses: Record<string, DeletedExpenseTombstone> = {};

  for (const item of mergedMap.values()) {
    if (item.deletedAt !== null) {
      if (now - item.deletedAt < TOMBSTONE_RETENTION_MS) {
        deletedExpenses[item.id] = {
          id: item.id,
          amount: item.amount,
          categoryId: item.categoryId,
          note: item.note,
          rawInput: item.rawInput,
          dateKey: item.dateKey,
          monthKey: item.monthKey,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
          deletedAt: item.deletedAt,
        };
      }
    } else {
      expenses.push({
        id: item.id,
        amount: item.amount,
        categoryId: item.categoryId,
        note: item.note,
        rawInput: item.rawInput,
        dateKey: item.dateKey,
        monthKey: item.monthKey,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      });
    }
  }

  expenses.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.createdAt - a.createdAt);

  // Merge monthly budgets
  const monthlyBudgets: Record<string, number> = { ...local.monthlyBudgets };
  const budgetUpdatedAt: Record<string, number> = { ...localMeta.budgetUpdatedAt };
  for (const [monthKey, entry] of Object.entries(remote.monthlyBudgets || {})) {
    const localTs = budgetUpdatedAt[monthKey] ?? 0;
    if (!(monthKey in monthlyBudgets) || entry.updatedAt >= localTs) {
      monthlyBudgets[monthKey] = entry.amount;
      budgetUpdatedAt[monthKey] = entry.updatedAt;
    }
  }

  // Merge custom keywords
  const customKeywords: Record<string, CategoryId> = { ...local.customKeywords };
  const keywordUpdatedAt: Record<string, number> = { ...localMeta.keywordUpdatedAt };
  for (const [kw, entry] of Object.entries(remote.customKeywords || {})) {
    const localTs = keywordUpdatedAt[kw] ?? 0;
    if (!(kw in customKeywords) || entry.updatedAt >= localTs) {
      customKeywords[kw] = getCategory(entry.categoryId).id;
      keywordUpdatedAt[kw] = entry.updatedAt;
    }
  }

  // Merge workspace settings
  const useRemoteSettings = remote.exists && remote.settingsUpdatedAt >= localMeta.settingsUpdatedAt;
  const defaultMonthlyBudget = useRemoteSettings
    ? remote.defaultMonthlyBudget
    : local.defaultMonthlyBudget;
  const theme: ThemeMode = useRemoteSettings ? remote.theme : local.theme;
  const settingsUpdatedAt = Math.max(localMeta.settingsUpdatedAt, remote.settingsUpdatedAt || 0);

  return {
    version: 1,
    expenses,
    defaultMonthlyBudget,
    monthlyBudgets,
    customKeywords,
    theme,
    syncMeta: {
      settingsUpdatedAt,
      budgetUpdatedAt,
      keywordUpdatedAt,
      deletedExpenses,
      lastSyncedAt: now,
    },
  };
}

export async function fetchCloudState(syncKey: string): Promise<RemoteWorkspaceState> {
  const res = await fetch(`${getApiBase()}/api/state`, {
    method: 'GET',
    headers: {
      'X-Sync-Key': normalizeSyncKey(syncKey),
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as RemoteWorkspaceState;
}

export async function syncWithCloud(
  local: AppData,
  syncKey: string
): Promise<{ data: AppData; remote: RemoteWorkspaceState }> {
  const payload = buildSyncPayload(local);
  const res = await fetch(`${getApiBase()}/api/sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sync-Key': normalizeSyncKey(syncKey),
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const remote = (await res.json()) as RemoteWorkspaceState;
  const merged = mergeRemoteState(local, remote);
  return { data: merged, remote };
}

export async function pullFreshWorkspace(syncKey: string): Promise<AppData> {
  const remote = await fetchCloudState(syncKey);
  return mergeRemoteState(createDefaultData(), remote);
}

export async function resetCloudWorkspace(syncKey: string): Promise<void> {
  const res = await fetch(`${getApiBase()}/api/workspace`, {
    method: 'DELETE',
    headers: {
      'X-Sync-Key': normalizeSyncKey(syncKey),
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
}
