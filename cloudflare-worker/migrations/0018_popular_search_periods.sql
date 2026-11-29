CREATE TABLE IF NOT EXISTS popular_search_periods (
  scope TEXT NOT NULL,
  period_type TEXT NOT NULL,
  period_key TEXT NOT NULL,
  search_key TEXT NOT NULL,
  query_text TEXT NOT NULL,
  total_searches INTEGER NOT NULL DEFAULT 0,
  last_searched_at INTEGER NOT NULL,
  PRIMARY KEY (scope, period_type, period_key, search_key)
);

CREATE TABLE IF NOT EXISTS popular_search_period_users (
  scope TEXT NOT NULL,
  period_type TEXT NOT NULL,
  period_key TEXT NOT NULL,
  search_key TEXT NOT NULL,
  user_id TEXT NOT NULL,
  search_count INTEGER NOT NULL DEFAULT 0,
  last_searched_at INTEGER NOT NULL,
  PRIMARY KEY (scope, period_type, period_key, search_key, user_id)
);

CREATE INDEX IF NOT EXISTS idx_popular_search_periods_lookup
  ON popular_search_periods(scope, period_type, period_key, total_searches DESC);

CREATE INDEX IF NOT EXISTS idx_popular_search_period_users_lookup
  ON popular_search_period_users(scope, period_type, period_key, search_key);
