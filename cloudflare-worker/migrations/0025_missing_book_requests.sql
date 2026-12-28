CREATE TABLE IF NOT EXISTS missing_book_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  query_key TEXT NOT NULL,
  query_text TEXT NOT NULL,
  user_id TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  topic_id INTEGER,
  status TEXT NOT NULL DEFAULT 'pending',
  request_count INTEGER NOT NULL DEFAULT 1,
  first_requested_at INTEGER NOT NULL,
  last_requested_at INTEGER NOT NULL,
  notified_at INTEGER,
  fulfilled_title TEXT NOT NULL DEFAULT '',
  fulfilled_author TEXT NOT NULL DEFAULT '',
  fulfilled_link TEXT NOT NULL DEFAULT '',
  notify_attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  dismissed_by TEXT NOT NULL DEFAULT '',
  dismissed_at INTEGER,
  UNIQUE(query_key, user_id)
);

CREATE INDEX IF NOT EXISTS idx_missing_book_requests_status_key
  ON missing_book_requests(status, query_key);

CREATE INDEX IF NOT EXISTS idx_missing_book_requests_status_last
  ON missing_book_requests(status, last_requested_at DESC);

CREATE INDEX IF NOT EXISTS idx_missing_book_requests_user_status
  ON missing_book_requests(user_id, status);

CREATE TABLE IF NOT EXISTS missing_book_request_prompts (
  token TEXT PRIMARY KEY,
  query_key TEXT NOT NULL,
  query_text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_missing_book_request_prompts_created
  ON missing_book_request_prompts(created_at);
