import assert from "node:assert/strict";
import test from "node:test";
import {
  TELEGRAM_MAX_ATTEMPTS,
  TELEGRAM_MAX_TOTAL_WAIT_MS,
  classifyBenignTelegramError,
  decideTelegramRetry,
  isBenignTelegramErrorMessage,
  isIdempotentTelegramMethod,
} from "../src/telegramRetry.js";

test("429 retries any method after retry_after, including sends", () => {
  for (const method of ["sendMessage", "sendRichMessage", "editMessageText", "getMe"]) {
    const decision = decideTelegramRetry({ method, attempt: 1, status: 429, errorCode: 429, retryAfterSeconds: 3 });
    assert.deepEqual(decision, { retry: true, delayMs: 3000, reason: "rate_limited" });
  }
});

test("429 without retry_after waits a short default", () => {
  const decision = decideTelegramRetry({ method: "sendMessage", attempt: 1, status: 429 });
  assert.equal(decision.retry, true);
  assert.equal(decision.delayMs, 1000);
});

test("429 with retry_after beyond the wait budget is not retried early", () => {
  const decision = decideTelegramRetry({ method: "sendMessage", attempt: 1, status: 429, retryAfterSeconds: 60 });
  assert.equal(decision.retry, false);
  assert.equal(decision.reason, "retry_after_too_long");
});

test("429 retry respects remaining total wait budget", () => {
  const decision = decideTelegramRetry({
    method: "sendMessage", attempt: 2, status: 429, retryAfterSeconds: 10,
    totalWaitedMs: TELEGRAM_MAX_TOTAL_WAIT_MS - 5000,
  });
  assert.equal(decision.retry, false);
  const ok = decideTelegramRetry({
    method: "sendMessage", attempt: 2, status: 429, retryAfterSeconds: 4,
    totalWaitedMs: TELEGRAM_MAX_TOTAL_WAIT_MS - 5000,
  });
  assert.deepEqual(ok, { retry: true, delayMs: 4000, reason: "rate_limited" });
});

test("attempts are capped", () => {
  for (const attempt of [TELEGRAM_MAX_ATTEMPTS, TELEGRAM_MAX_ATTEMPTS + 1]) {
    const decision = decideTelegramRetry({ method: "getMe", attempt, status: 429, retryAfterSeconds: 1 });
    assert.equal(decision.retry, false);
    assert.equal(decision.reason, "max_attempts");
  }
});

test("400/401/403/404 are never retried", () => {
  for (const status of [400, 401, 403, 404]) {
    const decision = decideTelegramRetry({ method: "getMe", attempt: 1, status, errorCode: status });
    assert.equal(decision.retry, false);
    assert.equal(decision.reason, "not_retryable");
  }
});

test("5xx retries idempotent methods with backoff", () => {
  assert.deepEqual(
    decideTelegramRetry({ method: "getChatMember", attempt: 1, status: 502 }),
    { retry: true, delayMs: 500, reason: "server_error" },
  );
  assert.deepEqual(
    decideTelegramRetry({ method: "editMessageText", attempt: 2, status: 500 }),
    { retry: true, delayMs: 1000, reason: "server_error" },
  );
  for (const method of ["answerCallbackQuery", "deleteMessage", "setChatMemberTag", "getWebhookInfo"]) {
    assert.equal(decideTelegramRetry({ method, attempt: 1, status: 503 }).retry, true, method);
  }
});

test("5xx does not retry sends (duplicate risk)", () => {
  for (const method of ["sendMessage", "sendRichMessage", "sendPoll", "banChatMember"]) {
    const decision = decideTelegramRetry({ method, attempt: 1, status: 500 });
    assert.equal(decision.retry, false, method);
    assert.equal(decision.reason, "not_idempotent", method);
  }
});

test("network error / timeout retries idempotent only, never sends", () => {
  assert.equal(decideTelegramRetry({ method: "getMe", attempt: 1, networkError: true }).retry, true);
  const send = decideTelegramRetry({ method: "sendMessage", attempt: 1, networkError: true });
  assert.equal(send.retry, false);
  assert.equal(send.reason, "not_idempotent");
});

test("idempotent allowlist", () => {
  assert.equal(isIdempotentTelegramMethod("getMe"), true);
  assert.equal(isIdempotentTelegramMethod("sendMessage"), false);
  assert.equal(isIdempotentTelegramMethod(""), false);
  assert.equal(isIdempotentTelegramMethod(undefined), false);
});

test("benign: re-tap no-op edit (message is not modified) is success class", () => {
  const description = "Bad Request: message is not modified: specified new message content and reply markup are exactly the same as a current content and reply markup of the message";
  for (const method of ["editMessageText", "editMessageReplyMarkup", "editMessageCaption", "editMessageMedia"]) {
    assert.equal(
      classifyBenignTelegramError({ method, status: 400, errorCode: 400, description }),
      "message_not_modified",
      method,
    );
  }
});

test("benign: stale edit targets and already-deleted messages", () => {
  assert.equal(classifyBenignTelegramError({ method: "editMessageText", status: 400, description: "Bad Request: message to edit not found" }), "message_to_edit_not_found");
  assert.equal(classifyBenignTelegramError({ method: "editMessageText", status: 400, description: "Bad Request: message can't be edited" }), "message_cannot_be_edited");
  assert.equal(classifyBenignTelegramError({ method: "deleteMessage", status: 400, description: "Bad Request: message to delete not found" }), "message_to_delete_not_found");
});

test("benign: expired callback query answer", () => {
  assert.equal(
    classifyBenignTelegramError({ method: "answerCallbackQuery", status: 400, description: "Bad Request: query is too old and response timeout expired or query ID is invalid" }),
    "callback_query_expired",
  );
});

test("not benign: other 400s and wrong method/status still error", () => {
  // Real request bugs must keep alerting.
  assert.equal(classifyBenignTelegramError({ method: "editMessageText", status: 400, description: "Bad Request: can't parse entities" }), null);
  assert.equal(classifyBenignTelegramError({ method: "sendMessage", status: 400, description: "Bad Request: message is not modified" }), null);
  assert.equal(classifyBenignTelegramError({ method: "editMessageText", status: 403, description: "Forbidden: message is not modified" }), null);
  assert.equal(classifyBenignTelegramError({ method: "editMessageText", status: 400, description: "" }), null);
  assert.equal(classifyBenignTelegramError({}), null);
});

test("benign error-message guard for the owner-alert path", () => {
  assert.equal(isBenignTelegramErrorMessage(new Error("Telegram editMessageText HTTP 400: Bad Request: message is not modified: specified new message content")), true);
  assert.equal(isBenignTelegramErrorMessage(new Error("Telegram answerCallbackQuery HTTP 400: Bad Request: query is too old and response timeout expired or query ID is invalid")), true);
  assert.equal(isBenignTelegramErrorMessage(new Error("Telegram sendMessage HTTP 400: Bad Request: chat not found")), false);
  assert.equal(isBenignTelegramErrorMessage(new Error("Telegram editMessageText HTTP 500: Internal Server Error")), false);
  assert.equal(isBenignTelegramErrorMessage(null), false);
});
