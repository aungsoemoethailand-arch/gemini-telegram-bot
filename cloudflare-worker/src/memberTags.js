// Pure helpers for group member activity tags.
// Kept dependency-free so they can be unit-tested with plain Node.

export const MEMBER_TAG_LEVELS = [
  [1000, "Top Fan"],
  [500, "Gold Member"],
  [200, "Silver Member"],
  [50, "Active Member"],
  [10, "Regular Member"],
];

export function memberActivityTag(count) {
  const messages = Number(count || 0);
  for (const [threshold, tag] of MEMBER_TAG_LEVELS) {
    if (messages >= threshold) return tag;
  }
  return "";
}

function tagRank(tag) {
  const index = MEMBER_TAG_LEVELS.findIndex(([, name]) => name === tag);
  return index === -1 ? 0 : MEMBER_TAG_LEVELS.length - index;
}

// What a chat_member status transition means for the native member tag.
// Telegram drops the tag when a member leaves or is banned/kicked, so the
// stored "applied" record must be cleared then, and the earned tag must be
// reapplied silently when they are a regular member again.
// Returns "clear", "reapply", "skip-admin", or null.
export function memberTagTransition(oldStatus, newStatus, { isMember = false } = {}) {
  const from = String(oldStatus || "unknown");
  const to = String(newStatus || "unknown");
  if (to === "kicked" || to === "left") return "clear";
  if (to === "administrator" || to === "creator") return "skip-admin";
  if (to === "member" && ["kicked", "left", "restricted", "administrator", "creator", "unknown"].includes(from)) {
    return "reapply";
  }
  if (to === "restricted" && isMember && ["kicked", "left"].includes(from)) return "reapply";
  return null;
}

// Decide whether the earned tag must be (re)applied after a message flush.
// needsReapply means Telegram may not currently show the tag (rejoin heal,
// failed apply, one-time migration heal): apply silently, never congratulate.
// A genuine level-up (earned rank above the applied tag, no heal pending)
// applies and congratulates exactly once.
export function decideMemberTagAction({ count = 0, currentTag = "", needsReapply = false } = {}) {
  const earnedTag = memberActivityTag(count);
  const appliedTag = String(currentTag || "");
  if (!earnedTag) return { earnedTag, shouldApply: false, congratulate: false };
  if (needsReapply) return { earnedTag, shouldApply: true, congratulate: false };
  if (earnedTag !== appliedTag) {
    return { earnedTag, shouldApply: true, congratulate: tagRank(earnedTag) > tagRank(appliedTag) };
  }
  return { earnedTag, shouldApply: false, congratulate: false };
}
