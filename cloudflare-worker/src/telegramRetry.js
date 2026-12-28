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
