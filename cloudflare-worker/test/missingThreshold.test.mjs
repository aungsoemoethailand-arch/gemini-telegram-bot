import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  MISSING_REQUEST_ALERT_THRESHOLD,
  missingThresholdAlertBlocks,
  missingThresholdDecision,
} from "../src/missingRequests.js";
import { categoryForSetting } from "../src/settingsMenu.js";

test("threshold is fixed at 5 distinct requesters", () => {
  assert.equal(MISSING_REQUEST_ALERT_THRESHOLD, 5);
});

test("crossing alerts once; repeat taps and same-user repeats do not re-alert", () => {
  // 4 distinct users: no alert yet.
  assert.equal(missingThresholdDecision({ distinctUsers: 4 }), "skip");
  // 5th distinct user crosses: alert.
  assert.equal(missingThresholdDecision({ distinctUsers: 5 }), "alert");
  // 6th user / repeat tap while already alerted: no second alert.
  assert.equal(missingThresholdDecision({ distinctUsers: 6, alreadyAlerted: true }), "skip");
  assert.equal(missingThresholdDecision({ distinctUsers: 5, alreadyAlerted: true }), "skip");
});

test("dropping below 5 resets so a later re-crossing alerts again", () => {
  // Cancel/dismiss/fulfilled drops pending distinct users below 5.
  assert.equal(missingThresholdDecision({ distinctUsers: 4, alreadyAlerted: true }), "reset");
  assert.equal(missingThresholdDecision({ distinctUsers: 0, alreadyAlerted: true }), "reset");
  // After reset (no claim), reaching 5 again alerts.
  assert.equal(missingThresholdDecision({ distinctUsers: 5, alreadyAlerted: false }), "alert");
  // Below threshold with no claim is a plain skip.
  assert.equal(missingThresholdDecision({ distinctUsers: 2 }), "skip");
});

test("toggle off never claims; sweep alerts after turning back on", () => {
  assert.equal(missingThresholdDecision({ distinctUsers: 7, enabled: false }), "skip");
  assert.equal(missingThresholdDecision({ distinctUsers: 7, enabled: true }), "alert");
  // Reset still happens while off so stale claims cannot block re-alerts.
  assert.equal(missingThresholdDecision({ distinctUsers: 1, alreadyAlerted: true, enabled: false }), "reset");
});

test("owner alert card wording: query, count, latest requester, /missing hint", () => {
  const blocks = missingThresholdAlertBlocks({
    queryText: "မရှိတဲ့စာအုပ်",
    distinctUsers: 5,
    latestRequesterLabel: "@thurain8920",
  });
  assert.equal(blocks[0].text, "🔔 တောင်းဆိုသူ များလာပါပြီ");
  assert.match(blocks[1].text, /မရှိတဲ့စာအုပ်/);
  assert.match(blocks[1].text, /လူ 5 ယောက်/);
  assert.match(blocks[1].text, /နောက်ဆုံး တောင်းသူ: @thurain8920/);
  assert.match(blocks[1].text, /\/missing/);
  const noLatest = missingThresholdAlertBlocks({ queryText: "X", distinctUsers: 6 });
  assert.doesNotMatch(noLatest[1].text, /နောက်ဆုံး တောင်းသူ/);
});

test("settings toggle lives in the 📚 search category, default on", () => {
  assert.equal(categoryForSetting("missing_threshold_alert"), "search");
  const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(source, /\["missing_threshold_alert", "🔔 တောင်းဆိုမှု သတိပေးချက် \(လူ ၅ ယောက်\)", "MISSING_THRESHOLD_ALERT_ENABLED"\]/);
  // Env default: not in the true-only/false-default sets, so unset = on.
  const redFixes = readFileSync(new URL("../src/redFixes.js", import.meta.url), "utf8");
  assert.doesNotMatch(redFixes, /MISSING_THRESHOLD_ALERT_ENABLED/);
});

test("wiring: tap path, cancel/dismiss reset, cron sweep, claim-first dedupe", () => {
  const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  // Only create/reactivate checks the crossing, never already-pending repeats.
  assert.match(source, /if \(decision !== "already-pending"\) \{\s*\n\s*await maybeAlertMissingThreshold/);
  // Distinct counting, same user repeat cannot inflate.
  assert.match(source, /COUNT\(DISTINCT user_id\) AS users FROM missing_book_requests WHERE query_key=\? AND status='pending'/);
  // Claim-first insert, send failure releases only our claim.
  assert.match(source, /INSERT INTO missing_threshold_alerts\(query_key,query_text,distinct_users,alerted_at\)[\s\S]*?ON CONFLICT\(query_key\) DO NOTHING/);
  assert.match(source, /if \(claimed\) \{/);
  // Cancel and dismiss clear/reset the claim.
  assert.match(source, /await resetMissingThresholdAlertIfBelow\(env, row\.query_key\);/);
  assert.match(source, /DELETE FROM missing_threshold_alerts WHERE query_key=\?"\)\s*\n\s*\.bind\(prompt\.query_key\)/);
  // Fulfilled import path resets candidate keys below threshold.
  assert.match(source, /for \(const key of candidateKeys\) await resetMissingThresholdAlertIfBelow\(env, key\);/);
  // Cron sweep with same dedupe.
  assert.match(source, /job\("missingThresholdSweep", sweepMissingThresholdAlerts\(env\)\)/);
  assert.match(source, /HAVING COUNT\(DISTINCT m\.user_id\) >= 5/);
  // Owner-only Bot DM surface.
  assert.match(source, /const ownerId = adminId\(env\);/);
});

test("migration 0032 creates dedupe table, deletes nothing", () => {
  const sql = readFileSync(new URL("../migrations/0032_missing_threshold_alerts.sql", import.meta.url), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS missing_threshold_alerts/);
  assert.match(sql, /query_key TEXT PRIMARY KEY/);
  assert.doesNotMatch(sql, /^\s*(DROP|DELETE)\b/im);
});
