// Pure helpers for the missing-book request feature.
// Kept dependency-free so they can be unit-tested with plain Node.

export function missingCandidateKeys({ titleKey = "", authorKey = "", authorAliasKeys = [] } = {}) {
  const keys = new Set();
  const title = String(titleKey || "");
  const author = String(authorKey || "");
  if (title) keys.add(title);
  if (author) keys.add(author);
  if (title && author) {
    keys.add(`${author}${title}`);
    keys.add(`${title}${author}`);
  }
  for (const aliasKey of authorAliasKeys || []) {
    const alias = String(aliasKey || "");
    if (!alias) continue;
    keys.add(alias);
    if (title) {
      keys.add(`${alias}${title}`);
      keys.add(`${title}${alias}`);
    }
  }
  return [...keys].filter(Boolean);
}

export function isExactMissingMatch(queryKey, candidateKeys) {
  const key = String(queryKey || "");
  if (!key) return false;
  return (candidateKeys || []).includes(key);
}

export function groupMissingRequests(rows) {
  const groups = new Map();
  for (const row of rows || []) {
    const queryKey = String(row?.query_key || "");
    if (!queryKey) continue;
    let group = groups.get(queryKey);
    if (!group) {
      group = {
        queryKey,
        queryText: String(row.query_text || ""),
        userIds: new Set(),
        requesters: new Map(),
        totalRequests: 0,
        lastRequestedAt: 0,
      };
      groups.set(queryKey, group);
    }
    if (row.user_id != null && String(row.user_id) !== "") {
      const userId = String(row.user_id);
      group.userIds.add(userId);
      const seen = group.requesters.get(userId);
      const last = Number(row.last_requested_at || 0);
      // Latest row wins so a changed username/first name is what shows.
      if (!seen || last >= seen.lastRequestedAt) {
        group.requesters.set(userId, {
          userId,
          username: String(row.username || "").replace(/^@/, ""),
          firstName: String(row.first_name || ""),
          lastRequestedAt: last,
        });
      }
    }
    group.totalRequests += Math.max(1, Number(row.request_count || 1));
    const last = Number(row.last_requested_at || 0);
    if (last >= group.lastRequestedAt) {
      group.lastRequestedAt = last;
      if (row.query_text) group.queryText = String(row.query_text);
    }
  }
  return [...groups.values()]
    .map((group) => ({
      queryKey: group.queryKey,
      queryText: group.queryText,
      distinctUsers: group.userIds.size,
      requesters: [...group.requesters.values()]
        .sort((a, b) => b.lastRequestedAt - a.lastRequestedAt),
      totalRequests: group.totalRequests,
      lastRequestedAt: group.lastRequestedAt,
    }))
    .sort((a, b) =>
      b.distinctUsers - a.distinctUsers ||
      b.lastRequestedAt - a.lastRequestedAt ||
      b.totalRequests - a.totalRequests ||
      a.queryText.localeCompare(b.queryText));
}

export function missingPermissionDecision({
  isOwner = false,
  chatKind = "other",
  senderChatIsGroup = false,
  isAnonymousAdmin = false,
  groupStatus = "",
  anyConnectedGroupAdmin = false,
} = {}) {
  // /missing is only for group chats and Bot DM — never Channel DM.
  if (chatKind === "channel_dm") return false;
  if (isOwner) return chatKind === "group" || chatKind === "private";
  if (chatKind === "group") {
    if (senderChatIsGroup || isAnonymousAdmin) return true;
    return ["administrator", "creator"].includes(String(groupStatus || ""));
  }
  if (chatKind === "private") return Boolean(anyConnectedGroupAdmin);
  return false;
}

export function paginate(items, page = 0, pageSize = 5) {
  const list = items || [];
  const size = Math.max(1, Number(pageSize) || 5);
  const pageCount = Math.max(1, Math.ceil(list.length / size));
  const safePage = Math.max(0, Math.min(Number(page) || 0, pageCount - 1));
  return {
    page: safePage,
    pageCount,
    items: list.slice(safePage * size, (safePage + 1) * size),
  };
}

// Idempotent missing-book request decision. A repeat/double tap of the same
// 🔔 prompt while a request is already pending must not inflate
// request_count; only a genuinely new request (none, or re-request after
// cancel/dismiss/notify) counts.
export function missingRequestDecision(existingStatus) {
  if (!existingStatus) return "create";
  if (existingStatus === "pending") return "already-pending";
  return "reactivate";
}

// Confirmation shown by EDITING the tapped no-result/fuzzy message in place:
// the 🔔 request button is consumed, cancel + Menu remain. Never tells users
// to type a slash command.
export function missingConfirmationBlocks(requestRow) {
  return [
    { type: "heading", size: 2, text: "🔔 တောင်းဆိုမှု မှတ်ထားပြီရှင်" },
    {
      type: "paragraph",
      text: `“${requestRow.query_text}” ကို တောင်းဆိုထားတဲ့အဖြစ် မှတ်ထားပြီးပါပြီ။\n\nဒီစာအုပ်ကို channel မှာ တင်ပေးလိုက်တဲ့အခါ ဒီ Channel Direct Message မှာပဲ အသိပေးပါမယ်ရှင်။ တောင်းထားတာတွေကို Menu > 🔔 တောင်းထားတဲ့စာအုပ်များ ကနေ ကြည့်နိုင်ပြီး မလိုတော့ရင် ပယ်ဖျက်နိုင်ပါတယ်။`,
    },
    { type: "buttons", align: "center", buttons: [{ text: "❌ တောင်းဆိုမှု ပယ်ဖျက်မယ်", callback_data: `miss:cancel:${requestRow.id}` }] },
    { type: "buttons", align: "center", buttons: [{ text: "🏠 Menu", callback_data: "menu:home" }] },
  ];
}

// Compact requester line for the owner/admin /missing list only:
// @username when present, else first name, else the numeric user id.
// Capped so one popular request cannot make the card very long.
export function formatMissingRequesters(requesters, cap = 5) {
  const list = requesters || [];
  if (!list.length) return "";
  const label = (r) => {
    const username = String(r?.username || "").replace(/^@/, "").trim();
    if (username) return `@${username}`;
    const firstName = String(r?.firstName || r?.first_name || "").trim();
    if (firstName) return firstName;
    return `ID ${r?.userId ?? r?.user_id ?? "?"}`;
  };
  const shown = list.slice(0, Math.max(1, cap)).map(label).join(", ");
  const extra = list.length - Math.max(1, cap);
  return extra > 0 ? `${shown} နှင့် နောက်ထပ် ${extra} ယောက်` : shown;
}

// Owner threshold alert: when distinct pending requesters for one query
// reach this many, the owner is told once so he knows what to upload
// first. Fixed at 5 by owner choice (2026-12-30).
export const MISSING_REQUEST_ALERT_THRESHOLD = 5;

// Crossing decision. "alert" only at/above threshold when not already
// alerted for this crossing; "reset" when the pending count has dropped
// below threshold (cancel/dismiss/fulfilled) so a later re-crossing
// alerts again; otherwise "skip". Disabled never claims, so turning the
// toggle back on lets the cron sweep alert for an existing crossing.
export function missingThresholdDecision({ distinctUsers = 0, alreadyAlerted = false, enabled = true, threshold = MISSING_REQUEST_ALERT_THRESHOLD } = {}) {
  const count = Number(distinctUsers || 0);
  if (count < threshold) return alreadyAlerted ? "reset" : "skip";
  if (!enabled) return "skip";
  return alreadyAlerted ? "skip" : "alert";
}

export function missingThresholdAlertBlocks({ queryText = "", distinctUsers = 0, latestRequesterLabel = "" } = {}) {
  const lines = [
    `“${queryText}” ကို လူ ${distinctUsers} ယောက် တောင်းထားပါပြီ။`,
  ];
  if (latestRequesterLabel) lines.push(`နောက်ဆုံး တောင်းသူ: ${latestRequesterLabel}`);
  lines.push("", "အရင်တင်ပေးရင် ကောင်းမယ့် စာအုပ်ပါ။ စာရင်းအပြည့်အစုံကို /missing နဲ့ စစ်နိုင်ပါတယ်။");
  return [
    { type: "heading", size: 2, text: "🔔 တောင်းဆိုသူ များလာပါပြီ" },
    { type: "paragraph", text: lines.join("\n") },
  ];
}
