-- Cloudflare D1 Schema for Sổ Chi Tiêu 3 Giây (Zero-Friction Expense PWA)
-- Durable cloud storage with per-workspace isolation & LWW offline-first sync

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  default_monthly_budget INTEGER NOT NULL DEFAULT 5000000 CHECK (default_monthly_budget > 0),
  theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('system', 'light', 'dark')),
  settings_updated_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  category_id TEXT NOT NULL CHECK (category_id IN ('food', 'cafe', 'transport', 'shopping', 'bills', 'health', 'entertainment', 'other')),
  note TEXT NOT NULL DEFAULT '',
  raw_input TEXT NOT NULL DEFAULT '',
  date_key TEXT NOT NULL,
  month_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_expenses_workspace_month
  ON expenses (workspace_id, month_key, date_key DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_expenses_workspace_updated
  ON expenses (workspace_id, updated_at);

CREATE TABLE IF NOT EXISTS monthly_budgets (
  workspace_id TEXT NOT NULL,
  month_key TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, month_key),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS custom_keywords (
  workspace_id TEXT NOT NULL,
  keyword TEXT NOT NULL,
  category_id TEXT NOT NULL CHECK (category_id IN ('food', 'cafe', 'transport', 'shopping', 'bills', 'health', 'entertainment', 'other')),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, keyword),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
