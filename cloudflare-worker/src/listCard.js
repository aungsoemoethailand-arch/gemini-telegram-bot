// Pure layout helpers for Style E list cards (owner chose Style E,
// mockup widget-992fef94f2a5, 2026-12-29, after rejecting the Style C
// rendering): heading + sub, a full-width follow button under the
// heading where relevant, then ONE button row per item — a wide
// [📖 <title>] read button with a small [❤️/💔/🗑️/❌/🔔] action
// button beside it — then the bottom nav row. No numbered text list,
// no divider, no category line. Rich button width follows content,
// so the icon-only action stays small next to the wide title.

export const LIST_DIVIDER = "────────────────";

export function numberedListText(labels, startNumber = 1) {
  return (Array.isArray(labels) ? labels : [])
    .map((label, index) => `${startNumber + index}. ${label}`)
    .join("\n");
}

// Book label: author searches repeat no author and no 🏷️ category
// (the clutter the owner rejected); mixed results keep
// "title — author" so entries stay distinguishable.
export function bookListLabel(book, { authorOnly = false } = {}) {
  const title = String(book?.title || "ခေါင်းစဉ်မရှိ");
  const author = String(book?.author || "").trim();
  return authorOnly || !author ? title : `${title} — ${author}`;
}

// Button text cap: long titles truncate with … so the row stays
// usable on a phone. Code-point slice keeps Myanmar marks with
// their base as far as plain slicing allows.
export function truncateButtonText(text, max = 60) {
  const chars = [...String(text || "")];
  if (chars.length <= max) return chars.join("");
  return `${chars.slice(0, max - 1).join("").trimEnd()}…`;
}

// One Style E row: wide label button (read link when url, else its
// callback, else an inert "noop" the callback handler answers
// silently) plus the small icon action when the surface has one
// (Channel DM shelf/follow/remove/cancel; group/Bot DM rows are the
// wide button alone, full width).
export function itemRowButtons(item) {
  const wide = { text: truncateButtonText(item?.label) };
  if (item?.url) wide.url = String(item.url);
  else wide.callback_data = item?.callback || "noop";
  const row = [wide];
  if (item?.actionIcon && item?.actionCallback) {
    row.push({ text: item.actionIcon, callback_data: item.actionCallback });
  }
  return row;
}

export function shelfItemAction(saved, callback) {
  return callback ? { actionIcon: saved ? "💔" : "❤️", actionCallback: callback } : {};
}

// Rich blocks for the item rows; an optional sub line (popular
// counts, /missing stats) sits small above its row.
export function pushRichItems(blocks, items) {
  for (const item of Array.isArray(items) ? items : []) {
    if (item?.sub) blocks.push({ type: "paragraph", text: String(item.sub) });
    blocks.push({ type: "buttons", align: "left", buttons: itemRowButtons(item) });
  }
  return blocks;
}

// HTML fallback mirrors the same rows as inline_keyboard rows; sub
// lines go into the message text (caller escapes them).
export function htmlItemRows(items) {
  return (Array.isArray(items) ? items : []).map((item) => itemRowButtons(item));
}

export function htmlItemSubLines(items) {
  return (Array.isArray(items) ? items : [])
    .filter((item) => item?.sub)
    .map((item) => item.sub);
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
  // Legacy buttons/sessions stored no chat type. A pagination callback
  // whose chat type is "channel" can only be Channel DM (search lists
  // never render in a channel post), so treat it as channel_dm instead
  // of dropping the ❤️/🔔/🏠 Menu buttons.
  if (detectedChatType === "channel") return "channel_dm";
  return detectedChatType || "private";
}
