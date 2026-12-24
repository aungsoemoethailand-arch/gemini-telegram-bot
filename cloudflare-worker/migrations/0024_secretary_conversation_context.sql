CREATE TABLE IF NOT EXISTS secretary_conversation_context (
  connection_id TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  messages_json TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (connection_id, chat_id)
);

CREATE INDEX IF NOT EXISTS idx_secretary_context_updated
  ON secretary_conversation_context(updated_at);
