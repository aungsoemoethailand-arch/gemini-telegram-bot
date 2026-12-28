import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  groupMissingRequests,
  isExactMissingMatch,
  missingConfirmationBlocks,
  missingRequestDecision,
  missingCandidateKeys,
  missingPermissionDecision,
  paginate,
} from "../src/missingRequests.js";

test("candidate keys cover title, author, both orders and aliases", () => {
  const keys = missingCandidateKeys({
    titleKey: "စာအုပ်",
    authorKey: "စာရေးသူ",
    authorAliasKeys: ["ကလောင်"],
  });
  assert.ok(keys.includes("စာအုပ်"));
  assert.ok(keys.includes("စာရေးသူ"));
  assert.ok(keys.includes("စာရေးသူစာအုပ်"));
  assert.ok(keys.includes("စာအုပ်စာရေးသူ"));
  assert.ok(keys.includes("ကလောင်"));
  assert.ok(keys.includes("ကလောင်စာအုပ်"));
});

test("exact match only: near/fuzzy titles do not notify", () => {
  const keys = missingCandidateKeys({ titleKey: "abcdef", authorKey: "author" });
  assert.equal(isExactMissingMatch("abcdef", keys), true);
  assert.equal(isExactMissingMatch("authorabcdef", keys), true);
  assert.equal(isExactMissingMatch("abcdeg", keys), false);
  assert.equal(isExactMissingMatch("abcde", keys), false);
  assert.equal(isExactMissingMatch("", keys), false);
});

test("grouping counts distinct users once and sorts by requesters then latest", () => {
  const groups = groupMissingRequests([
    { query_key: "a", query_text: "A", user_id: "1", request_count: 3, last_requested_at: 100 },
    { query_key: "a", query_text: "A", user_id: "1", request_count: 1, last_requested_at: 200 },
    { query_key: "a", query_text: "A", user_id: "2", request_count: 1, last_requested_at: 150 },
    { query_key: "b", query_text: "B", user_id: "3", request_count: 1, last_requested_at: 999 },
    { query_key: "c", query_text: "C", user_id: "4", request_count: 1, last_requested_at: 500 },
    { query_key: "c", query_text: "C", user_id: "5", request_count: 1, last_requested_at: 600 },
  ]);
  assert.equal(groups[0].queryKey, "c"); // 2 users, latest 600
  assert.equal(groups[1].queryKey, "a"); // 2 distinct users (user 1 twice), latest 200
  assert.equal(groups[1].distinctUsers, 2);
  assert.equal(groups[1].totalRequests, 5);
  assert.equal(groups[2].queryKey, "b");
});

test("permission: owner and group admins only, never Channel DM", () => {
  assert.equal(missingPermissionDecision({ isOwner: true, chatKind: "group" }), true);
  assert.equal(missingPermissionDecision({ isOwner: true, chatKind: "private" }), true);
  assert.equal(missingPermissionDecision({ isOwner: true, chatKind: "channel_dm" }), false);
  assert.equal(missingPermissionDecision({ chatKind: "group", groupStatus: "administrator" }), true);
  assert.equal(missingPermissionDecision({ chatKind: "group", groupStatus: "creator" }), true);
  assert.equal(missingPermissionDecision({ chatKind: "group", senderChatIsGroup: true }), true);
  assert.equal(missingPermissionDecision({ chatKind: "group", isAnonymousAdmin: true }), true);
  assert.equal(missingPermissionDecision({ chatKind: "group", groupStatus: "member" }), false);
  assert.equal(missingPermissionDecision({ chatKind: "private", anyConnectedGroupAdmin: true }), true);
  assert.equal(missingPermissionDecision({ chatKind: "private", anyConnectedGroupAdmin: false }), false);
  assert.equal(missingPermissionDecision({ chatKind: "channel_dm", groupStatus: "creator" }), false);
  assert.equal(missingPermissionDecision({ chatKind: "other", isOwner: true }), false);
});

test("pagination clamps page and slices", () => {
  const items = Array.from({ length: 12 }, (_, i) => i + 1);
  assert.deepEqual(paginate(items, 0, 5).items, [1, 2, 3, 4, 5]);
  assert.deepEqual(paginate(items, 2, 5).items, [11, 12]);
  assert.equal(paginate(items, 99, 5).page, 2);
  assert.equal(paginate([], 0, 5).pageCount, 1);
});

test("migration creates request + prompt tables idempotently with dedupe constraint", () => {
  const sql = readFileSync(new URL("../migrations/0025_missing_book_requests.sql", import.meta.url), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS missing_book_requests/);
  assert.match(sql, /UNIQUE\(query_key, user_id\)/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS missing_book_request_prompts/);
  assert.doesNotMatch(sql, /DROP|DELETE FROM/i);
});

test("repeat tap while pending is idempotent, re-request after cancel counts", () => {
  assert.equal(missingRequestDecision(null), "create");
  assert.equal(missingRequestDecision(undefined), "create");
  assert.equal(missingRequestDecision("pending"), "already-pending");
  assert.equal(missingRequestDecision("cancelled"), "reactivate");
  assert.equal(missingRequestDecision("dismissed"), "reactivate");
  assert.equal(missingRequestDecision("notified"), "reactivate");
});

test("confirmation blocks consume request button, keep cancel + Menu, no slash command", () => {
  const blocks = missingConfirmationBlocks({ id: 9, query_text: "ဆန်းလွင်" });
  const text = JSON.stringify(blocks);
  assert.match(text, /တောင်းဆိုမှု မှတ်ထားပြီရှင်/);
  assert.match(text, /Menu > 🔔 တောင်းထားတဲ့စာအုပ်များ/);
  assert.doesNotMatch(text, /myrequests/);
  assert.doesNotMatch(text, /miss:req/);
  const callbacks = blocks.flatMap((b) => (b.buttons || []).map((x) => x.callback_data));
  assert.deepEqual(callbacks, ["miss:cancel:9", "menu:home"]);
});
