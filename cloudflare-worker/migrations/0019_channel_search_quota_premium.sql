CREATE TABLE IF NOT EXISTS channel_search_daily_usage (
  user_id TEXT NOT NULL,
  usage_day TEXT NOT NULL,
  search_count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, usage_day)
);

CREATE TABLE IF NOT EXISTS channel_search_premium_users (
  user_id TEXT PRIMARY KEY,
  username TEXT,
  added_by TEXT NOT NULL,
  added_at INTEGER NOT NULL
);
