CREATE TABLE IF NOT EXISTS group_bots (
  group_chat_id TEXT NOT NULL,
  bot_id TEXT NOT NULL,
  username TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL DEFAULT '',
  added_by TEXT NOT NULL DEFAULT '',
  added_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  PRIMARY KEY (group_chat_id, bot_id)
);

CREATE TABLE IF NOT EXISTS bot_add_violations (
  group_chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  last_violation INTEGER NOT NULL,
  PRIMARY KEY (group_chat_id, user_id)
);
