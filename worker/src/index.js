/**
 * Cloudflare Worker API for Sổ Chi Tiêu 3 Giây (Zero-Friction Expense PWA)
 * Bound natively to Cloudflare D1 (env.DB) for durable offline-first cloud sync.
 */

const VALID_CATEGORIES = new Set([
  'food',
  'cafe',
  'transport',
  'shopping',
  'bills',
  'health',
  'entertainment',
  'other',
]);

const VALID_THEMES = new Set(['system', 'light', 'dark']);
const DEFAULT_BUDGET = 5_000_000;
const MAX_BODY_BYTES = 1_048_576; // 1 MB
const MAX_EXPENSES_PER_SYNC = 2000;
const D1_BATCH_CHUNK_SIZE = 50;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Sync-Key',
  'Access-Control-Max-Age': '86400',
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

async function deriveWorkspaceId(rawKey) {
  const normalized = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (normalized.length < 6 || normalized.length > 128) {
    return null;
  }
  const encoded = new TextEncoder().encode(`chi-tieu-3s:v1:${normalized}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function readJsonBody(request) {
  const contentLength = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_BODY_BYTES) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  const text = new TextDecoder().decode(buf);
  if (!text.trim()) return {};
  return JSON.parse(text);
}

function sanitizeCategory(value) {
  return typeof value === 'string' && VALID_CATEGORIES.has(value) ? value : 'other';
}

function sanitizeTheme(value) {
  return typeof value === 'string' && VALID_THEMES.has(value) ? value : 'system';
}

function sanitizeTimestamp(value, fallback) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  return fallback;
}

function sanitizeExpense(item, now) {
  if (!item || typeof item !== 'object') return null;
  const id = typeof item.id === 'string' ? item.id.trim().slice(0, 120) : '';
  const amount =
    typeof item.amount === 'number' && Number.isFinite(item.amount) && item.amount > 0
      ? Math.round(item.amount)
      : 0;
  const dateKey =
    typeof item.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.dateKey)
      ? item.dateKey
      : '';
  const monthKey =
    typeof item.monthKey === 'string' && /^\d{4}-\d{2}$/.test(item.monthKey)
      ? item.monthKey
      : dateKey
        ? dateKey.slice(0, 7)
        : '';
  if (!id || !amount || !dateKey || !monthKey) return null;

  const createdAt = sanitizeTimestamp(item.createdAt, now);
  const updatedAt = sanitizeTimestamp(item.updatedAt, createdAt);
  const deletedAt =
    typeof item.deletedAt === 'number' && Number.isFinite(item.deletedAt) && item.deletedAt > 0
      ? Math.round(item.deletedAt)
      : null;

  return {
    id,
    amount,
    categoryId: sanitizeCategory(item.categoryId),
    note: typeof item.note === 'string' ? item.note.slice(0, 500) : '',
    rawInput: typeof item.rawInput === 'string' ? item.rawInput.slice(0, 500) : '',
    dateKey,
    monthKey,
    createdAt,
    updatedAt,
    deletedAt,
  };
}

async function runBatched(db, statements) {
  for (let i = 0; i < statements.length; i += D1_BATCH_CHUNK_SIZE) {
    const chunk = statements.slice(i, i + D1_BATCH_CHUNK_SIZE);
    if (chunk.length > 0) {
      await db.batch(chunk);
    }
  }
}

async function loadWorkspaceState(db, workspaceId) {
  const [wsRes, expRes, budRes, kwRes] = await db.batch([
    db
      .prepare(
        'SELECT default_monthly_budget, theme, settings_updated_at, updated_at FROM workspaces WHERE id = ?'
      )
      .bind(workspaceId),
    db
      .prepare(
        `SELECT id, amount, category_id, note, raw_input, date_key, month_key, created_at, updated_at, deleted_at
         FROM expenses
         WHERE workspace_id = ?
         ORDER BY date_key DESC, created_at DESC`
      )
      .bind(workspaceId),
    db
      .prepare('SELECT month_key, amount, updated_at FROM monthly_budgets WHERE workspace_id = ?')
      .bind(workspaceId),
    db
      .prepare('SELECT keyword, category_id, updated_at FROM custom_keywords WHERE workspace_id = ?')
      .bind(workspaceId),
  ]);

  const wsRow = wsRes.results?.[0] || null;
  const expenses = (expRes.results || []).map((row) => ({
    id: row.id,
    amount: row.amount,
    categoryId: row.category_id,
    note: row.note,
    rawInput: row.raw_input,
    dateKey: row.date_key,
    monthKey: row.month_key,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
  }));

  const monthlyBudgets = {};
  for (const row of budRes.results || []) {
    monthlyBudgets[row.month_key] = {
      amount: row.amount,
      updatedAt: row.updated_at,
    };
  }

  const customKeywords = {};
  for (const row of kwRes.results || []) {
    customKeywords[row.keyword] = {
      categoryId: row.category_id,
      updatedAt: row.updated_at,
    };
  }

  return {
    exists: Boolean(wsRow),
    defaultMonthlyBudget: wsRow ? wsRow.default_monthly_budget : DEFAULT_BUDGET,
    theme: wsRow ? wsRow.theme : 'system',
    settingsUpdatedAt: wsRow ? wsRow.settings_updated_at : 0,
    expenses,
    monthlyBudgets,
    customKeywords,
    serverTime: Date.now(),
  };
}

async function handleSync(db, workspaceId, body) {
  const now = Date.now();
  const defaultMonthlyBudget =
    typeof body.defaultMonthlyBudget === 'number' &&
    Number.isFinite(body.defaultMonthlyBudget) &&
    body.defaultMonthlyBudget > 0
      ? Math.round(body.defaultMonthlyBudget)
      : DEFAULT_BUDGET;
  const theme = sanitizeTheme(body.theme);
  const settingsUpdatedAt = sanitizeTimestamp(body.settingsUpdatedAt, 0);

  const statements = [
    db
      .prepare(
        `INSERT INTO workspaces (id, default_monthly_budget, theme, settings_updated_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           default_monthly_budget = CASE
             WHEN excluded.settings_updated_at >= workspaces.settings_updated_at
             THEN excluded.default_monthly_budget
             ELSE workspaces.default_monthly_budget
           END,
           theme = CASE
             WHEN excluded.settings_updated_at >= workspaces.settings_updated_at
             THEN excluded.theme
             ELSE workspaces.theme
           END,
           settings_updated_at = MAX(workspaces.settings_updated_at, excluded.settings_updated_at),
           updated_at = MAX(workspaces.updated_at, excluded.updated_at)`
      )
      .bind(workspaceId, defaultMonthlyBudget, theme, settingsUpdatedAt, now, now),
  ];

  // Upsert expenses with Last-Write-Wins (including soft-delete tombstones)
  const rawExpenses = Array.isArray(body.expenses)
    ? body.expenses.slice(0, MAX_EXPENSES_PER_SYNC)
    : [];

  for (const raw of rawExpenses) {
    const exp = sanitizeExpense(raw, now);
    if (!exp) continue;
    statements.push(
      db
        .prepare(
          `INSERT INTO expenses (
             id, workspace_id, amount, category_id, note, raw_input,
             date_key, month_key, created_at, updated_at, deleted_at
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(workspace_id, id) DO UPDATE SET
             amount = excluded.amount,
             category_id = excluded.category_id,
             note = excluded.note,
             raw_input = excluded.raw_input,
             date_key = excluded.date_key,
             month_key = excluded.month_key,
             created_at = excluded.created_at,
             updated_at = excluded.updated_at,
             deleted_at = excluded.deleted_at
           WHERE excluded.updated_at >= expenses.updated_at`
        )
        .bind(
          exp.id,
          workspaceId,
          exp.amount,
          exp.categoryId,
          exp.note,
          exp.rawInput,
          exp.dateKey,
          exp.monthKey,
          exp.createdAt,
          exp.updatedAt,
          exp.deletedAt
        )
    );
  }

  // Upsert monthly budgets
  if (body.monthlyBudgets && typeof body.monthlyBudgets === 'object') {
    for (const [monthKey, entry] of Object.entries(body.monthlyBudgets)) {
      if (!/^\d{4}-\d{2}$/.test(monthKey)) continue;
      const amount =
        typeof entry === 'number'
          ? entry
          : entry && typeof entry === 'object' && typeof entry.amount === 'number'
            ? entry.amount
            : 0;
      const updatedAt =
        entry && typeof entry === 'object' ? sanitizeTimestamp(entry.updatedAt, now) : now;
      if (!Number.isFinite(amount) || amount <= 0) continue;

      statements.push(
        db
          .prepare(
            `INSERT INTO monthly_budgets (workspace_id, month_key, amount, updated_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(workspace_id, month_key) DO UPDATE SET
               amount = excluded.amount,
               updated_at = excluded.updated_at
             WHERE excluded.updated_at >= monthly_budgets.updated_at`
          )
          .bind(workspaceId, monthKey, Math.round(amount), updatedAt)
      );
    }
  }

  // Upsert learned custom keywords
  if (body.customKeywords && typeof body.customKeywords === 'object') {
    for (const [keyword, entry] of Object.entries(body.customKeywords)) {
      const cleanKey = keyword.trim().slice(0, 120);
      if (!cleanKey) continue;
      const rawCat =
        typeof entry === 'string'
          ? entry
          : entry && typeof entry === 'object'
            ? entry.categoryId
            : '';
      const categoryId = sanitizeCategory(rawCat);
      const updatedAt =
        entry && typeof entry === 'object' ? sanitizeTimestamp(entry.updatedAt, now) : now;

      statements.push(
        db
          .prepare(
            `INSERT INTO custom_keywords (workspace_id, keyword, category_id, updated_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(workspace_id, keyword) DO UPDATE SET
               category_id = excluded.category_id,
               updated_at = excluded.updated_at
             WHERE excluded.updated_at >= custom_keywords.updated_at`
          )
          .bind(workspaceId, cleanKey, categoryId, updatedAt)
      );
    }
  }

  await runBatched(db, statements);
  return loadWorkspaceState(db, workspaceId);
}

async function handleResetWorkspace(db, workspaceId) {
  const now = Date.now();
  await db.batch([
    db.prepare('DELETE FROM expenses WHERE workspace_id = ?').bind(workspaceId),
    db.prepare('DELETE FROM monthly_budgets WHERE workspace_id = ?').bind(workspaceId),
    db.prepare('DELETE FROM custom_keywords WHERE workspace_id = ?').bind(workspaceId),
    db
      .prepare(
        `INSERT INTO workspaces (id, default_monthly_budget, theme, settings_updated_at, created_at, updated_at)
         VALUES (?, ?, 'system', ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           default_monthly_budget = ?,
           theme = 'system',
           settings_updated_at = ?,
           updated_at = ?`
      )
      .bind(workspaceId, DEFAULT_BUDGET, now, now, now, DEFAULT_BUDGET, now, now),
  ]);
  return { ok: true, serverTime: now };
}

export default {
  async fetch(request, env) {
    const startedAt = Date.now();
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    let status = 200;
    try {
      if (pathname === '/api/health' && request.method === 'GET') {
        const ping = await env.DB.prepare('SELECT 1 AS ok').first();
        return jsonResponse({
          ok: ping?.ok === 1,
          service: 'chi-tieu-3s-api',
          database: 'chi-tieu-3s-db',
          serverTime: Date.now(),
        });
      }

      if (pathname === '/api/state' || pathname === '/api/sync' || pathname === '/api/workspace') {
        const workspaceId = await deriveWorkspaceId(request.headers.get('X-Sync-Key'));
        if (!workspaceId) {
          status = 401;
          return jsonResponse(
            { error: 'Thiếu hoặc sai định dạng X-Sync-Key (cần ít nhất 6 ký tự).' },
            401
          );
        }

        if (pathname === '/api/state' && request.method === 'GET') {
          const state = await loadWorkspaceState(env.DB, workspaceId);
          return jsonResponse(state);
        }

        if (pathname === '/api/sync' && request.method === 'POST') {
          const body = await readJsonBody(request);
          const merged = await handleSync(env.DB, workspaceId, body);
          return jsonResponse(merged);
        }

        if (pathname === '/api/workspace' && request.method === 'DELETE') {
          const result = await handleResetWorkspace(env.DB, workspaceId);
          return jsonResponse(result);
        }

        status = 405;
        return jsonResponse({ error: 'Method Not Allowed' }, 405);
      }

      status = 404;
      return jsonResponse({ error: 'Not Found' }, 404);
    } catch (error) {
      if (error instanceof Error && error.message === 'PAYLOAD_TOO_LARGE') {
        status = 413;
        return jsonResponse({ error: 'Dữ liệu đồng bộ quá lớn (tối đa 1MB).' }, 413);
      }
      if (error instanceof SyntaxError) {
        status = 400;
        return jsonResponse({ error: 'JSON không hợp lệ.' }, 400);
      }
      status = 500;
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'request_failed',
          method: request.method,
          path: pathname,
          message: error instanceof Error ? error.message : String(error),
        })
      );
      return jsonResponse({ error: 'Lỗi máy chủ Cloudflare D1.' }, 500);
    } finally {
      console.log(
        JSON.stringify({
          level: 'info',
          event: 'request_completed',
          method: request.method,
          path: pathname,
          status,
          durationMs: Date.now() - startedAt,
        })
      );
    }
  },
};
