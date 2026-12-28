// Pure helpers for the WoW Reader app-usage intent answer.
// Users ask in many phrasings ("app သုံးနည်း", "ဖတ်နည်း",
// "WoW Reader App ဘယ်လိုသုံးရမလဲ", ...); substring FAQ triggers cannot
// catch the variants, so this matches intent instead: an app mention plus
// a usage word, a standalone strong phrase, or a bare app name.
// Book searches must not be hijacked: a title merely containing "app",
// "ဖတ်ရန်" alone, and long title-like sentences do not match. The caller
// additionally lets an exact catalog title/author match win over this.

export const WOW_READER_PLAY_URL =
  "https://play.google.com/store/apps/details?id=com.whisper.wowreader";

// Same compaction the catalog search uses (index.js normalize): the caller
// may pass its Myanmar-aware normalizer (Zawgyi conversion, keyboard mark
// order); the default here mirrors the tone-mark/punctuation stripping so
// the helper stays dependency-free and unit-testable.
export function compactAppHelpText(text, normalizeFn) {
  const base = typeof normalizeFn === "function"
    ? normalizeFn(text)
    : String(text ?? "").normalize("NFKC");
  return String(base || "")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, "")
    .replace(/[\uFE00-\uFE0F]/gu, "")
    .replace(/[\u1037\u1038]/gu, "")
    .toLowerCase()
    .replace(/[\s\-–—_.,၊။:;!?()[\]{}"'`/\\|+*=<>]+/gu, "");
}

// All patterns are written against the compacted form (no spaces or
// punctuation, Myanmar tone marks ့/း stripped: ဖွင့် -> ဖွင်, သုံး -> သုံ).
const STRONG_PHRASES = [
  "အသုံးပြုနည်း",
  "သုံးနည်း",
  "ဖတ်နည်း",
  "ဘယ်လိုသုံး",
  "ဘယ်လိုဖတ်",
  "ဘယ်လိုဖွင်",
  "ဘယ်လိုထည်",
  "ဘယ်လိုdownload",
  "ဘယ်လိုinstall",
  "epubဘယ်လို",
  "စာအုပ်ဘယ်လိုထည်",
  "စာအုပ်ထည့်နည်း",
  "စာအုပ်ထည်နည်း",
  "အသံနားထောင်နည်း",
  "နားထောင်နည်း",
  "howtouse",
  "howtoread",
];

const APP_MENTIONS = [
  "wowreader",
  "wowapp",
  "readerapp",
  "app",
  "အက်ပ်",
  "ဆော့ဖ်ဝဲ",
  "ဆော့ဝဲ",
  "software",
];

const USAGE_WORDS = [
  "သုံ",
  "ဖတ်",
  "ဖွင်",
  "ထည်",
  "download",
  "install",
  "အသုံးပြု",
  "ဘယ်လို",
  "နည်း",
  "guide",
  "help",
  "အကူအညီ",
  "နားထောင်",
  "ရယူ",
  "use",
  "read",
  "open",
];

// Bare app-name messages ("WoW Reader", "WoW Reader App") are help asks in
// Channel DM, not book searches; the exact-catalog guard in the caller
// still lets a real book with that exact title win.
const BARE_APP_NAMES = new Set([
  "wowreader",
  "wowreaderapp",
  "wowapp",
  "readerapp",
  "app",
  "အက်ပ်",
]);

export function isAppHelpIntent(text, normalizeFn) {
  const compact = compactAppHelpText(text, normalizeFn);
  if (!compact || compact.length > 90) return false;
  if (BARE_APP_NAMES.has(compact)) return true;
  if (STRONG_PHRASES.some((phrase) => compact.includes(compactAppHelpText(phrase)))) {
    return true;
  }
  const mentionsApp = APP_MENTIONS.some((mention) => compact.includes(mention));
  if (!mentionsApp) return false;
  return USAGE_WORDS.some((word) => compact.includes(compactAppHelpText(word)));
}

// Callback data shapes:
//   menu:apphelp        (Channel DM main menu button)
//   apphelp:main        (back to the usage answer)
//   apphelp:add         (add-a-book detail)
//   apphelp:listen      (listen detail)
export function parseAppHelpCallback(data) {
  const value = String(data || "");
  if (value === "menu:apphelp") return { kind: "apphelp", view: "main" };
  const match = value.match(/^apphelp:(main|add|listen)$/);
  if (match) return { kind: "apphelp", view: match[1] };
  return null;
}

export function appHelpContent(view = "main", { channelDm = true } = {}) {
  const downloadButton = { text: "📲 WoW Reader Download", url: WOW_READER_PLAY_URL };
  const backButton = { text: "⬅️ အသုံးပြုနည်း ပြန်သွားမယ်", callback_data: "apphelp:main" };
  const homeButton = { text: "🏠 Menu ပြန်သွားမယ်", callback_data: "menu:home" };
  if (view === "add") {
    return {
      heading: "📚 စာအုပ်ထည့်နည်း",
      paragraphs: [
        "၁။ Channel Direct Message မှာ စာအုပ်နာမည် ရှာပြီး 📖 ခလုတ်ကနေ စာအုပ်ဖိုင် (EPUB) ကို Download လုပ်ပါရှင်။",
        "၂။ Download လုပ်ထားတဲ့ ဖိုင်ကို နှိပ်ဖွင့်ပြီး WoW Reader နဲ့ ဖွင့်လိုက်ရင် စာအုပ်စင်ထဲ ရောက်သွားပါမယ်။",
        "၃။ ဖိုင်ကို တိုက်ရိုက်ဖွင့်လို့ မရရင် WoW Reader app ထဲက စာအုပ်ထည့်တဲ့နေရာကနေ ဖိုင်ကို ရွေးထည့်ပါရှင်။",
        "၄။ စာအုပ်စင်ထဲက စာအုပ်ကို နှိပ်ပြီး ဖတ်နိုင်ပါပြီ။",
      ],
      buttons: [downloadButton, backButton, ...(channelDm ? [homeButton] : [])],
    };
  }
  if (view === "listen") {
    return {
      heading: "🎧 အသံနားထောင်နည်း",
      paragraphs: [
        "၁။ စာအုပ်စင်ထဲက နားထောင်ချင်တဲ့ စာအုပ်ကို ဖွင့်ပါရှင်။",
        "၂။ နားထောင်ခလုတ် (Start Listening) ကို နှိပ်ရင် အသံနဲ့ စဖတ်ပြပါမယ်။ ရပ်ထားတဲ့နေရာကနေ ပြန်နားထောင်ချင်ရင် Continue Listening ကို နှိပ်ပါရှင်။",
        "၃။ Android 11 နဲ့အထက် ဖုန်းတွေမှာ တိုက်ရိုက် နားထောင်နိုင်ပါတယ်။ တိုက်ရိုက် နားမထောင်နိုင်တဲ့ ဖုန်းတွေမှာတော့ App Settings ထဲမှာ Nara Lite ကို ရွေးပြီး စာအုပ်ကို ကြိုဒေါင်းထားရင် နားထောင်နိုင်ပါတယ်ရှင်။",
      ],
      buttons: [downloadButton, backButton, ...(channelDm ? [homeButton] : [])],
    };
  }
  return {
    heading: "📱 WoW Reader အသုံးပြုနည်း",
    paragraphs: [
      "၁။ အောက်က ခလုတ်ကနေ WoW Reader app ကို Download ပြီး ထည့်ပါရှင်။",
      "၂။ ဒီ Channel DM မှာ စာအုပ်နာမည် ရှာပြီး 📖 ခလုတ်ကနေ စာအုပ်ဖိုင် (EPUB) ကို Download လုပ်ပါရှင်။",
      "၃။ Download လုပ်ထားတဲ့ ဖိုင်ကို နှိပ်ဖွင့်ပြီး WoW Reader နဲ့ ဖွင့်လိုက်ရင် စာအုပ်စင်ထဲ ရောက်သွားပါမယ်။",
      "၄။ စာအုပ်ကို နှိပ်ပြီး ဖတ်နိုင်သလို အသံနဲ့ နားထောင်ချင်ရင်လည်း နားထောင်ခလုတ်ကနေ နားထောင်နိုင်ပါတယ်ရှင်။",
    ],
    buttons: [
      downloadButton,
      { text: "📚 စာအုပ်ထည့်နည်း အသေးစိတ်", callback_data: "apphelp:add" },
      { text: "🎧 အသံနားထောင်နည်း", callback_data: "apphelp:listen" },
      ...(channelDm ? [homeButton] : []),
    ],
  };
}
