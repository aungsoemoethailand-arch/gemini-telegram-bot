// Pure retry-decision helpers for Telegram Bot API calls.
// Kept dependency-free so they can be unit-tested with plain Node.
//
// Policy:
// - HTTP 429 (or error_code 429): Telegram did NOT execute the request, so
//   retrying is safe for every method, including sends (no duplicates).
//   Wait parameters.retry_after seconds, but never longer than the total
//   wait budget; if Telegram asks for a longer wait than the budget, do
//   not retry early (that would just earn another 429) — fail and let the
//   caller's own retry path (cron sweep, next update) handle it.
// - Transient 5xx / network errors: retry ONLY idempotent methods.
//   sendMessage/sendRichMessage/sendPoll etc. are never blind-retried on
//   timeout/network ambiguity because the first attempt may have landed
//   and a retry would duplicate the message.
// - 400/401/403/404 and other 4xx: never retry; the request itself is bad.
// - At most 3 attempts total, and total waiting is capped so a webhook
//   handler running under waitUntil is not held excessively.

export const TELEGRAM_MAX_ATTEMPTS = 3;
export const TELEGRAM_MAX_TOTAL_WAIT_MS = 20000;
export const TELEGRAM_MAX_SINGLE_WAIT_MS = 30000;

// Methods that can be safely repeated after an ambiguous failure:
// reads, edits/deletes of a known message, callback answers, and
// state-setting calls where repeating sets the same state again.
const IDEMPOTENT_METHODS = new Set([
  "getMe",
  "getChat",
  "getChatMember",
  "getWebhookInfo",
  "getFile",
  "answerCallbackQuery",
  "answerInlineQuery",
  "editMessageText",
  "deleteMessage",
  "setChatMemberTag",
  "setWebhook",
  "sendChatAction",
]);

export function isIdempotentTelegramMethod(method) {
  return IDEMPOTENT_METHODS.has(String(method || ""));
}

// Benign Telegram 400s that must never throw or alert the owner:
// - Re-tapping a button that re-renders identical content: Telegram
//   rejects the no-op edit with "message is not modified". The message
//   already shows exactly what we wanted, so this is success.
// - Stale buttons on a message that was deleted or can no longer be
//   edited ("message to edit not found" / "message can't be edited"):
//   nothing to fix, and sending a replacement would duplicate.
// - Deleting an already-deleted message ("message to delete not found").
// - Answering a callback query Telegram already expired ("query is too
//   old and response timeout expired or query ID is invalid").
// Everything else (other 400s, 401/403/404, 5xx) stays a real error.
const EDIT_METHODS = new Set([
  "editMessageText",
  "editMessageReplyMarkup",
  "editMessageCaption",
  "editMessageMedia",
  "editMessageLiveLocation",
]);

export function classifyBenignTelegramError({ method, status, errorCode, description } = {}) {
  const code = Number(errorCode || status || 0);
  if (code !== 400) return null;
  const text = String(description || "").toLowerCase();
  if (!text) return null;
  const name = String(method || "");
  if (EDIT_METHODS.has(name)) {
    if (text.includes("message is not modified")) return "message_not_modified";
    if (text.includes("message to edit not found")) return "message_to_edit_not_found";
    if (text.includes("message can't be edited") || text.includes("message can not be edited") || text.includes("message cannot be edited")) {
      return "message_cannot_be_edited";
    }
    return null;
  }
  if (name === "deleteMessage" && text.includes("message to delete not found")) {
    return "message_to_delete_not_found";
  }
  if (name === "answerCallbackQuery" && (text.includes("query is too old") || text.includes("response timeout expired") || text.includes("query id is invalid"))) {
    return "callback_query_expired";
  }
  return null;
}

// Same benign classes recognised from a thrown Error message, as a
// second line of defence in the owner-alert path for any caller that
// somehow bypasses the telegram() helper.
export function isBenignTelegramErrorMessage(error) {
  const text = String(error?.message || error || "").toLowerCase();
  if (!text.includes("http 400")) return false;
  return text.includes("message is not modified")
    || text.includes("message to edit not found")
    || text.includes("message can't be edited")
    || text.includes("message can not be edited")
    || text.includes("message cannot be edited")
    || text.includes("message to delete not found")
    || text.includes("query is too old")
    || text.includes("response timeout expired");
}

// Decide whether a failed attempt may be retried, and after how long.
// attempt is the 1-based number of the attempt that just failed.
// Provide either { status, errorCode, retryAfterSeconds } for an HTTP
// response, or { networkError: true } for a fetch throw / timeout.
export function decideTelegramRetry({
  method,
  attempt,
  status,
  errorCode,
  retryAfterSeconds,
  networkError = false,
  totalWaitedMs = 0,
} = {}) {
  const no = (reason) => ({ retry: false, delayMs: 0, reason });
  if (!Number.isFinite(attempt) || attempt < 1 || attempt >= TELEGRAM_MAX_ATTEMPTS) {
    return no("max_attempts");
  }
  const remainingMs = TELEGRAM_MAX_TOTAL_WAIT_MS - Math.max(0, totalWaitedMs || 0);
  if (remainingMs <= 0) return no("wait_budget_exhausted");

  const code = Number(errorCode || status || 0);
  if (code === 429) {
    const retryAfter = Number(retryAfterSeconds);
    // Telegram normally sends retry_after; default to a short wait.
    const wantedMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000;
    if (wantedMs > TELEGRAM_MAX_SINGLE_WAIT_MS || wantedMs > remainingMs) {
      return no("retry_after_too_long");
    }
    return { retry: true, delayMs: wantedMs, reason: "rate_limited" };
  }

  const transient = networkError === true || (code >= 500 && code <= 599);
  if (!transient) return no("not_retryable");
  if (!isIdempotentTelegramMethod(method)) return no("not_idempotent");

  const backoffMs = Math.min(500 * 2 ** (attempt - 1), remainingMs);
  return { retry: true, delayMs: backoffMs, reason: networkError ? "network" : "server_error" };
}
