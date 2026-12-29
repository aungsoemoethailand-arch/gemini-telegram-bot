import assert from "node:assert/strict";
import test from "node:test";
import {
  bookListLabel,
  htmlItemRows,
  htmlItemSubLines,
  itemRowButtons,
  navButtonsRow,
  numberedListText,
  pushRichItems,
  pushRichRow,
  resolveListChatType,
  richButtonRow,
  shelfItemAction,
  truncateButtonText,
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

test("Style E row: wide 📖 title link beside small ❤️/💔 action", () => {
  assert.deepEqual(
    itemRowButtons({
      label: "📖 အင်နာကာရီနီနာ",
      url: "https://t.me/a",
      ...shelfItemAction(false, "shelf:toggle:11:qabc.1"),
    }),
    [
      { text: "📖 အင်နာကာရီနီနာ", url: "https://t.me/a" },
      { text: "❤️", callback_data: "shelf:toggle:11:qabc.1" },
    ],
  );
  assert.equal(
    itemRowButtons({ label: "📖 x", url: "https://t.me/a", ...shelfItemAction(true, "shelf:toggle:11") })[1].text,
    "💔",
  );
  // Group/Bot DM: wide button alone, full width.
  assert.deepEqual(itemRowButtons({ label: "📖 x", url: "https://t.me/a" }),
    [{ text: "📖 x", url: "https://t.me/a" }]);
  // No link (requests/authors): inert wide button + action.
  assert.deepEqual(
    itemRowButtons({ label: "🔔 ဂျူး", actionIcon: "❌", actionCallback: "miss:cancel:3:list0" }),
    [
      { text: "🔔 ဂျူး", callback_data: "noop" },
      { text: "❌", callback_data: "miss:cancel:3:list0" },
    ],
  );
  assert.deepEqual(shelfItemAction(false, ""), {});
});

test("long titles truncate with … inside the button cap", () => {
  const long = `📖 ${"က".repeat(100)}`;
  const text = truncateButtonText(long);
  assert.equal([...text].length, 60);
  assert.ok(text.endsWith("…"));
  assert.equal(truncateButtonText("📖 မျှော်"), "📖 မျှော်");
});

test("Style E rich blocks: one buttons row per item, sub above its row", () => {
  const blocks = [];
  pushRichItems(blocks, [
    { label: "📖 a", url: "https://t.me/a", sub: "❤️ လူ ၄ ယောက် သိမ်းထားပါတယ်", actionIcon: "❤️", actionCallback: "shelf:toggle:1:p0" },
    { label: "📖 b", url: "https://t.me/b" },
  ]);
  assert.deepEqual(blocks.map((b) => b.type), ["paragraph", "buttons", "buttons"]);
  assert.equal(blocks[1].buttons.length, 2);
  assert.equal(blocks[2].buttons.length, 1);
  assert.deepEqual(htmlItemRows([{ label: "📖 a", url: "https://t.me/a" }]),
    [[{ text: "📖 a", url: "https://t.me/a" }]]);
  assert.deepEqual(htmlItemSubLines([{ sub: "s1" }, {}, { sub: "s2" }]), ["s1", "s2"]);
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
  const block = richButtonRow([{ text: "🏠 Menu", callback_data: "menu:home" }]);
  assert.equal(block.type, "buttons");
  assert.equal(block.buttons.length, 1);
  assert.equal(richButtonRow([]), null);
  const blocks = [];
  pushRichRow(blocks, []);
  pushRichRow(blocks, [{ text: "🏠 Menu", callback_data: "menu:home" }]);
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

test("pagination surfaces carry context; Style E everywhere (source regression)", async () => {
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
  // Style E everywhere: no Style A/C list rendering remains.
  assert.ok(!source.includes("pushRichItem("));
  assert.ok(!source.includes("pushRichList"));
  assert.ok(!source.includes("numberedActionButtons"));
  assert.ok(source.includes("pushRichItems(blocks, visible.map"));
});
