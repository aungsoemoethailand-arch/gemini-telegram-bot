CREATE TABLE IF NOT EXISTS popular_searches (
  scope TEXT NOT NULL,
  search_key TEXT NOT NULL,
  query_text TEXT NOT NULL,
  total_searches INTEGER NOT NULL DEFAULT 0,
  last_searched_at INTEGER NOT NULL,
  PRIMARY KEY (scope, search_key)
);

CREATE TABLE IF NOT EXISTS popular_search_users (
  scope TEXT NOT NULL,
  search_key TEXT NOT NULL,
  user_id TEXT NOT NULL,
  search_count INTEGER NOT NULL DEFAULT 0,
  last_searched_at INTEGER NOT NULL,
  PRIMARY KEY (scope, search_key, user_id)
);

CREATE INDEX IF NOT EXISTS idx_popular_searches_scope_total
  ON popular_searches(scope, total_searches DESC);
CREATE INDEX IF NOT EXISTS idx_popular_search_users_scope_key
  ON popular_search_users(scope, search_key);
