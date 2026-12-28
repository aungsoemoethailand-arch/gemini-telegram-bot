// Pure helper: English-only catalog searches in Channel DM / Bot DM.
//
// Users who type a book/author name in English used to get the no-result
// card first ("မရှိပါ") and only then a note to search in Myanmar — they
// remembered "not found" and left. An English-only search now gets the
// Myanmar-search guidance INSTEAD of no-result/fuzzy/missing-request.
//
// Exceptions are the caller's job where they need state (FAQ, app-help
// intent, exact catalog match, Bot DM search-off redirect); this helper
// only decides "this text is an English-only search attempt": Latin
// letters present, no Myanmar characters, and not a greeting / command /
// link / general English question (those keep their existing routes).

const MYANMAR_RE = /[\u1000-\u109F\uA9E0-\uA9FF\uAA60-\uAA7F]/u;
const LATIN_RE = /[A-Za-z]/;

const NON_SEARCH = new Set([
  "hi", "hello", "hey", "menu", "start", "help",
  "thanks", "thank you", "thankyou", "ok", "okay", "yes", "no",
]);

export function isEnglishOnlySearchQuery(text) {
  const value = String(text || "").trim();
  if (!value || value.startsWith("/")) return false;
  if (!LATIN_RE.test(value)) return false; // numbers/punctuation only: existing behaviour
  if (MYANMAR_RE.test(value)) return false; // mixed Myanmar+English searches normally
  if (/https?:\/\/|www\.|t\.me\/|@[\w.]+/iu.test(value)) return false; // links/mentions: existing handling
  const bare = value.toLowerCase().replace(/[\s.!?…]+$/gu, "").trim();
  if (NON_SEARCH.has(bare)) return false;
  // General English questions keep the AI route ("what is ...?").
  if (/\?\s*$/.test(value) && /^(what|how|why|when|where|who|whom|which|can|could|do|does|did|is|are|was|were|will|would|should)\b/iu.test(value)) return false;
  return true;
}

export const ENGLISH_QUERY_GUIDANCE = {
  heading: "🇲🇲 မြန်မာလို ရှာပေးပါရှင်",
  body: "စာအုပ်နာမည် ဒါမှမဟုတ် စာရေးဆရာနာမည်ကို မြန်မာစာလုံးနဲ့ ရိုက်ရှာမှ တွေ့ပါမယ်ရှင်။",
  example: "ဥပမာ — ဂျူး၊ တက္ကသိုလ်ဘုန်းနိုင်",
  menuButton: "🏠 Menu ပြန်သွားမယ်",
};
