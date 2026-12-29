import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SETTINGS_CATEGORIES,
  categoryForSetting,
  parseSettingsCallback,
  settingsCategory,
} from "../src/settingsMenu.js";

// The 19 toggle keys in BOT_SETTING_DEFS (index.js), audited against source
// below so a new toggle cannot silently miss a category.
const EXPECTED_KEYS = [
  "dm_search", "search_quota", "morning", "group_ai", "dm_ai", "channel_ai",
  "rich", "secretary", "autodelete", "member_search_unlimited", "spam_filter",
  "foreign_script_filter", "member_tags", "channel_menu", "missing_notify",
  "group_search", "author_follow", "missing_threshold_alert", "weekly_popular",
];

test("every setting key is in exactly one category", () => {
  const placed = SETTINGS_CATEGORIES.flatMap((category) => category.keys);
  assert.equal(placed.length, EXPECTED_KEYS.length);
  assert.deepEqual([...placed].sort(), [...EXPECTED_KEYS].sort());
  assert.equal(new Set(placed).size, placed.length);
  for (const key of EXPECTED_KEYS) assert.ok(categoryForSetting(key), key);
  assert.equal(categoryForSetting("nope"), null);
});

test("BOT_SETTING_DEFS in index.js matches the category mapping", () => {
  const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  const block = source.match(/const BOT_SETTING_DEFS = \[([\s\S]*?)\n\];/);
  assert.ok(block, "BOT_SETTING_DEFS block found");
  const keys = [...block[1].matchAll(/\["([a-z_]+)",/g)].map((match) => match[1]);
  assert.deepEqual([...keys].sort(), [...EXPECTED_KEYS].sort());
});

test("category titles match the approved mockup", () => {
  assert.deepEqual(SETTINGS_CATEGORIES.map((category) => category.title), [
    "📚 စာအုပ်ရှာဖွေမှု",
    "🤖 AI",
    "👥 Group စီမံမှု",
    "❤️ Channel DM",
    "✨ အသွင်အပြင်",
  ]);
  assert.equal(settingsCategory("search").title, "📚 စာအုပ်ရှာဖွေမှု");
  assert.equal(settingsCategory("nope"), null);
});

test("new grouped callbacks parse", () => {
  assert.deepEqual(parseSettingsCallback("setting:home"), { kind: "home" });
  assert.deepEqual(parseSettingsCallback("setting:cat:ai"), { kind: "category", category: "ai" });
  assert.equal(parseSettingsCallback("setting:cat:nope"), null);
  assert.equal(parseSettingsCallback("setting:cat:"), null);
});

test("legacy callbacks from old messages still parse to their category", () => {
  assert.deepEqual(parseSettingsCallback("setting:back"), { kind: "home" });
  assert.deepEqual(parseSettingsCallback("setting:toggle:group_search"),
    { kind: "toggle", key: "group_search", category: "search" });
  assert.deepEqual(parseSettingsCallback("setting:toggle:rich"),
    { kind: "toggle", key: "rich", category: "look" });
  assert.deepEqual(parseSettingsCallback("setting:toggle:unknown_key"),
    { kind: "toggle", key: "unknown_key", category: null });
  assert.deepEqual(parseSettingsCallback("setting:quota:5"),
    { kind: "quota", value: 5, category: "search" });
  assert.deepEqual(parseSettingsCallback("setting:secretary_limit:30"),
    { kind: "secretary_limit", value: 30, category: "ai" });
  assert.deepEqual(parseSettingsCallback("setting:spam_words"),
    { kind: "spam_words", category: "group" });
  assert.deepEqual(parseSettingsCallback("setting:channel_missing_text"),
    { kind: "channel_missing_text", category: "search" });
  assert.equal(parseSettingsCallback("menu:random"), null);
  assert.equal(parseSettingsCallback(""), null);
  assert.equal(parseSettingsCallback(undefined), null);
});
