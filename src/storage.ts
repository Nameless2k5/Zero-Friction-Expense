import { getCategory } from './categories.ts';
import type {
  AppData,
  CategoryId,
  DeletedExpenseTombstone,
  Expense,
  SyncMeta,
  ThemeMode,
} from './types.ts';

const LS_KEY = 'so-chi-tieu-3s:v1';
const DB_NAME = 'so-chi-tieu-3s-db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const DB_RECORD_KEY = 'appData';
const DB_SYNC_KEY = 'syncKey';

export const DEFAULT_MONTHLY_BUDGET = 5_000_000;

export function createEmptySyncMeta(): SyncMeta {
  return {
    settingsUpdatedAt: 0,
    budgetUpdatedAt: {},
    keywordUpdatedAt: {},
    deletedExpenses: {},
    lastSyncedAt: null,
  };
}

export function ensureSyncMeta(data: AppData): SyncMeta {
  if (!data.syncMeta) {
    data.syncMeta = createEmptySyncMeta();
  }
  return data.syncMeta;
}

export function createDefaultData(): AppData {
  return {
    version: 1,
    expenses: [],
    defaultMonthlyBudget: DEFAULT_MONTHLY_BUDGET,
    monthlyBudgets: {},
    customKeywords: {},
    theme: 'system',
    syncMeta: createEmptySyncMeta(),
  };
}

function isValidTheme(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

function sanitizeTimestamp(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : fallback;
}

function sanitizeExpense(item: unknown): Expense | null {
  if (!item || typeof item !== 'object') return null;
  const e = item as Record<string, unknown>;
  const id = typeof e.id === 'string' && e.id ? e.id : '';
  const amount =
    typeof e.amount === 'number' && Number.isFinite(e.amount) && e.amount > 0
      ? Math.round(e.amount)
      : 0;
  const dateKey =
    typeof e.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.dateKey) ? e.dateKey : '';
  const monthKey =
    typeof e.monthKey === 'string' && /^\d{4}-\d{2}$/.test(e.monthKey)
      ? e.monthKey
      : dateKey
        ? dateKey.slice(0, 7)
        : '';
  if (!id || !amount || !dateKey || !monthKey) return null;

  const categoryId =
    typeof e.categoryId === 'string' ? getCategory(e.categoryId as CategoryId).id : 'other';
  const createdAt = sanitizeTimestamp(e.createdAt, Date.now());
  const updatedAt = sanitizeTimestamp(e.updatedAt, createdAt);

  return {
    id,
    amount,
    categoryId,
    note: typeof e.note === 'string' ? e.note : '',
    rawInput: typeof e.rawInput === 'string' ? e.rawInput : '',
    dateKey,
    monthKey,
    createdAt,
    updatedAt,
  };
}

function sanitizeTombstone(item: unknown): DeletedExpenseTombstone | null {
  const base = sanitizeExpense(item);
  if (!base) return null;
  const e = item as Record<string, unknown>;
  const deletedAt = sanitizeTimestamp(e.deletedAt, 0);
  if (!deletedAt) return null;
  const updatedAt = sanitizeTimestamp(e.updatedAt, deletedAt);
  return {
    id: base.id,
    amount: base.amount,
    categoryId: base.categoryId,
    note: base.note,
    rawInput: base.rawInput,
    dateKey: base.dateKey,
    monthKey: base.monthKey,
    createdAt: base.createdAt,
    updatedAt: Math.max(updatedAt, deletedAt),
    deletedAt,
  };
}

function sanitizeSyncMeta(raw: unknown): SyncMeta {
  const empty = createEmptySyncMeta();
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as Record<string, unknown>;

  const budgetUpdatedAt: Record<string, number> = {};
  if (obj.budgetUpdatedAt && typeof obj.budgetUpdatedAt === 'object') {
    for (const [k, v] of Object.entries(obj.budgetUpdatedAt as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}$/.test(k)) {
        budgetUpdatedAt[k] = sanitizeTimestamp(v, 0);
      }
    }
  }

  const keywordUpdatedAt: Record<string, number> = {};
  if (obj.keywordUpdatedAt && typeof obj.keywordUpdatedAt === 'object') {
    for (const [k, v] of Object.entries(obj.keywordUpdatedAt as Record<string, unknown>)) {
      if (k.trim()) {
        keywordUpdatedAt[k] = sanitizeTimestamp(v, 0);
      }
    }
  }

  const deletedExpenses: Record<string, DeletedExpenseTombstone> = {};
  if (obj.deletedExpenses && typeof obj.deletedExpenses === 'object') {
    for (const [id, entry] of Object.entries(obj.deletedExpenses as Record<string, unknown>)) {
      const clean = sanitizeTombstone(entry);
      if (clean) deletedExpenses[id] = clean;
    }
  }

  return {
    settingsUpdatedAt: sanitizeTimestamp(obj.settingsUpdatedAt, 0),
    budgetUpdatedAt,
    keywordUpdatedAt,
    deletedExpenses,
    lastSyncedAt:
      typeof obj.lastSyncedAt === 'number' && Number.isFinite(obj.lastSyncedAt)
        ? Math.round(obj.lastSyncedAt)
        : null,
  };
}

export function sanitizeAppData(raw: unknown): AppData {
  if (!raw || typeof raw !== 'object') return createDefaultData();
  const obj = raw as Record<string, unknown>;

  const expenses = Array.isArray(obj.expenses)
    ? obj.expenses.map(sanitizeExpense).filter((e): e is Expense => e !== null)
    : [];

  const defaultMonthlyBudget =
    typeof obj.defaultMonthlyBudget === 'number' &&
    Number.isFinite(obj.defaultMonthlyBudget) &&
    obj.defaultMonthlyBudget > 0
      ? Math.round(obj.defaultMonthlyBudget)
      : DEFAULT_MONTHLY_BUDGET;

  const monthlyBudgets: Record<string, number> = {};
  if (obj.monthlyBudgets && typeof obj.monthlyBudgets === 'object') {
    for (const [k, v] of Object.entries(obj.monthlyBudgets as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}$/.test(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
        monthlyBudgets[k] = Math.round(v);
      }
    }
  }

  const customKeywords: Record<string, CategoryId> = {};
  if (obj.customKeywords && typeof obj.customKeywords === 'object') {
    for (const [k, v] of Object.entries(obj.customKeywords as Record<string, unknown>)) {
      if (k.trim() && typeof v === 'string') {
        customKeywords[k] = getCategory(v as CategoryId).id;
      }
    }
  }

  return {
    version: 1,
    expenses,
    defaultMonthlyBudget,
    monthlyBudgets,
    customKeywords,
    theme: isValidTheme(obj.theme) ? obj.theme : 'system',
    syncMeta: sanitizeSyncMeta(obj.syncMeta),
  };
}

export function loadSync(): AppData {
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (!raw) return createDefaultData();
    return sanitizeAppData(JSON.parse(raw));
  } catch {
    return createDefaultData();
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let pendingWrite: Promise<void> = Promise.resolve();

function writeIdbKey(key: string, value: unknown): void {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return;
  const snapshot = structuredClone ? structuredClone(value) : JSON.parse(JSON.stringify(value));
  pendingWrite = pendingWrite
    .then(async () => {
      const db = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(snapshot, key);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      });
    })
    .catch(() => {
      // localStorage remains the primary fast store if IDB is restricted
    });
}

async function readIdbKey(key: string): Promise<unknown> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return null;
  try {
    const db = await openDatabase();
    return await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        db.close();
        resolve(req.result);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return null;
  }
}

export async function hydrateFromIndexedDB(): Promise<AppData | null> {
  const record = await readIdbKey(DB_RECORD_KEY);
  if (!record) return null;
  return sanitizeAppData(record);
}

export function saveSyncKeyToIndexedDB(syncKey: string): void {
  writeIdbKey(DB_SYNC_KEY, syncKey);
}

export async function readSyncKeyFromIndexedDB(): Promise<string | null> {
  const val = await readIdbKey(DB_SYNC_KEY);
  return typeof val === 'string' && val.trim().length >= 6 ? val.trim() : null;
}

export function saveData(data: AppData): void {
  try {
    window.localStorage.setItem(LS_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors gracefully; still persist to IndexedDB
  }
  writeIdbKey(DB_RECORD_KEY, data);
}

export function getBudgetForMonth(data: AppData, monthKey: string): number {
  return data.monthlyBudgets[monthKey] ?? data.defaultMonthlyBudget;
}

export function exportBackupJson(data: AppData): string {
  return JSON.stringify(
    {
      app: 'so-chi-tieu-3-giay',
      exportedAt: new Date().toISOString(),
      data,
    },
    null,
    2
  );
}

export function importBackupJson(raw: string): AppData {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('File sao lưu không hợp lệ.');
  }
  const obj = parsed as Record<string, unknown>;
  const payload = obj.data && typeof obj.data === 'object' ? obj.data : parsed;
  const imported = sanitizeAppData(payload);
  const now = Date.now();
  const meta = ensureSyncMeta(imported);
  meta.settingsUpdatedAt = now;
  for (const exp of imported.expenses) {
    exp.updatedAt = Math.max(exp.updatedAt ?? exp.createdAt, now);
  }
  for (const monthKey of Object.keys(imported.monthlyBudgets)) {
    meta.budgetUpdatedAt[monthKey] = now;
  }
  for (const kw of Object.keys(imported.customKeywords)) {
    meta.keywordUpdatedAt[kw] = now;
  }
  return imported;
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportMonthCsv(expenses: Expense[], monthKey: string): string {
  const header = ['Ngày', 'Giờ', 'Số tiền (VND)', 'Danh mục', 'Ghi chú', 'Nhập gốc'];
  const rows = expenses
    .filter((e) => e.monthKey === monthKey)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.createdAt - b.createdAt)
    .map((e) => {
      const cat = getCategory(e.categoryId);
      const dt = new Date(e.createdAt);
      const time = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      return [e.dateKey, time, String(e.amount), cat.name, e.note, e.rawInput]
        .map(escapeCsvCell)
        .join(',');
    });

  return '\uFEFF' + [header.join(','), ...rows].join('\r\n');
}
