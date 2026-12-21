CREATE TABLE IF NOT EXISTS spam_word_violations (
  group_chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  last_violation INTEGER NOT NULL,
  PRIMARY KEY (group_chat_id, user_id)
);
