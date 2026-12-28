import assert from "node:assert/strict";
import test from "node:test";
import {
  PRUNE_TABLES,
  errorAlertSignature,
  helpKindForCommand,
  pruneCutoffSeconds,
  sanitizeErrorMessage,
  secretaryHourlyLimit,
  secretaryLimitDecision,
  shouldSendErrorAlert,
} from "../src/opsBundle.js";

test("error signature collapses ids and numbers", () => {
  const a = errorAlertSignature("cron:cleanup", new Error("D1 error 123456789 at https://x.example/secret"));
  const b = errorAlertSignature("cron:cleanup", new Error("D1 error 987654321 at https://y.example/other"));
  assert.equal(a, b);
  assert.ok(!a.includes("123456789"));
});

test("sanitize strips urls and long ids", () => {
  const text = sanitizeErrorMessage(new Error("failed https://api.telegram.org/bot123456789:abc for 7930855703"));
  assert.ok(!text.includes("telegram.org"));
  assert.ok(!text.includes("7930855703"));
});

test("alert throttle: hourly per signature and daily cap", () => {
  const now = 1_000_000;
  assert.equal(shouldSendErrorAlert({ lastAlertAt: 0, alertsToday: 0, nowSeconds: now }), true);
  assert.equal(shouldSendErrorAlert({ lastAlertAt: now - 60, alertsToday: 1, nowSeconds: now }), false);
  assert.equal(shouldSendErrorAlert({ lastAlertAt: now - 3600, alertsToday: 1, nowSeconds: now }), true);
  assert.equal(shouldSendErrorAlert({ lastAlertAt: 0, alertsToday: 10, nowSeconds: now }), false);
});

test("secretary limit defaults to 30, settings selector wins", () => {
  assert.equal(secretaryHourlyLimit(undefined, "0"), 30);
  assert.equal(secretaryHourlyLimit(undefined, "45"), 45);
  assert.equal(secretaryHourlyLimit("10", "0"), 10);
  assert.equal(secretaryHourlyLimit("0", "0"), 0);
  assert.equal(secretaryHourlyLimit("999", "0"), 30);
});

test("secretary limit decision windows", () => {
  const now = 1_000_000;
  assert.deepEqual(
    secretaryLimitDecision({ windowStartedAt: now - 7200, replyCount: 99, nowSeconds: now, limit: 30 }),
    { allowed: true, windowStartedAt: now, replyCount: 1 },
  );
  assert.equal(secretaryLimitDecision({ windowStartedAt: now - 60, replyCount: 30, nowSeconds: now, limit: 30 }).allowed, false);
  assert.equal(secretaryLimitDecision({ windowStartedAt: now - 60, replyCount: 29, nowSeconds: now, limit: 30 }).allowed, true);
  assert.equal(secretaryLimitDecision({ windowStartedAt: now - 60, replyCount: 9999, nowSeconds: now, limit: 0 }).allowed, true);
});

test("help routing", () => {
  assert.equal(helpKindForCommand("/help", false), "user");
  assert.equal(helpKindForCommand("/adminhelp", true), "admin");
  assert.equal(helpKindForCommand("/adminhelp", false), "refused");
  assert.equal(helpKindForCommand("/books", true), null);
});

test("prune cutoff 90 days, protected tables excluded", () => {
  assert.equal(pruneCutoffSeconds(100 * 86400), 10 * 86400);
  const names = PRUNE_TABLES.map((entry) => entry.table);
  assert.deepEqual(names, ["search_sessions", "channel_search_daily_usage", "ai_daily_usage", "action_logs"]);
  for (const t of ["books","user_book_shelf","missing_book_requests","known_users","popular_searches","popular_search_users","group_member_activity"]) {
    assert.ok(!names.includes(t), t);
  }
});
