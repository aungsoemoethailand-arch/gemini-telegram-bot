-- Owner error-alert throttle state (survives isolate restarts).
CREATE TABLE IF NOT EXISTS owner_error_alerts (
  signature TEXT PRIMARY KEY,
  last_alert_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS owner_error_alert_daily (
  alert_day TEXT PRIMARY KEY,
  alert_count INTEGER NOT NULL DEFAULT 0
);

-- Global secretary auto-reply counter (one row, id = 1).
CREATE TABLE IF NOT EXISTS secretary_global_rate (
  id INTEGER PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  reply_count INTEGER NOT NULL DEFAULT 0
);

-- Indexes for the 90-day log prune (log-like tables only).
CREATE INDEX IF NOT EXISTS idx_search_sessions_created ON search_sessions(created_at);
CREATE INDEX IF NOT EXISTS idx_channel_search_daily_usage_updated ON channel_search_daily_usage(updated_at);
CREATE INDEX IF NOT EXISTS idx_ai_daily_usage_updated ON ai_daily_usage(updated_at);
CREATE INDEX IF NOT EXISTS idx_action_logs_created ON action_logs(created_at);
