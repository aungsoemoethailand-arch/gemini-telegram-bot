-- 0028: My Shelf for the Channel DM menu feature.
-- One row per user + book; saving is idempotent via the primary key.
-- No production rows are deleted. Orphan rows for deleted books are
-- skipped at read time with a JOIN against books.

CREATE TABLE IF NOT EXISTS user_book_shelf (
  user_id TEXT NOT NULL,
  book_id INTEGER NOT NULL,
  chat_id TEXT NOT NULL DEFAULT '',
  direct_messages_topic_id INTEGER,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, book_id)
);

CREATE INDEX IF NOT EXISTS idx_user_book_shelf_user_created
  ON user_book_shelf(user_id, created_at DESC);
