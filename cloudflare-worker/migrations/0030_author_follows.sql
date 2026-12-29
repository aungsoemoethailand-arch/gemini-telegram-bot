-- 0030: Author Follow for Channel DM (approved mockup 2026-12-29).
-- One row per user + normalized author key; following is idempotent via the
-- unique constraint. author_follow_notifications is the claim/dedupe log so
-- re-imports or edits of the same book never notify the same user twice.
-- No production rows are deleted. Weekly D1 backup already exists
-- (Drive "Muse Telegram Bot Backup"); this migration only adds tables.

CREATE TABLE IF NOT EXISTS author_follows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  author_key TEXT NOT NULL,
  author_display TEXT NOT NULL DEFAULT '',
  chat_id TEXT NOT NULL DEFAULT '',
  topic_id INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, author_key)
);
CREATE INDEX IF NOT EXISTS idx_author_follows_author_key
  ON author_follows(author_key);
CREATE INDEX IF NOT EXISTS idx_author_follows_user_created
  ON author_follows(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS author_follow_notifications (
  user_id TEXT NOT NULL,
  book_key TEXT NOT NULL,
  author_key TEXT NOT NULL DEFAULT '',
  notified_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, book_key)
);
