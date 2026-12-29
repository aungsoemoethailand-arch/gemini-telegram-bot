import assert from "node:assert/strict";
import test from "node:test";
import {
  bookListLabel,
  htmlListLines,
  navButtonsRow,
  numberedActionButtons,
  numberedListText,
  pushRichList,
  pushRichRow,
  resolveListChatType,
  richButtonRow,
  richListBlock,
  shelfAction,
} from "../src/listCard.js";

test("numbered list text keeps global numbering on page 2", () => {
  assert.equal(numberedListText(["က", "ခ", "ဂ"], 6), "6. က\n7. ခ\n8. ဂ");
  assert.equal(numberedListText(["a"]), "1. a");
  assert.equal(numberedListText([]), "");
});

test("author search labels carry no author repeat and no category", () => {
  const book = { title: "ရယ်မောခြင်းပေါင်းချုပ်", author: "မင်းလူ", category: "ရသ" };
  assert.equal(bookListLabel(book, { authorOnly: true }), "ရယ်မောခြင်းပေါင်းချုပ်");
  assert.equal(bookListLabel(book), "ရယ်မောခြင်းပေါင်းချုပ် — မင်းလူ");
  assert.equal(bookListLabel({ title: "x" }), "x");
});

test("Style C rich list: one paragraph, numbered title links, sub lines", () => {
  const block = richListBlock([
    { number: 6, label: "ငှက်ကလေး", url: "https://t.me/a", sub: "❤️ လူ ၄ ယောက် သိမ်းထားပါတယ်" },
    { number: 7, label: "စာအုပ် — စာရေးသူ" },
  ]);
  assert.equal(block.type, "paragraph");
  assert.deepEqual(block.text, [
    "6. ",
    { type: "url", text: "ငှက်ကလေး", url: "https://t.me/a" },
    "\n   ❤️ လူ ၄ ယောက် သိမ်းထားပါတယ်",
    "\n",
    "7. ",
    "စာအုပ် — စာရေးသူ",
  ]);
  assert.equal(richListBlock([]), null);
  const blocks = [];
  pushRichList(blocks, [{ number: 1, label: "a", url: "https://t.me/a" }]);
  assert.equal(blocks.length, 1);
});

test("Style C action row: numbered ❤️/💔/🗑️/❌/🔔, missing drops out", () => {
  assert.deepEqual(
    numberedActionButtons([
      shelfAction(false, 6, "shelf:toggle:11:qabc.1"),
      shelfAction(true, 7, "shelf:toggle:12:qabc.1"),
      null,
      { icon: "🗑️", number: 8, callback: "shelf:remove:13:1" },
      { icon: "❌", number: 9, callback: "" },
    ]),
    [
      { text: "❤️ 6", callback_data: "shelf:toggle:11:qabc.1" },
      { text: "💔 7", callback_data: "shelf:toggle:12:qabc.1" },
      { text: "🗑️ 8", callback_data: "shelf:remove:13:1" },
    ],
  );
  assert.equal(shelfAction(false, 1, ""), null);
  assert.deepEqual(numberedActionButtons([]), []);
});

test("html list lines mirror title links and escape href", () => {
  assert.deepEqual(
    htmlListLines([
      { number: 6, label: "ငှက်ကလေး", url: "https://t.me/a?x=1&y=2", sub: "စာအုပ် ၃ အုပ်" },
      { number: 7, label: "b" },
    ]),
    [
      '6. <a href="https://t.me/a?x=1&amp;y=2">ငှက်ကလေး</a>',
      "   စာအုပ် ၃ အုပ်",
      "7. b",
    ],
  );
});

test("bottom nav row matches mockup labels and omits missing routes", () => {
  assert.deepEqual(
    navButtonsRow({ prevCallback: "search:t:0", nextCallback: "search:t:2", homeCallback: "menu:home" }).map((b) => b.text),
    ["⬅️ အရင်", "နောက် ➡️", "🏠 Menu"],
  );
  assert.deepEqual(navButtonsRow({ nextCallback: "search:t:1" }).map((b) => b.text), ["နောက် ➡️"]);
  assert.deepEqual(navButtonsRow({}), []);
});

test("rich row block holds the whole row in one buttons block", () => {
  const row = numberedActionButtons([shelfAction(false, 1, "shelf:toggle:1")]);
  const block = richButtonRow(row);
  assert.equal(block.type, "buttons");
  assert.equal(block.buttons.length, 1);
  assert.equal(richButtonRow([]), null);
  const blocks = [];
  pushRichRow(blocks, []);
  pushRichRow(blocks, row);
  assert.equal(blocks.length, 1);
});

// Regression (owner video 2026-12-29): Channel DM search page 2 lost
// ❤️/🔔/🏠 Menu because the callback message omitted the DM flag and
// topic, so pagination re-rendered as a private chat. The chat type
// stored with the list must win over that broken detection.
test("pagination keeps stored Channel DM context on page 2+", () => {
  assert.equal(resolveListChatType("channel_dm", "private"), "channel_dm");
  assert.equal(resolveListChatType("channel_dm", "channel"), "channel_dm");
  assert.equal(resolveListChatType("group", "private"), "group");
  assert.equal(resolveListChatType("", "channel_dm"), "channel_dm");
  assert.equal(resolveListChatType(undefined, "private"), "private");
  assert.equal(resolveListChatType("bogus", ""), "private");
});

test("pagination surfaces carry their render context (source regression)", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  // Search session stores chatType; page callback resolves stored first.
  assert.ok(source.includes('chatType: speaker?.chatType || "private"'));
  assert.ok(source.includes("resolveListChatType(storedChatType, searchChatType(message))"));
  // Catalog/category nav callbacks carry the Channel DM flag.
  assert.ok(source.includes('catalog:${kind}:${safePage + 1}${shelf ? ":d" : ""}'));
  assert.ok(source.includes('cat:${safePage + 1}${chatType === "channel_dm" ? ":d" : ""}'));
  assert.ok(source.includes("catalog:(authors|books):(\\d+)(:d)?"));
  // Every callback refreshes runtime settings before rendering.
  assert.ok(source.includes("async function handleCallback(env, query) {\n  await refreshRuntimeSettings(env)"));
  // Style C everywhere: no Style A per-item divider rows remain.
  assert.ok(!source.includes("pushRichItem"));
  assert.ok(source.includes("pushRichList(blocks, visible.map"));
});
