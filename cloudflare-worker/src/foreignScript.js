// Pure helpers for foreign-script group moderation.
// First offense within the window: delete + warning. Second: ban.
// Offenses older than the window reset to a fresh first offense.

export const FOREIGN_SCRIPT_WINDOW_SECONDS = 7 * 24 * 60 * 60;
export const FOREIGN_SCRIPT_MIN_CHARS = 6;

const SCRIPTS = [
  { name: "တရုတ်", pattern: /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/gu },
  { name: "ရုရှား", pattern: /[\u0400-\u04ff]/gu },
  { name: "အာရဗီ", pattern: /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/gu },
  { name: "မွန်ဂိုလီးယား", pattern: /[\u1800-\u18af]/gu },
];

export function foreignScriptMatch(text) {
  const value = String(text || "");
  for (const script of SCRIPTS) {
    const count = value.match(script.pattern)?.length || 0;
    if (count >= FOREIGN_SCRIPT_MIN_CHARS) return { name: script.name, count };
  }
  return null;
}

// existing: { count, first_violation, last_message_id } | null
// Returns { action: "warn"|"ban"|"duplicate", count, firstViolation }
export function decideForeignScriptAction(existing, nowSeconds, messageId) {
  if (existing && messageId != null && String(existing.last_message_id ?? "") === String(messageId)) {
    return { action: "duplicate", count: Number(existing.count || 0), firstViolation: Number(existing.first_violation || nowSeconds) };
  }
  const first = Number(existing?.first_violation || 0);
  const withinWindow = first > 0 && nowSeconds - first < FOREIGN_SCRIPT_WINDOW_SECONDS;
  if (!existing || !withinWindow) {
    return { action: "warn", count: 1, firstViolation: nowSeconds };
  }
  const count = Number(existing.count || 0) + 1;
  return { action: count >= 2 ? "ban" : "warn", count, firstViolation: first };
}
