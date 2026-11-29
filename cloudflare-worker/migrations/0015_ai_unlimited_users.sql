CREATE TABLE IF NOT EXISTS ai_unlimited_users (
  user_id TEXT PRIMARY KEY,
  username TEXT,
  added_by TEXT NOT NULL,
  added_at INTEGER NOT NULL
);
