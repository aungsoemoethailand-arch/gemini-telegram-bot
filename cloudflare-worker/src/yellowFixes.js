// Pure helpers for the 2026-12-29 yellow (should-fix) bundle.
// Kept dependency-free so they can be unit-tested with plain Node.

// --- Callback tap flooding -------------------------------------------------
// Normal use (paging, toggling, menu hopping) is a handful of taps; a
// sustained flood is what drains D1/Worker quota. Sliding window per user:
// 30 taps per rolling minute, burst included. Owner is exempt (checked by
// the caller, who knows the admin id).
export const CALLBACK_RATE_LIMIT = 30;
export const CALLBACK_RATE_WINDOW_MS = 60_000;

export function callbackRateDecision(timestamps, nowMs, limit = CALLBACK_RATE_LIMIT, windowMs = CALLBACK_RATE_WINDOW_MS) {
  const now = Number(nowMs) || 0;
  const recent = (Array.isArray(timestamps) ? timestamps : [])
    .map(Number)
    .filter((at) => Number.isFinite(at) && now - at < windowMs && at <= now);
  if (recent.length >= limit) return { allowed: false, timestamps: recent };
  return { allowed: true, timestamps: [...recent, now] };
}

// --- Spam-word strikes ------------------------------------------------------
// Strikes decay: a violation more than 30 days after the previous one starts
// again at 1, so a third strike years later never kicks. The SQL in
// index.js mirrors this with a CASE on last_violation.
export const SPAM_STRIKE_DECAY_SECONDS = 30 * 86400;

export function spamStrikeCount(existing, nowSeconds) {
  const count = Number(existing?.count || 0);
  const last = Number(existing?.last_violation || 0);
  if (!count || !last || nowSeconds - last > SPAM_STRIKE_DECAY_SECONDS) return 1;
  return count + 1;
}

// --- /mute duration ---------------------------------------------------------
// Returns seconds, or null for anything invalid (0, negative, garbage) so
// the caller can reply with usage instead of muting forever by accident.
// Telegram treats until_date in the past / >366 days as permanent, so the
// result is clamped to 30 days max and never 0.
export const MUTE_MAX_SECONDS = 30 * 86400;

export function parseMuteSecondsValidated(value) {
  const match = String(value ?? "").trim().match(/^(\d+)(m|h|d)?$/i);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!amount || amount <= 0) return null;
  const unit = { m: 60, h: 3600, d: 86400 }[(match[2] || "m").toLowerCase()] || 60;
  return Math.min(MUTE_MAX_SECONDS, amount * unit);
}

// --- Morning greeting window ------------------------------------------------
// Cron fires 07:00 Myanmar; a late cron (up to 07:30) must still send.
// Once-per-day is guaranteed by the morning_greetings reservation row, so
// widening the window can never double-send.
export function morningGreetingWindowOpen(clock) {
  return Number(clock?.hour) === 7 && Number(clock?.minute) <= 30;
}

// --- Search query length cap ------------------------------------------------
// Catalog titles/authors are far shorter than this; longer input is
// truncated before normalize/fuzzy so a 4,096-char paste cannot burn CPU.
export const SEARCH_QUERY_MAX_CHARS = 200;

export function capSearchQuery(query, maxChars = SEARCH_QUERY_MAX_CHARS) {
  const text = String(query || "");
  return text.length > maxChars ? text.slice(0, maxChars) : text;
}

// --- Missing-book requests --------------------------------------------------
// Prompt tokens (the 🔔 button) expire after 30 days and are pruned by the
// existing cron prune; pending requests per user are capped so one user
// cannot flood /missing or the notify sweep.
export const MISSING_PROMPT_TTL_SECONDS = 30 * 86400;
export const MISSING_PENDING_CAP_PER_USER = 20;

export function missingPromptExpired(createdAtSeconds, nowSeconds) {
  const created = Number(createdAtSeconds || 0);
  return !created || nowSeconds - created > MISSING_PROMPT_TTL_SECONDS;
}

// already-pending re-taps never count against the cap (idempotent refresh).
export function missingRequestCapDecision({ pendingCount = 0, decision = "create" } = {}) {
  if (decision === "already-pending") return { allowed: true };
  return { allowed: Number(pendingCount || 0) < MISSING_PENDING_CAP_PER_USER };
}
