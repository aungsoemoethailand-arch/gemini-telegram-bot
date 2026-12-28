// Pure helpers for owner error alerts, secretary hourly limit and help routing. Kept side-effect free so they can be unit tested.

export const ERROR_ALERT_THROTTLE_SECONDS = 3600;
export const ERROR_ALERT_DAILY_CAP = 10;
export const SECRETARY_DEFAULT_HOURLY_LIMIT = 30;
export const PRUNE_RETENTION_DAYS = 90;
export const PRUNE_BATCH_LIMIT = 5000;
// Log-like tables only. NEVER pruned: popular_searches/popular_search_users
// (all-time popular), books, user_book_shelf, missing_book_requests,
// known_users, premium users, group_member_activity.
export const PRUNE_TABLES = [
  { table: "search_sessions", column: "created_at" },
  { table: "channel_search_daily_usage", column: "updated_at" },
  { table: "ai_daily_usage", column: "updated_at" },
  { table: "action_logs", column: "created_at" },
];
export const SECRETARY_LIMIT_CHOICES = [10, 30, 60, 0]; // 0 = unlimited

// Strip anything that could carry a secret or user text out of an error
// message before it is shown to the owner: URLs, long digit runs (ids /
// tokens), and anything after a colon that looks like a payload.
export function sanitizeErrorMessage(error) {
  let text = String(error?.message || error || "unknown error");
  text = text.replace(/https?:\/\/\S+/giu, "[url]");
  text = text.replace(/\b\d{7,}\b/gu, "[id]");
  text = text.replace(/\s+/gu, " ").trim();
  return text.slice(0, 300) || "unknown error";
}

// Same failure from the same place collapses to one signature so the
// hourly throttle works even when ids/numbers in the message change.
export function errorAlertSignature(source, error) {
  const message = sanitizeErrorMessage(error)
    .toLowerCase()
    .replace(/\d+/gu, "#")
    .slice(0, 120);
  return `${String(source || "unknown").slice(0, 60)}|${message}`;
}

export function shouldSendErrorAlert({ lastAlertAt = 0, alertsToday = 0, nowSeconds }) {
  if (alertsToday >= ERROR_ALERT_DAILY_CAP) return false;
  if (lastAlertAt && nowSeconds - lastAlertAt < ERROR_ALERT_THROTTLE_SECONDS) return false;
  return true;
}

// Settings selector value wins; then a positive env value; else default 30.
// An explicit 0 in Settings means unlimited (owner chose it knowingly).
export function secretaryHourlyLimit(settingsValue, envValue) {
  if (settingsValue !== undefined && settingsValue !== null && settingsValue !== "") {
    const fromSettings = Number(settingsValue);
    if (SECRETARY_LIMIT_CHOICES.includes(fromSettings)) return fromSettings;
  }
  const fromEnv = Number(envValue || 0);
  return fromEnv > 0 ? fromEnv : SECRETARY_DEFAULT_HOURLY_LIMIT;
}

export function secretaryLimitDecision({ windowStartedAt = 0, replyCount = 0, nowSeconds, limit }) {
  if (!limit || limit <= 0) return { allowed: true, windowStartedAt: nowSeconds, replyCount: replyCount + 1 };
  if (!windowStartedAt || nowSeconds - windowStartedAt >= 3600) {
    return { allowed: true, windowStartedAt: nowSeconds, replyCount: 1 };
  }
  if (replyCount >= limit) return { allowed: false, windowStartedAt, replyCount };
  return { allowed: true, windowStartedAt, replyCount: replyCount + 1 };
}

export function pruneCutoffSeconds(nowSeconds, retentionDays = PRUNE_RETENTION_DAYS) {
  return nowSeconds - retentionDays * 86400;
}

export function helpKindForCommand(command, isOwner) {
  if (command === "/adminhelp") return isOwner ? "admin" : "refused";
  if (command === "/help" || command === "/start") return "user";
  return null;
}
