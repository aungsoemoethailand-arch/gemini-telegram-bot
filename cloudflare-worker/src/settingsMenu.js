// Pure helpers for the grouped Settings menu (approved mockup 2026-12-29).
// Every BOT_SETTING_DEFS key appears in exactly one category; selectors and
// editors hang off their category in index.js.

export const SETTINGS_CATEGORIES = [
  {
    id: "search",
    title: "📚 စာအုပ်ရှာဖွေမှု",
    keys: ["dm_search", "group_search", "search_quota", "member_search_unlimited", "missing_notify", "missing_threshold_alert"],
  },
  {
    id: "ai",
    title: "🤖 AI",
    keys: ["group_ai", "dm_ai", "channel_ai", "secretary"],
  },
  {
    id: "group",
    title: "👥 Group စီမံမှု",
    keys: ["spam_filter", "foreign_script_filter", "member_tags", "autodelete", "weekly_popular"],
  },
  {
    id: "channel",
    title: "❤️ Channel DM",
    keys: ["channel_menu", "author_follow", "morning"],
  },
  {
    id: "look",
    title: "✨ အသွင်အပြင်",
    keys: ["rich"],
  },
];

export function settingsCategory(id) {
  return SETTINGS_CATEGORIES.find((category) => category.id === id) || null;
}

export function categoryForSetting(key) {
  return SETTINGS_CATEGORIES.find((category) => category.keys.includes(key))?.id || null;
}

// Parses new grouped callbacks and every legacy settings callback from
// already-sent messages. Legacy shapes:
//   setting:toggle:<key>  setting:quota:<n>  setting:secretary_limit:<n>
//   setting:spam_words    setting:channel_missing_text  setting:back
// New shapes:
//   setting:home          setting:cat:<id>
export function parseSettingsCallback(data) {
  const action = String(data || "");
  if (action === "setting:home" || action === "setting:back") return { kind: "home" };
  if (action === "setting:spam_words") return { kind: "spam_words", category: "group" };
  if (action === "setting:channel_missing_text") return { kind: "channel_missing_text", category: "search" };
  let match = action.match(/^setting:cat:([a-z]+)$/);
  if (match) return settingsCategory(match[1]) ? { kind: "category", category: match[1] } : null;
  match = action.match(/^setting:toggle:([a-z_]+)$/);
  if (match) return { kind: "toggle", key: match[1], category: categoryForSetting(match[1]) };
  match = action.match(/^setting:quota:(\d+)$/);
  if (match) return { kind: "quota", value: Number(match[1]), category: "search" };
  match = action.match(/^setting:secretary_limit:(\d+)$/);
  if (match) return { kind: "secretary_limit", value: Number(match[1]), category: "ai" };
  return null;
}
