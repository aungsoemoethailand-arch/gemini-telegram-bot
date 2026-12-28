-- 0027: foreign-script offense tracking + normalized search columns.
-- No production rows are deleted. normalized_* / is_review are backfilled
-- by the deploy step and maintained by saveRecords() on every write.

CREATE TABLE IF NOT EXISTS foreign_script_violations (
  group_chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  first_violation INTEGER NOT NULL,
  last_violation INTEGER NOT NULL,
  last_message_id TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (group_chat_id, user_id)
);

ALTER TABLE books ADD COLUMN normalized_title TEXT NOT NULL DEFAULT '';
ALTER TABLE books ADD COLUMN normalized_author TEXT NOT NULL DEFAULT '';
ALTER TABLE books ADD COLUMN is_review INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_books_normalized_title ON books(normalized_title);
CREATE INDEX IF NOT EXISTS idx_books_normalized_author ON books(normalized_author);
CREATE INDEX IF NOT EXISTS idx_books_is_review ON books(is_review);
