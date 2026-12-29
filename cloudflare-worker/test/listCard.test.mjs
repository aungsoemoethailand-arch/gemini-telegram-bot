import assert from "node:assert/strict";
import test from "node:test";
import {
  actionButtonsRow,
  bookListLabel,
  navButtonsRow,
  numberedListText,
  pushRichRow,
  readButtonsRow,
  richButtonRow,
  shelfButtonsRow,
} from "../src/listCard.js";

test("numbered list text keeps global numbering on page 2", () => {
  assert.equal(
    numberedListText(["က", "ခ", "ဂ"], 6),
    "6. က\n7. ခ\n8. ဂ",
  );
  assert.equal(numberedListText(["a"]), "1. a");
  assert.equal(numberedListText([]), "");
});

test("author search labels carry no author repeat and no category", () => {
  const book = { title: "ရယ်မောခြင်းပေါင်းချုပ်", author: "မင်းလူ", category: "ရသ" };
  assert.equal(bookListLabel(book, { authorOnly: true }), "ရယ်မောခြင်းပေါင်းချုပ်");
  assert.equal(bookListLabel(book), "ရယ်မောခြင်းပေါင်းချုပ် — မင်းလူ");
  assert.equal(bookListLabel({ title: "x" }), "x");
});

test("read row is one row of 📖 n buttons, skipping missing links", () => {
  const row = readButtonsRow([
    { number: 6, url: "https://t.me/a" },
    { number: 7, url: "" },
    { number: 8, url: "https://t.me/b" },
  ]);
  assert.deepEqual(row, [
    { text: "📖 6", url: "https://t.me/a" },
    { text: "📖 8", url: "https://t.me/b" },
  ]);
});

test("shelf row shows ❤️ n and 💔 n for saved books", () => {
  const row = shelfButtonsRow([
    { number: 1, saved: false, callback_data: "shelf:toggle:11:qabc.0" },
    { number: 2, saved: true, callback_data: "shelf:toggle:12:qabc.0" },
  ]);
  assert.deepEqual(row.map((b) => b.text), ["❤️ 1", "💔 2"]);
  assert.equal(row[1].callback_data, "shelf:toggle:12:qabc.0");
});

test("action rows number cancel/remove buttons", () => {
  assert.deepEqual(
    actionButtonsRow("❌", [{ number: 3, callback_data: "miss:cancel:9:list0" }]),
    [{ text: "❌ 3", callback_data: "miss:cancel:9:list0" }],
  );
  assert.deepEqual(
    actionButtonsRow("🗑️", [{ number: 10, callback_data: "author:remove:4:1" }]).map((b) => b.text),
    ["🗑️ 10"],
  );
});

test("bottom nav row matches mockup labels and omits missing routes", () => {
  assert.deepEqual(
    navButtonsRow({ prevCallback: "search:t:0", nextCallback: "search:t:2", homeCallback: "menu:home" }).map((b) => b.text),
    ["⬅️ အရင်", "နောက် ➡️", "🏠 Menu"],
  );
  // Group surface: no Menu button.
  assert.deepEqual(
    navButtonsRow({ nextCallback: "search:t:1" }).map((b) => b.text),
    ["နောက် ➡️"],
  );
  assert.deepEqual(navButtonsRow({}), []);
});

test("rich row block holds the whole row in one buttons block", () => {
  const buttons = readButtonsRow([
    { number: 1, url: "https://t.me/a" },
    { number: 2, url: "https://t.me/b" },
    { number: 3, url: "https://t.me/c" },
    { number: 4, url: "https://t.me/d" },
    { number: 5, url: "https://t.me/e" },
  ]);
  const block = richButtonRow(buttons);
  assert.equal(block.type, "buttons");
  assert.equal(block.buttons.length, 5);
  assert.equal(richButtonRow([]), null);
  const blocks = [];
  pushRichRow(blocks, []);
  pushRichRow(blocks, buttons);
  assert.equal(blocks.length, 1);
});
