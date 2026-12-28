// Pure helpers for the 2026-12-29 🔴 audit fixes. Kept side-effect free so
// every decision can be unit-tested without Telegram or D1.

// Settings whose env var must be exactly "true" to count as on (opt-in
// features). Everything else defaults on unless explicitly "false"/"0",
// except spam_filter which defaults off until the owner enables it.
const TRUE_ONLY_ENV_KEYS = new Set([
  "ENABLE_RICH_MESSAGES",
  "SECRETARY_MODE_ENABLED",
  "GROUP_AI_ENABLED",
  "DM_AI_ENABLED",
  "CHANNEL_DM_AI_ENABLED",
]);
const FALSE_DEFAULT_ENV_KEYS = new Set(["GROUP_SPAM_FILTER_ENABLED", "GROUP_SEARCH_ENABLED"]);

export function settingEnvDefault(env, envKey) {
  const value = env?.[envKey];
  if (TRUE_ONLY_ENV_KEYS.has(envKey)) return value === "true";
  if (FALSE_DEFAULT_ENV_KEYS.has(envKey)) return value === "true" || value === "1";
  return value !== "false" && value !== "0";
}

// Split a long HTML help text into chunks under Telegram's 4096 limit,
// breaking on blank lines / lines so tags stay balanced per chunk as long
// as the source keeps each line self-contained.
export function chunkHelpText(text, maxLength = 3200) {
  const chunks = [];
  let current = "";
  for (const line of String(text || "").split("\n")) {
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length > maxLength && current) {
      chunks.push(current);
      current = line;
    } else {
      current = candidate;
    }
    // A single over-long line is hard-split as a last resort.
    while (current.length > maxLength) {
      chunks.push(current.slice(0, maxLength));
      current = current.slice(maxLength);
    }
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [""];
}

export function parseAdminHelpCallback(data) {
  const match = String(data || "").match(/^adminhelp:(\d+)$/);
  return match ? Number(match[1]) : null;
}

// A query is meaningful only if normalization leaves at least one letter or
// digit (Myanmar letters/digits included). "!!!", "???", "---" are not.
export function isMeaningfulQuery(normalized) {
  return /[\p{L}\p{N}]/u.test(String(normalized || ""));
}

// Only the owner's book channel may feed the catalog. The channel is known
// by its public username; an env override id/username wins when configured.
export function isAllowedChannelPost(post, env = {}) {
  const chat = post?.chat || {};
  if (chat.type !== "channel") return false;
  const allowedId = String(env.CATALOG_CHANNEL_ID || "").trim();
  if (allowedId) return String(chat.id || "") === allowedId;
  const allowedUsername = String(env.CATALOG_CHANNEL_USERNAME || "TheBookR").trim().replace(/^@/, "").toLowerCase();
  return Boolean(chat.username) && String(chat.username).toLowerCase() === allowedUsername;
}

// /report throttle: one report per reporter per 5 minutes.
export function reportThrottleDecision(lastReportAt, nowSeconds, windowSeconds = 300) {
  const last = Number(lastReportAt || 0);
  if (last && nowSeconds - last < windowSeconds) {
    return { allowed: false, retryAfterSeconds: windowSeconds - (nowSeconds - last) };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

// /remove means kick in a group, allowed-user removal in owner private DM.
export function removeCommandRoute(chatType) {
  if (chatType === "group" || chatType === "supergroup") return "moderation";
  if (chatType === "private") return "allowed_user";
  return "unsupported";
}
