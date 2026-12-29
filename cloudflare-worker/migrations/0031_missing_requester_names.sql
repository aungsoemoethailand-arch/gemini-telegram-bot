-- 0031: requester username/first_name on missing-book requests so the
-- owner/admin /missing list can show who asked. Usernames are shown only
-- on that owner+group-admin surface, never in Channel DM notifications.
-- Existing rows are backfilled from known_users where available.
-- No production rows are deleted.

ALTER TABLE missing_book_requests ADD COLUMN username TEXT NOT NULL DEFAULT '';
ALTER TABLE missing_book_requests ADD COLUMN first_name TEXT NOT NULL DEFAULT '';

UPDATE missing_book_requests
SET username = COALESCE((SELECT username FROM known_users WHERE CAST(known_users.user_id AS TEXT) = CAST(missing_book_requests.user_id AS TEXT)), ''),
    first_name = COALESCE((SELECT first_name FROM known_users WHERE CAST(known_users.user_id AS TEXT) = CAST(missing_book_requests.user_id AS TEXT)), '')
WHERE username = '' AND first_name = '';
