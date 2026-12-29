-- 0033: weekly popular-books group announcement dedupe. One reservation
-- row per group per announced week (week_key = the Monday of the week
-- being announced), mirroring morning_greetings: the row is claimed
-- before sending and deleted on send failure so a later cron the same
-- Monday can retry, while a successful send can never repeat that week.
-- No production rows are deleted.

CREATE TABLE IF NOT EXISTS weekly_popular_announcements (
  chat_id TEXT NOT NULL,
  week_key TEXT NOT NULL,
  message_id INTEGER,
  sent_at INTEGER NOT NULL,
  PRIMARY KEY (chat_id, week_key)
);
