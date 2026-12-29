-- 0032: owner alert dedupe for missing-book requests reaching 5 distinct
-- pending requesters. One row per query_key while alerted for the current
-- crossing; the row is deleted when pending requesters drop below 5
-- (cancel/dismiss/fulfilled) so a later re-crossing alerts again.
-- No production rows are deleted.

CREATE TABLE IF NOT EXISTS missing_threshold_alerts (
  query_key TEXT PRIMARY KEY,
  query_text TEXT NOT NULL DEFAULT '',
  distinct_users INTEGER NOT NULL DEFAULT 0,
  alerted_at INTEGER NOT NULL
);
