// Pure helpers for the Channel DM menu / My Shelf / random book feature.
// Kept dependency-free so they can be unit-tested with plain Node.
//
// Users never type slash commands: every user-facing action here is a Rich
// button tap in Channel Direct Message. Greeting detection is exact/short
// only so real book searches and AI questions are never intercepted.

const GREETINGS = new Set([
  "မင်္ဂလာပါ",
  "မင်္ဂလာပါရှင်",
  "မင်္ဂလာပါခင်ဗျာ",
  "မင်္ဂလာပါဗျ",
  "ဟယ်လို",
  "ဟိုင်း",
  "hi",
  "hello",
  "hey",
  "menu",
  "မီနူး",
  "start",
  "/start",
  "/menu",
]);

export function isChannelMenuGreeting(text) {
  let value = String(text || "").trim().toLowerCase();
  if (!value || value.length > 30) return false;
  // "/start@wowgeminiai_bot" style command mentions.
  value = value.replace(/^(\/[a-z]+)@\w+$/u, "$1");
  // Trailing punctuation / emoji-only decoration.
  value = value.replace(/[\s.!?။၊…🙏👋😊]+$/gu, "").trim();
  return GREETINGS.has(value);
}

// Callback data shapes (all Channel DM only):
//   menu:home
//   menu:random[:lastBookId]
//   menu:shelf[:page]
//   menu:popular[:page]            (legacy: search tab)
//   menu:popular:s:<page>          (search tab)
//   menu:popular:h:<page>          (hearts tab)
//   menu:requests[:page]
//   shelf:toggle:<bookId>[:r<bookId>|s<page>|p<page>|h<page>|c<page>|q<token>.<page>]
//     p<page> = popular search tab (legacy), h<page> = popular hearts tab
//     context for in-place re-render (random/shelf/popular/catalog/search)
//   shelf:remove:<bookId>:<page>
export function parseShelfMenuCallback(data) {
  const value = String(data || "");
  let match = value.match(/^menu:home$/);
  if (match) return { kind: "home" };
  match = value.match(/^menu:popular(?::([sh]))?(?::(\d+))?$/);
  if (match) return { kind: "popular", tab: match[1] === "h" ? "hearts" : "search", page: match[2] ? Number(match[2]) : 0 };
  match = value.match(/^menu:requests(?::(\d+))?$/);
  if (match) return { kind: "requests", page: match[1] ? Number(match[1]) : 0 };
  match = value.match(/^menu:random(?::(\d+))?$/);
  if (match) return { kind: "random", lastBookId: match[1] ? Number(match[1]) : null };
  match = value.match(/^menu:shelf(?::(\d+))?$/);
  if (match) return { kind: "shelf", page: match[1] ? Number(match[1]) : 0 };
  match = value.match(/^shelf:toggle:(\d+)(?::([rscph])(\d+)|:(p)|:q([a-z0-9]+)\.(\d+))?$/);
  if (match) {
    return {
      kind: "toggle",
      bookId: Number(match[1]),
      context: match[2] || (match[4] ? "p" : match[5] ? "q" : ""),
      contextValue: match[3] ? Number(match[3]) : match[6] ? Number(match[6]) : null,
      ...(match[5] ? { contextToken: match[5] } : {}),
    };
  }
  match = value.match(/^shelf:remove:(\d+):(\d+)$/);
  if (match) return { kind: "remove", bookId: Number(match[1]), page: Number(match[2]) };
  return null;
}

export function shelfPage(items, page = 0, pageSize = 5) {
  const list = Array.isArray(items) ? items : [];
  const size = Math.max(1, Number(pageSize) || 5);
  const pageCount = Math.max(1, Math.ceil(list.length / size));
  const safePage = Math.max(0, Math.min(Number(page) || 0, pageCount - 1));
  return {
    page: safePage,
    pageCount,
    total: list.length,
    items: list.slice(safePage * size, (safePage + 1) * size),
  };
}

export function saveToggleLabel(saved) {
  return saved ? "💔 စင်ကနေ ဖယ်မယ်" : "❤️ သိမ်းထားမယ်";
}

// Channel Direct Message detection.
//
// Incoming user messages carry chat.is_direct_messages, but the bot's own
// menu/search message inside Channel DM is sent as the channel, so the
// callback_query.message for a button tap carries sender_chat (the channel)
// and may omit chat.is_direct_messages while still carrying the direct
// messages topic. sender_chat on that message must therefore never be used
// to reject a Channel DM callback; the tapping user is query.from.
// message_thread_id alone is NOT accepted (forum groups use it too).
export function directMessagesTopicId(message) {
  return message?.direct_messages_topic_id ?? message?.direct_messages_topic?.topic_id ?? null;
}

export function isChannelDirectMessage(message) {
  if (!message?.chat) return false;
  if (message.chat.is_direct_messages) return true;
  return directMessagesTopicId(message) != null;
}

// Hearts tab ranking: only books saved by at least 3 distinct users,
// most savers first, ties broken by the most recent save. Top 10.
export const HEARTS_MIN_SAVERS = 3;
export function rankHeartBooks(rows, limit = 10) {
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => Number(row?.save_users || 0) >= HEARTS_MIN_SAVERS)
    .sort((a, b) =>
      Number(b.save_users || 0) - Number(a.save_users || 0) ||
      Number(b.latest_saved_at || 0) - Number(a.latest_saved_at || 0))
    .slice(0, Math.max(0, Number(limit) || 0));
}
