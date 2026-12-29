// Pure helpers for Author Follow (approved mockup 2026-12-29).
// Channel DM only, Rich buttons, exact normalized author/alias match only —
// fuzzy guesses never notify. Kept dependency-free for unit tests.

export const AUTHOR_FOLLOW_CAP = 50;
// Bulk import guard: at most this many individual 🎉 messages per user per
// import run; any extra new books by followed authors arrive as ONE summary
// message instead of a flood (all of them are still claimed/deduped).
export const AUTHOR_NOTIFY_INDIVIDUAL_CAP = 5;
export const AUTHOR_NOTIFY_TOTAL_CAP = 100;

// Callback shapes (all Channel DM only). The author is always derived from a
// catalog book row, never from user-typed text, so identity is certain:
//   menu:authors[:page]
//   author:toggle:<bookId>[:q<token>.<page>|:a<page>]
//     q = search-results page re-render, a = catalog authors page re-render
//   author:remove:<followId>:<page>
export function parseAuthorFollowCallback(data) {
  const value = String(data || "");
  let match = value.match(/^menu:authors(?::(\d+))?$/);
  if (match) return { kind: "list", page: match[1] ? Number(match[1]) : 0 };
  match = value.match(/^author:toggle:(\d+)(?::q([a-z0-9]+)\.(\d+)|:a(\d+))?$/);
  if (match) {
    return {
      kind: "toggle",
      bookId: Number(match[1]),
      context: match[2] ? "q" : match[4] ? "a" : "",
      ...(match[2] ? { contextToken: match[2], contextValue: Number(match[3]) } : {}),
      ...(match[4] ? { contextValue: Number(match[4]) } : {}),
    };
  }
  match = value.match(/^author:remove:(\d+):(\d+)$/);
  if (match) return { kind: "remove", followId: Number(match[1]), page: Number(match[2]) };
  return null;
}

export function authorFollowButtonLabel(author, following) {
  const name = String(author || "").trim();
  return following
    ? `🔕 ${name} စောင့်ကြည့်တာ ဖြုတ်မယ်`
    : `🔔 ${name} စာအုပ်အသစ် ရရင် အကြောင်းကြားပါ`;
}

export function authorFollowCapDecision({ count = 0, alreadyFollowing = false } = {}) {
  if (alreadyFollowing) return { allowed: true, reason: "already" };
  if (Number(count || 0) >= AUTHOR_FOLLOW_CAP) return { allowed: false, reason: "cap" };
  return { allowed: true, reason: "ok" };
}

// Dedupe identity for "this user was already told about this book".
// Normalized title+author, so re-imports/edits of the same book never
// re-notify, while a genuinely different book by the same author does.
export function authorBookKey(titleKey, authorKey) {
  const title = String(titleKey || "");
  const author = String(authorKey || "");
  if (!title || !author) return "";
  return `${author}|${title}`;
}

// Exact match only: the stored follow key must be one of the book author's
// candidate keys (the author key itself plus alias-group member keys).
export function isAuthorFollowMatch(followKey, candidateKeys) {
  const key = String(followKey || "");
  if (!key) return false;
  return (candidateKeys || []).includes(key);
}

// Group claimed matches per user: first N individual notifications, the rest
// one summary. Order preserved; duplicate user+book pairs collapsed.
export function planAuthorNotifications(matches, individualCap = AUTHOR_NOTIFY_INDIVIDUAL_CAP) {
  const cap = Math.max(0, Number(individualCap) || 0);
  const byUser = new Map();
  const seen = new Set();
  for (const match of matches || []) {
    const userId = String(match?.user_id || "");
    const bookKey = String(match?.book_key || "");
    if (!userId || !bookKey) continue;
    const pair = `${userId}|${bookKey}`;
    if (seen.has(pair)) continue;
    seen.add(pair);
    if (!byUser.has(userId)) byUser.set(userId, []);
    byUser.get(userId).push(match);
  }
  return [...byUser.entries()].map(([userId, items]) => ({
    userId,
    individual: items.slice(0, cap),
    summary: items.slice(cap),
  }));
}
