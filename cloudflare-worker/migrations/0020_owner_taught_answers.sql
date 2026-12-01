CREATE TABLE IF NOT EXISTS owner_taught_answers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trigger TEXT NOT NULL UNIQUE,
  answer TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_owner_taught_answers_trigger
  ON owner_taught_answers(trigger);
