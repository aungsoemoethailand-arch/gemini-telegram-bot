// Pure layout helpers for Style A list cards (owner chose Style A over
// Style B, mockup widget-3980ce8d7553, 2026-12-29): heading + sub, a
// full-width follow button under the heading where relevant, then per
// item a divider + bold "1. title" and one button row beside that item
// ([📖 ဖတ်ရန်][❤️ သိမ်းမယ်]), and a bottom nav row. Rich "buttons"
// blocks already carry several buttons per row in production (popular
// tabs, nav rows), so each item row is one block whose buttons array
// holds the whole row.

export const LIST_DIVIDER = "────────────────";

export function numberedListText(labels, startNumber = 1) {
  return (Array.isArray(labels) ? labels : [])
    .map((label, index) => `${startNumber + index}. ${label}`)
    .join("\n");
}

// Book label: author searches repeat no author and no 🏷️ category line
// (the clutter the owner rejected); mixed results keep "title — author"
// so entries stay distinguishable.
export function bookListLabel(book, { authorOnly = false } = {}) {
  const title = String(book?.title || "ခေါင်းစဉ်မရှိ");
  const author = String(book?.author || "").trim();
  return authorOnly || !author ? title : `${title} — ${author}`;
}

export function readButton(url) {
  return url ? { text: "📖 ဖတ်ရန်", url: String(url) } : null;
}

export function shelfButton(saved, callbackData) {
  return callbackData
    ? { text: saved ? "💔 ဖယ်မယ်" : "❤️ သိမ်းမယ်", callback_data: callbackData }
    : null;
}

export function actionButton(label, callbackData) {
  return callbackData ? { text: label, callback_data: callbackData } : null;
}

// One item's button row, dropping missing actions (no link, no shelf).
export function itemButtonsRow(buttons) {
  return (Array.isArray(buttons) ? buttons : []).filter(Boolean);
}

// Rich blocks for one list item: divider + "N. label" (+ optional small
// sub line, e.g. popular counts), then its button row.
export function richItemBlocks({ number, label, sub = "", buttons = [] } = {}) {
  const blocks = [{
    type: "paragraph",
    text: `${LIST_DIVIDER}\n${number}. ${label}${sub ? `\n${sub}` : ""}`,
  }];
  const row = richButtonRow(itemButtonsRow(buttons));
  if (row) blocks.push(row);
  return blocks;
}

export function pushRichItem(blocks, item) {
  blocks.push(...richItemBlocks(item));
  return blocks;
}

// HTML fallback lines for one item; caller escapes label/sub first.
export function htmlItemLines({ number, label, sub = "" } = {}) {
  const lines = [LIST_DIVIDER, `<b>${number}. ${label}</b>`];
  if (sub) lines.push(sub);
  return lines;
}

// Bottom row from the mockup: ⬅️ အရင် / နောက် ➡️ / 🏠 Menu, each part
// present only when that route exists on the surface.
export function navButtonsRow({ prevCallback = "", nextCallback = "", homeCallback = "" } = {}) {
  const row = [];
  if (prevCallback) row.push({ text: "⬅️ အရင်", callback_data: prevCallback });
  if (nextCallback) row.push({ text: "နောက် ➡️", callback_data: nextCallback });
  if (homeCallback) row.push({ text: "🏠 Menu", callback_data: homeCallback });
  return row;
}

export function richButtonRow(buttons) {
  return Array.isArray(buttons) && buttons.length
    ? { type: "buttons", align: "center", buttons }
    : null;
}

export function pushRichRow(blocks, buttons) {
  const row = richButtonRow(buttons);
  if (row) blocks.push(row);
  return blocks;
}
