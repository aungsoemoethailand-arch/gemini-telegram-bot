-- The TheBookR channel direct-messages chat was stored as a
-- "supergroup" (its Telegram chat.type) before rememberChat learned
-- to persist is_direct_messages chats as "channel_dm". Relabel that
-- one row so group broadcast lists (weekly popular announcement,
-- morning greeting, /connects, /missing admin check) exclude it.
-- The row itself is kept; no data is deleted. Idempotent: a second
-- run matches no rows.
UPDATE connected_chats SET chat_type='channel_dm'
WHERE chat_id=-2072117460323 AND chat_type IN ('group','supergroup');
