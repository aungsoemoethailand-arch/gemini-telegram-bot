import assert from "node:assert/strict";
import test from "node:test";
import {
  CALLBACK_RATE_LIMIT,
  callbackRateDecision,
  capSearchQuery,
  missingPromptExpired,
  missingRequestCapDecision,
  morningGreetingWindowOpen,
  parseMuteSecondsValidated,
  spamStrikeCount,
} from "../src/yellowFixes.js";

test("callback rate: normal fast tapping passes, sustained flood is refused", () => {
  let stamps = [];
  const start = 1_000_000;
  // 30 taps inside a minute (fast paging/toggling) all pass.
  for (let i = 0; i < CALLBACK_RATE_LIMIT; i += 1) {
    const decision = callbackRateDecision(stamps, start + i * 1000);
    assert.equal(decision.allowed, true, `tap ${i + 1}`);
    stamps = decision.timestamps;
  }
  // 31st within the same rolling minute is refused and not recorded.
  const refused = callbackRateDecision(stamps, start + 30_000);
  assert.equal(refused.allowed, false);
  assert.equal(refused.timestamps.length, CALLBACK_RATE_LIMIT);
  // Once the oldest taps age out of the window, tapping works again.
  const later = callbackRateDecision(stamps, start + 61_000);
  assert.equal(later.allowed, true);
  // Garbage state never crashes or blocks.
  assert.equal(callbackRateDecision(null, start).allowed, true);
  assert.equal(callbackRateDecision(["x", NaN], start).allowed, true);
});

test("spam strikes decay after 30 days", () => {
  const now = 1_800_000_000;
  assert.equal(spamStrikeCount(null, now), 1);
  assert.equal(spamStrikeCount({ count: 1, last_violation: now - 3600 }, now), 2);
  assert.equal(spamStrikeCount({ count: 2, last_violation: now - 29 * 86400 }, now), 3);
  // Third strike years later restarts at 1 instead of kicking.
  assert.equal(spamStrikeCount({ count: 2, last_violation: now - 31 * 86400 }, now), 1);
  assert.equal(spamStrikeCount({ count: 5, last_violation: now - 3 * 365 * 86400 }, now), 1);
});

test("mute duration: 0/negative/garbage rejected, huge clamped, never permanent", () => {
  assert.equal(parseMuteSecondsValidated("0m"), null);
  assert.equal(parseMuteSecondsValidated("0"), null);
  assert.equal(parseMuteSecondsValidated("-5m"), null);
  assert.equal(parseMuteSecondsValidated("abc"), null);
  assert.equal(parseMuteSecondsValidated(""), null);
  assert.equal(parseMuteSecondsValidated("30m"), 1800);
  assert.equal(parseMuteSecondsValidated("2h"), 7200);
  assert.equal(parseMuteSecondsValidated("1d"), 86400);
  assert.equal(parseMuteSecondsValidated("45"), 2700);
  assert.equal(parseMuteSecondsValidated("9999d"), 30 * 86400);
});

test("morning window: 07:00-07:30 Myanmar inclusive only", () => {
  assert.equal(morningGreetingWindowOpen({ hour: 7, minute: 0 }), true);
  assert.equal(morningGreetingWindowOpen({ hour: 7, minute: 4 }), true);
  assert.equal(morningGreetingWindowOpen({ hour: 7, minute: 30 }), true);
  assert.equal(morningGreetingWindowOpen({ hour: 7, minute: 31 }), false);
  assert.equal(morningGreetingWindowOpen({ hour: 6, minute: 59 }), false);
  assert.equal(morningGreetingWindowOpen({ hour: 12, minute: 0 }), false);
});

test("search query capped at 200 chars", () => {
  assert.equal(capSearchQuery("စာအုပ်"), "စာအုပ်");
  assert.equal(capSearchQuery("x".repeat(4096)).length, 200);
  assert.equal(capSearchQuery(null), "");
});

test("missing prompt expiry and per-user pending cap", () => {
  const now = 1_800_000_000;
  assert.equal(missingPromptExpired(now - 3600, now), false);
  assert.equal(missingPromptExpired(now - 31 * 86400, now), true);
  assert.equal(missingPromptExpired(0, now), true);
  assert.equal(missingRequestCapDecision({ pendingCount: 19, decision: "create" }).allowed, true);
  assert.equal(missingRequestCapDecision({ pendingCount: 20, decision: "create" }).allowed, false);
  assert.equal(missingRequestCapDecision({ pendingCount: 20, decision: "reactivate" }).allowed, false);
  // Re-tapping an already-pending request is idempotent, never capped.
  assert.equal(missingRequestCapDecision({ pendingCount: 20, decision: "already-pending" }).allowed, true);
});
