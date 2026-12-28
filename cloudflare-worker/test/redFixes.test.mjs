import test from "node:test";
import assert from "node:assert/strict";
import {
  chunkHelpText,
  isAllowedChannelPost,
  isMeaningfulQuery,
  parseAdminHelpCallback,
  removeCommandRoute,
  reportThrottleDecision,
  settingEnvDefault,
} from "../src/redFixes.js";

test("setting defaults match effective behaviour", () => {
  assert.equal(settingEnvDefault({}, "GROUP_SPAM_FILTER_ENABLED"), false);
  assert.equal(settingEnvDefault({ GROUP_SPAM_FILTER_ENABLED: "true" }, "GROUP_SPAM_FILTER_ENABLED"), true);
  assert.equal(settingEnvDefault({}, "ENABLE_RICH_MESSAGES"), false);
  assert.equal(settingEnvDefault({ ENABLE_RICH_MESSAGES: "true" }, "ENABLE_RICH_MESSAGES"), true);
  assert.equal(settingEnvDefault({}, "GROUP_AI_ENABLED"), false);
  assert.equal(settingEnvDefault({}, "SEARCH_QUOTA_ENABLED"), true);
  assert.equal(settingEnvDefault({ SEARCH_QUOTA_ENABLED: "false" }, "SEARCH_QUOTA_ENABLED"), false);
  assert.equal(settingEnvDefault({ MEMBER_SEARCH_UNLIMITED: "0" }, "MEMBER_SEARCH_UNLIMITED"), false);
  assert.equal(settingEnvDefault({}, "AUTO_DELETE_ENABLED"), true);
  assert.equal(settingEnvDefault({}, "GROUP_SEARCH_ENABLED"), false);
  assert.equal(settingEnvDefault({ GROUP_SEARCH_ENABLED: "true" }, "GROUP_SEARCH_ENABLED"), true);
});

test("admin help chunks stay under Telegram limit", () => {
  const text = Array.from({ length: 200 }, (_, i) => `line ${i} ${"x".repeat(60)}`).join("\n");
  const chunks = chunkHelpText(text);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) assert.ok(chunk.length <= 3200);
  assert.equal(chunks.join("\n"), text);
  assert.equal(parseAdminHelpCallback("adminhelp:2"), 2);
  assert.equal(parseAdminHelpCallback("adminhelp:x"), null);
});

test("punctuation-only queries are not meaningful", () => {
  assert.equal(isMeaningfulQuery("!!!"), false);
  assert.equal(isMeaningfulQuery("???"), false);
  assert.equal(isMeaningfulQuery(""), false);
  assert.equal(isMeaningfulQuery("ဂျူး"), true);
  assert.equal(isMeaningfulQuery("abc123"), true);
});

test("only the book channel may import", () => {
  assert.equal(isAllowedChannelPost({ chat: { type: "channel", username: "TheBookR" } }, {}), true);
  assert.equal(isAllowedChannelPost({ chat: { type: "channel", username: "thebookr" } }, {}), true);
  assert.equal(isAllowedChannelPost({ chat: { type: "channel", username: "OtherChannel" } }, {}), false);
  assert.equal(isAllowedChannelPost({ chat: { type: "channel" } }, {}), false);
  assert.equal(isAllowedChannelPost({ chat: { type: "supergroup", username: "TheBookR" } }, {}), false);
  assert.equal(isAllowedChannelPost({ chat: { type: "channel", id: -1001, username: "x" } }, { CATALOG_CHANNEL_ID: "-1001" }), true);
  assert.equal(isAllowedChannelPost({ chat: { type: "channel", id: -1002, username: "TheBookR" } }, { CATALOG_CHANNEL_ID: "-1001" }), false);
});

test("report throttle and remove routing", () => {
  assert.equal(reportThrottleDecision(0, 1000).allowed, true);
  assert.equal(reportThrottleDecision(900, 1000).allowed, false);
  assert.equal(reportThrottleDecision(900, 1300).allowed, true);
  assert.equal(removeCommandRoute("supergroup"), "moderation");
  assert.equal(removeCommandRoute("private"), "allowed_user");
});
