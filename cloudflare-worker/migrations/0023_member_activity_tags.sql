CREATE TABLE IF NOT EXISTS group_member_activity (
  group_chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  message_count INTEGER NOT NULL DEFAULT 0,
  last_message_at INTEGER NOT NULL,
  current_tag TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (group_chat_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_group_member_activity_rank
  ON group_member_activity(group_chat_id, message_count DESC);
