import assert from "node:assert/strict";
import test from "node:test";
import {
  LIST_DIVIDER,
  actionButton,
  bookListLabel,
  htmlItemLines,
  itemButtonsRow,
  navButtonsRow,
  numberedListText,
  pushRichItem,
  pushRichRow,
  readButton,
  richButtonRow,
  richItemBlocks,
  shelfButton,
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

test("per-book row is [📖 ဖတ်ရန်][❤️ သိမ်းမယ်], saved shows 💔 ဖယ်မယ်", () => {
  assert.deepEqual(
    itemButtonsRow([readButton("https://t.me/a"), shelfButton(false, "shelf:toggle:11:qabc.0")]),
    [
      { text: "📖 ဖတ်ရန်", url: "https://t.me/a" },
      { text: "❤️ သိမ်းမယ်", callback_data: "shelf:toggle:11:qabc.0" },
    ],
  );
  assert.equal(shelfButton(true, "shelf:toggle:11:qabc.0").text, "💔 ဖယ်မယ်");
  // Group/Bot DM: read button only, missing link drops out.
  assert.deepEqual(itemButtonsRow([readButton("https://t.me/a"), null]), [
    { text: "📖 ဖတ်ရန်", url: "https://t.me/a" },
  ]);
  assert.equal(readButton(""), null);
  assert.equal(shelfButton(false, ""), null);
});

test("action buttons carry full Style A labels", () => {
  assert.deepEqual(actionButton("❌ ပယ်ဖျက်မယ်", "miss:cancel:9:list0"),
    { text: "❌ ပယ်ဖျက်မယ်", callback_data: "miss:cancel:9:list0" });
  assert.equal(actionButton("🗑️ ဖြုတ်မယ်", "author:remove:4:1").text, "🗑️ ဖြုတ်မယ်");
  assert.equal(actionButton("🗑️ ပယ်မယ်", "miss:dismiss:t").text, "🗑️ ပယ်မယ်");
  assert.equal(actionButton("🔔 စောင့်ကြည့်မယ်", "author:toggle:1:a0").text, "🔔 စောင့်ကြည့်မယ်");
  assert.equal(actionButton("🔕 ဖြုတ်မယ်", "author:toggle:1:a0").text, "🔕 ဖြုတ်မယ်");
  assert.equal(actionButton("🗑️ ဖယ်မယ်", ""), null);
});

test("rich item is divider + numbered label + sub, then its button row", () => {
  const blocks = richItemBlocks({
    number: 6,
    label: "ငှက်ကလေး",
    sub: "❤️ လူ ၄ ယောက် သိမ်းထားပါတယ်",
    buttons: [readButton("https://t.me/a"), shelfButton(true, "shelf:toggle:9:h1")],
  });
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].type, "paragraph");
  assert.equal(blocks[0].text, `${LIST_DIVIDER}\n6. ငှက်ကလေး\n❤️ လူ ၄ ယောက် သိမ်းထားပါတယ်`);
  assert.equal(blocks[1].type, "buttons");
  assert.deepEqual(blocks[1].buttons.map((b) => b.text), ["📖 ဖတ်ရန်", "💔 ဖယ်မယ်"]);
  // No buttons: text block only, page-2 numbering preserved.
  const textOnly = richItemBlocks({ number: 10, label: "x" });
  assert.equal(textOnly.length, 1);
  assert.ok(textOnly[0].text.endsWith("10. x"));
  const all = [];
  pushRichItem(all, { number: 1, label: "a", buttons: [readButton("https://t.me/a")] });
  pushRichItem(all, { number: 2, label: "b", buttons: [] });
  assert.equal(all.length, 3);
});

test("html item lines mirror divider + bold label + sub", () => {
  assert.deepEqual(htmlItemLines({ number: 7, label: "ငှက်ကလေး", sub: "စာအုပ် ၃ အုပ်" }),
    [LIST_DIVIDER, "<b>7. ငှက်ကလေး</b>", "စာအုပ် ၃ အုပ်"]);
  assert.deepEqual(htmlItemLines({ number: 1, label: "a" }), [LIST_DIVIDER, "<b>1. a</b>"]);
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
  const row = itemButtonsRow([readButton("https://t.me/a"), shelfButton(false, "shelf:toggle:1")]);
  const block = richButtonRow(row);
  assert.equal(block.type, "buttons");
  assert.equal(block.buttons.length, 2);
  assert.equal(richButtonRow([]), null);
  const blocks = [];
  pushRichRow(blocks, []);
  pushRichRow(blocks, row);
  assert.equal(blocks.length, 1);
});
