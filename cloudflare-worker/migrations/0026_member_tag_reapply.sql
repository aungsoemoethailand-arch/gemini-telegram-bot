-- Telegram removes a member's native tag when they leave or are banned/kicked,
-- but group_member_activity.current_tag kept claiming the tag was applied, so
-- rejoined members never got their tag back until the next level threshold.
-- tag_needs_reapply marks rows whose earned tag must be silently reapplied.
-- Existing tagged rows are flagged once so currently-affected members heal on
-- their next message or via the bounded cron sweep. No rows or counts deleted.
ALTER TABLE group_member_activity ADD COLUMN tag_needs_reapply INTEGER NOT NULL DEFAULT 0;

UPDATE group_member_activity SET tag_needs_reapply = 1 WHERE current_tag <> '';

CREATE INDEX IF NOT EXISTS idx_group_member_activity_tag_reapply
  ON group_member_activity(tag_needs_reapply, last_message_at DESC);
