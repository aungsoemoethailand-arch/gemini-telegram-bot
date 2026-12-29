// Pure layout helpers for Style B list cards (approved mockup 2026-12-29):
// numbered titles in the text, then one compact button row per action
// (📖 1..5 read links, ❤️/💔 1..5 shelf toggles, ❌/🗑️ 1..5 removals),
// a full-width follow button where relevant, and a bottom nav row.
// Rich "buttons" blocks already carry several buttons per row in
// production (popular tabs, nav rows), so each row is one block whose
// buttons array holds the whole row — never stacked full-width buttons.

export function numberedListText(labels, startNumber = 1) {
  return (Array.isArray(labels) ? labels : [])
    .map((label, index) => `${startNumber + index}. ${label}`)
    .join("\n");
}

// Book label for the numbered list: author searches repeat no author and
// no 🏷️ category line (the clutter the owner rejected); mixed results
// keep "title — author" so entries stay distinguishable.
export function bookListLabel(book, { authorOnly = false } = {}) {
  const title = String(book?.title || "ခေါင်းစဉ်မရှိ");
  const author = String(book?.author || "").trim();
  return authorOnly || !author ? title : `${title} — ${author}`;
}

export function readButtonsRow(entries) {
  return (Array.isArray(entries) ? entries : [])
    .filter((entry) => entry && entry.url)
    .map((entry) => ({ text: `📖 ${entry.number}`, url: String(entry.url) }));
}

export function shelfButtonsRow(entries) {
  return (Array.isArray(entries) ? entries : [])
    .filter((entry) => entry && entry.callback_data)
    .map((entry) => ({
      text: `${entry.saved ? "💔" : "❤️"} ${entry.number}`,
      callback_data: entry.callback_data,
    }));
}

export function actionButtonsRow(icon, entries) {
  return (Array.isArray(entries) ? entries : [])
    .filter((entry) => entry && entry.callback_data)
    .map((entry) => ({ text: `${icon} ${entry.number}`, callback_data: entry.callback_data }));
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
