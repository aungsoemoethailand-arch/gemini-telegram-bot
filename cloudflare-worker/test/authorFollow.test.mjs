import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  AUTHOR_FOLLOW_CAP,
  authorBookKey,
  authorFollowButtonLabel,
  authorFollowCapDecision,
  isAuthorFollowMatch,
  parseAuthorFollowCallback,
  planAuthorNotifications,
} from "../src/authorFollow.js";

test("author follow callbacks parse (list/toggle contexts/remove)", () => {
  assert.deepEqual(parseAuthorFollowCallback("menu:authors"), { kind: "list", page: 0 });
  assert.deepEqual(parseAuthorFollowCallback("menu:authors:2"), { kind: "list", page: 2 });
  assert.deepEqual(parseAuthorFollowCallback("author:toggle:42"),
    { kind: "toggle", bookId: 42, context: "" });
  assert.deepEqual(parseAuthorFollowCallback("author:toggle:42:qabc123.1"),
    { kind: "toggle", bookId: 42, context: "q", contextToken: "abc123", contextValue: 1 });
  assert.deepEqual(parseAuthorFollowCallback("author:toggle:42:a3"),
    { kind: "toggle", bookId: 42, context: "a", contextValue: 3 });
  assert.deepEqual(parseAuthorFollowCallback("author:remove:7:1"),
    { kind: "remove", followId: 7, page: 1 });
  assert.equal(parseAuthorFollowCallback("author:toggle:abc"), null);
  assert.equal(parseAuthorFollowCallback("menu:home"), null);
  assert.equal(parseAuthorFollowCallback(""), null);
  assert.equal(parseAuthorFollowCallback(undefined), null);
});

test("button labels match the approved mockup", () => {
  assert.equal(authorFollowButtonLabel("ဂျူး", false),
    "🔔 ဂျူး စာအုပ်အသစ် ရရင် အကြောင်းကြားပါ");
  assert.equal(authorFollowButtonLabel("ဂျူး", true),
    "🔕 ဂျူး စောင့်ကြည့်တာ ဖြုတ်မယ်");
});

test("follow cap is 50 and never blocks unfollow/already-following", () => {
  assert.equal(AUTHOR_FOLLOW_CAP, 50);
  assert.equal(authorFollowCapDecision({ count: 49 }).allowed, true);
  assert.equal(authorFollowCapDecision({ count: 50 }).allowed, false);
  assert.equal(authorFollowCapDecision({ count: 50, alreadyFollowing: true }).allowed, true);
});

test("exact author/alias match only, never fuzzy", () => {
  assert.equal(isAuthorFollowMatch("ဂျူ", ["ဂျူ", "ဂျူးအခြား"]), true);
  assert.equal(isAuthorFollowMatch("ဂျူးအခြား", ["ဂျူ", "ဂျူးအခြား"]), true);
  assert.equal(isAuthorFollowMatch("ဂျူ", ["ဂျူးကြီး"]), false);
  assert.equal(isAuthorFollowMatch("", ["ဂျူ"]), false);
  assert.equal(isAuthorFollowMatch("ဂျူ", []), false);
});

test("book dedupe key needs title and author", () => {
  assert.equal(authorBookKey("အမှတ်တရ", "ဂျူ"), "ဂျူ|အမှတ်တရ");
  assert.equal(authorBookKey("", "ဂျူ"), "");
  assert.equal(authorBookKey("အမှတ်တရ", ""), "");
});

test("bulk plan: 5 individual per user, rest one summary, dupes collapsed", () => {
  const matches = [];
  for (let i = 0; i < 8; i += 1) matches.push({ user_id: "1", book_key: `a|t${i}` });
  matches.push({ user_id: "1", book_key: "a|t0" }); // duplicate pair
  matches.push({ user_id: "2", book_key: "a|t0" });
  const plans = planAuthorNotifications(matches);
  assert.equal(plans.length, 2);
  assert.equal(plans[0].individual.length, 5);
  assert.equal(plans[0].summary.length, 3);
  assert.equal(plans[1].individual.length, 1);
  assert.equal(plans[1].summary.length, 0);
  assert.deepEqual(planAuthorNotifications([]), []);
});

test("index.js wires menu order, settings toggle and Channel-DM-only guards", () => {
  const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  const menu = source.match(/function channelMenuButtons[\s\S]*?\n\}/)[0];
  const order = ["menu:random", "menu:shelf:0", "menu:popular", "menu:requests",
    "menu:authors", "menu:apphelp"].map((key) => menu.indexOf(key));
  assert.ok(order.every((index) => index >= 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(source.includes('"author_follow", "👤 စာရေးဆရာ စောင့်ကြည့်စနစ်"'));
  assert.ok(source.includes("notifyAuthorFollowersForRecords(env, imported)"));
  // Notification target comes only from the follow row (Channel DM chat/topic).
  assert.ok(source.includes("direct_messages_topic_id: target.topic_id"));
});
