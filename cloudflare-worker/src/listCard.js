// Pure layout helpers for Style C list cards (owner chose Style C,
// mockup widget-d3a6ec4bb347, 2026-12-29): heading + sub, a full-width
// follow button under the heading where relevant, then one line per
// book — "1. title" with the title itself a tappable link — and one
// compact action row (❤️ 1 … ❤️ 5) under the list, then the bottom
// nav row. Rich blocks cannot put a callback button inline beside
// paragraph text or inside a table cell (cells are inline formatting
// only, buttons are their own block), so the numbered action row is
// the closest faithful rendering of the mockup's right-hand ❤️.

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

// One paragraph block holding the whole numbered list. Items with a
// url render their label as a RichText url entity (tappable title);
// an optional sub line (popular counts, author book counts) sits
// under its item. Global numbering is the caller's numbers, so page 2
// keeps 6..10.
export function richListBlock(items) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return null;
  const text = [];
  list.forEach((item, index) => {
    if (index) text.push("\n");
    text.push(`${item.number}. `);
    text.push(item.url
      ? { type: "url", text: String(item.label || ""), url: String(item.url) }
      : String(item.label || ""));
    if (item.sub) text.push(`\n   ${item.sub}`);
  });
  return { type: "paragraph", text };
}

export function pushRichList(blocks, items) {
  const block = richListBlock(items);
  if (block) blocks.push(block);
  return blocks;
}

// HTML fallback lines mirroring the Rich list; caller escapes
// label/sub first, the helper escapes the href.
export function htmlListLines(items) {
  return (Array.isArray(items) ? items : []).flatMap((item) => {
    const href = item.url ? String(item.url).replaceAll("&", "&amp;").replaceAll('"', "&quot;") : "";
    const label = href ? `<a href="${href}">${item.label}</a>` : item.label;
    const lines = [`${item.number}. ${label}`];
    if (item.sub) lines.push(`   ${item.sub}`);
    return lines;
  });
}

// Compact numbered action row under the list: ❤️ 1 … ❤️ 5 (or
// 🗑️/❌/🔔/🔕 per surface). Actions without a callback drop out, so
// group/Bot DM lists simply have no row.
export function numberedActionButtons(actions) {
  return (Array.isArray(actions) ? actions : [])
    .filter((action) => action?.callback)
    .map((action) => ({
      text: `${action.icon} ${action.number}`,
      callback_data: action.callback,
    }));
}

export function shelfAction(saved, number, callback) {
  return callback ? { icon: saved ? "💔" : "❤️", number, callback } : null;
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

// Pagination context: the chat type a list was first rendered for is
// carried in the search session / callback data, because a Channel DM
// callback message may omit both is_direct_messages and the topic,
// which used to drop ❤️/🔔/🏠 Menu from page 2 onward. The stored
// context wins; detection is only the fallback for old buttons.
export function resolveListChatType(storedChatType, detectedChatType) {
  const stored = String(storedChatType || "");
  if (["channel_dm", "private", "group", "supergroup"].includes(stored)) return stored;
  return detectedChatType || "private";
}
