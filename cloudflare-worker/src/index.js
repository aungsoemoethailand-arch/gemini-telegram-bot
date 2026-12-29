import Rabbit from "rabbit-node";
import { formatMissingRequesters, groupMissingRequests, isExactMissingMatch, missingCandidateKeys, missingConfirmationBlocks, missingPermissionDecision, missingRequestDecision, missingThresholdAlertBlocks, missingThresholdDecision, paginate } from "./missingRequests.js";
import { decideMemberTagAction, memberActivityTag, memberTagTransition } from "./memberTags.js";
import { WEBHOOK_SECRET_HEADER, webhookSetupDecision, webhookUpdateAllowed } from "./webhookSecret.js";
import { decideForeignScriptAction, foreignScriptMatch } from "./foreignScript.js";
import { directMessagesTopicId, isChannelDirectMessage, isChannelMenuGreeting, parseShelfMenuCallback, rankHeartBooks, saveToggleLabel, shelfPage } from "./shelfMenu.js";
import { appHelpContent, isAppHelpIntent, parseAppHelpCallback } from "./appHelp.js";
import { classifyBenignTelegramError, decideTelegramRetry, isBenignTelegramErrorMessage } from "./telegramRetry.js";
import { chunkHelpText, isAllowedChannelPost, isMeaningfulQuery, parseAdminHelpCallback, removeCommandRoute, reportThrottleDecision, settingEnvDefault } from "./redFixes.js";
import { PRUNE_BATCH_LIMIT, PRUNE_TABLES, errorAlertSignature, helpKindForCommand, sanitizeErrorMessage, pruneCutoffSeconds, secretaryHourlyLimit, shouldSendErrorAlert } from "./opsBundle.js";
import { SETTINGS_CATEGORIES, parseSettingsCallback, settingsCategory } from "./settingsMenu.js";
import { MISSING_PROMPT_TTL_SECONDS, SPAM_STRIKE_DECAY_SECONDS, callbackRateDecision, capSearchQuery, missingPromptExpired, missingRequestCapDecision, morningGreetingWindowOpen, parseMuteSecondsValidated } from "./yellowFixes.js";
import { ENGLISH_QUERY_GUIDANCE, isEnglishOnlySearchQuery } from "./englishQuery.js";
import { bookListLabel, htmlItemRows, htmlItemSubLines, navButtonsRow, numberedListText, pushRichItems, pushRichRow, resolveListChatType, shelfItemAction } from "./listCard.js";
import { AUTHOR_NOTIFY_TOTAL_CAP, authorBookKey, authorFollowButtonLabel, authorFollowCapDecision, isAuthorFollowMatch, parseAuthorFollowCallback, planAuthorNotifications } from "./authorFollow.js";
import { mergePopularRows } from "./popularDedupe.js";
import { previousWeekKey, selectWeeklyPopularBooks, weeklyPopularBlocks, weeklyPopularHtml, weeklyPopularWindowOpen } from "./weeklyPopular.js";
import { rehydrateSessionRows, searchTotalText, sessionRowRefs, sessionRowsNeedRehydrate } from "./searchResults.js";
import { isBroadcastGroupChat, storedChatType } from "./connectedChats.js";

// No result cap: search filters the cached catalog in memory, so all
// matches return and pagination (5/page) covers them; the heading
// total is the true match count (owner item 3, 2026-12-30).
const BOOK_RESULTS_PER_PAGE = 5;
const BOOK_RESULTS_INLINE_LIMIT = 5;
const BOOKISH_DISCUSSION_GROUP_ID = "-1004383732608";
const BOOKISH_DISCUSSION_GROUP_INVITE = "https://t.me/+x-0-C906GVoxM2Vl";
const NON_MEMBER_DAILY_SEARCH_LIMIT = 2;

const SEARCH_INTROS = [
  "စာအုပ်စာရင်းကို ရှာပေးထားပါတယ်ရှင်။",
  "ရှာတွေ့တဲ့ စာအုပ်တွေကို စုစည်းပေးထားပါတယ်ရှင်။",
  "ဒီနာမည်နဲ့ ကိုက်ညီတဲ့ စာအုပ်တွေကို တွေ့ပါပြီရှင်။",
  "စာအုပ်လေးတွေကို ရှာပေးထားပါတယ်နော်။",
  "ရလဒ်တွေ ရှာတွေ့ပါပြီရှင်။ အောက်မှာ ကြည့်လို့ရပါတယ်နော်။",
  "မေးထားတဲ့ စာရေးသူ/စာအုပ်နာမည်နဲ့ ကိုက်တာတွေကို ရှာပေးထားပါတယ်ရှင်။",
  "အောက်မှာ စာအုပ်လင့်တွေနဲ့အတူ စီပေးထားပါတယ်နော်။",
  "တွေ့ထားတဲ့ စာအုပ်လေးတွေကို တစ်နေရာတည်းမှာ စုထားပေးပါတယ်ရှင်။",
  "ရှာပေးထားတဲ့ စာအုပ်တွေထဲက ကြိုက်တာလေး ရွေးကြည့်လို့ရပါတယ်နော်။",
  "စာအုပ်တွေကို စစ်ပြီး ရှာတွေ့သမျှ ပြပေးထားပါတယ်ရှင်။",
  "ဒီရှာဖွေမှုအတွက် ရလဒ်ကောင်းလေးတွေ တွေ့ပါပြီနော်။",
  "စာအုပ်ရှာပေးထားပါတယ်ရှင်၊ အောက်က ခလုတ်လေးတွေကနေ တိုက်ရိုက်ဖတ်လို့ရပါတယ်။",
];
const lastSearchIntro = new Map();
const lastNoResult = new Map();
const lastPdfNote = new Map();
const chatWriteCache = new Map();
const userWriteCache = new Map();
const searchThrottle = new Map();
const searchSessionCache = new Map();
const runtimeSettingsCache = new Map();
const runtimeSettingsValues = new Map();
const channelMissingTextSetup = new Map();
const spamWordsSetup = new Map();
const memberActivityBuffer = new Map();
let runtimeSettingsLoadedAt = 0;
let botIdentityCache = null;
let secretaryLimitLogWindow = 0;
let bookRowsCache = null;
let bookSearchEntriesCache = null;
let bookRowsCacheAt = 0;
let aiReplyQueue = Promise.resolve();
const reportThrottleCache = new Map();

function nextSearchIntro(chatId) {
  const previous = lastSearchIntro.get(String(chatId));
  const choices = SEARCH_INTROS.map((_, index) => index).filter((index) => index !== previous);
  const index = choices[Math.floor(Math.random() * choices.length)] ?? 0;
  lastSearchIntro.set(String(chatId), index);
  if (lastSearchIntro.size > 500) lastSearchIntro.delete(lastSearchIntro.keys().next().value);
  return index;
}

const NO_RESULT_RESPONSES = [
  "ဒီနာမည်နဲ့တော့ catalog ထဲမှာ မတွေ့သေးပါဘူးရှင်။ စာလုံးပေါင်းလေး ပြန်စစ်ပြီး ထပ်မေးကြည့်ပေးပါနော်။",
  "ရှာပေးကြည့်တာ ဒီတစ်ခါတော့ မတွေ့သေးဘူးရှင်။ စာရေးသူနာမည်ပဲဖြစ်ဖြစ်၊ စာအုပ်နာမည်ပဲဖြစ်ဖြစ် တစ်မျိုးစီနဲ့ မေးကြည့်လို့ရပါတယ်နော်။",
  "အခုရှိတဲ့ စာအုပ်စာရင်းထဲမှာ ဒီနာမည်လေး မပါသေးပါဘူးရှင်။ နာမည်အပြည့်အစုံ ဒါမှမဟုတ် စာလုံးနည်းနည်းနဲ့ ထပ်ရှာပေးနိုင်ပါတယ်နော်။",
  "ဒီစာအုပ်/စာရေးသူကို ရှာမတွေ့သေးပါဘူးရှင်။ စာလုံးပေါင်းတစ်ချက် ပြန်စစ်ပေးမလားနော်။",
  "မတွေ့သေးလို့ စိတ်မကောင်းပါဘူးရှင်။ နာမည်ရဲ့ တစ်စိတ်တစ်ပိုင်းလေးနဲ့ ထပ်ရှာကြည့်ပေးပါမယ်နော်။",
  "ဒီတစ်ခါတော့ ရလဒ်မထွက်သေးပါဘူးရှင်။ ရေးသားပုံနည်းနည်းပြောင်းပြီး ထပ်မေးကြည့်ပါနော်။",
  "Catalog ထဲမှာ ဒီနာမည်ကို မတွေ့ရသေးပါဘူးရှင်။ စာရေးသူနာမည်နဲ့ သီးသန့်ရှာကြည့်ရင်လည်း ရပါတယ်နော်။",
  "ရှာပေးထားပေမယ့် ဒီနာမည်နဲ့ စာအုပ် မတွေ့သေးပါဘူးရှင်။ နာမည်နည်းနည်းကွဲနေတာ ဖြစ်နိုင်လို့ ပြန်မေးကြည့်ပေးပါနော်။",
  "ဒီနာမည်လေးကို catalog ထဲမှာ မတွေ့သေးဘူးရှင်။ ထည့်သွင်းထားတဲ့ စာရင်းထဲ မပါသေးတာလည်း ဖြစ်နိုင်ပါတယ်နော်။",
  "အခုလက်ရှိစာရင်းနဲ့တော့ မတွေ့သေးပါဘူးရှင်။ အခြားစာလုံးပေါင်းပုံနဲ့ ရှာပေးရမလား ပြောပါနော်။",
  "ဒီစာအုပ်လေးကို မတွေ့သေးပါဘူးရှင်။ စာအုပ်နာမည်နဲ့ စာရေးသူနာမည်ကို ခွဲပြီး ထပ်မေးကြည့်ပါနော်။",
  "ရှာကြည့်ပြီးပါပြီရှင်၊ ဒီနာမည်နဲ့ ကိုက်ညီတာ မတွေ့သေးပါဘူး။ နာမည်အတိုလေးနဲ့ ထပ်စမ်းကြည့်လို့ရပါတယ်နော်။",
];

function nextNoResult(chatId) {
  const key = String(chatId);
  const previous = lastNoResult.get(key);
  const choices = NO_RESULT_RESPONSES.map((_, index) => index).filter((index) => index !== previous);
  const index = choices[Math.floor(Math.random() * choices.length)] ?? 0;
  lastNoResult.set(key, index);
  if (lastNoResult.size > 500) lastNoResult.delete(lastNoResult.keys().next().value);
  return NO_RESULT_RESPONSES[index];
}

const PDF_NOTES = [
  "PDF ဖိုင်တော့ မလုပ်ပေးထားဘူးရှင်။ ဒီစာအုပ်အတွက် EPUB ဖိုင်ပဲ ရှိပါတယ်နော်။ အောက်ကခလုတ်လေးကနေ ဖွင့်ကြည့်လို့ရပါတယ်ရှင်။",
  "ဒီစာအုပ်ကို PDF အနေနဲ့ မတင်ထားပါဘူးရှင်။ EPUB ဖိုင်ရှိလို့ အောက်က link လေးကနေ ရယူဖတ်ရှုနိုင်ပါတယ်နော်။",
  "PDF မဟုတ်ဘဲ EPUB format နဲ့ပဲ စီစဉ်ပေးထားပါတယ်ရှင်။ စာအုပ်ကို အောက်ကခလုတ်ကနေ ဖွင့်ကြည့်လို့ရပါတယ်နော်။",
  "မေးထားတဲ့စာအုပ် ရှိပါတယ်ရှင်။ PDF မလုပ်ထားဘဲ EPUB ဖိုင်ပဲ ပြင်ဆင်ထားတာပါနော်။",
  "ဒီစာအုပ်အတွက် ရှိထားတဲ့ဖိုင်က EPUB ဖိုင်ပါရှင်။ PDF version မရှိသေးပါဘူးနော်။ အောက်မှာ link ထည့်ပေးထားပါတယ်။",
];

function nextPdfNote(chatId) {
  const key = String(chatId);
  const previous = lastPdfNote.get(key);
  const choices = PDF_NOTES.map((_, index) => index).filter((index) => index !== previous);
  const index = choices[Math.floor(Math.random() * choices.length)] ?? 0;
  lastPdfNote.set(key, index);
  if (lastPdfNote.size > 500) lastPdfNote.delete(lastPdfNote.keys().next().value);
  return PDF_NOTES[index];
}


function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function userMention(user) {
  if (!user?.id) return "";
  const name = user.username ? `@${user.username}` : ([user.first_name, user.last_name].filter(Boolean).join(" ") || "မိတ်ဆွေ");
  return `<a href="tg://user?id=${user.id}">${escapeHtml(name)}</a>`;
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function reserveAiDailyQuota(env, userId) {
  const id = String(userId || "");
  if (!id) return true;
  if (adminId(env) && id === adminId(env)) return true;
  const unlimited = await env.DB.prepare("SELECT user_id FROM ai_unlimited_users WHERE user_id=?").bind(id).first();
  if (unlimited?.user_id) return true;
  // Daily AI quota resets at Myanmar Standard Time midnight (UTC+06:30).
  const day = new Date(Date.now() + (6.5 * 60 * 60 * 1000)).toISOString().slice(0, 10);
  const now = Math.floor(Date.now() / 1000);
  const result = await env.DB.prepare(`
    INSERT INTO ai_daily_usage(user_id,usage_day,request_count,updated_at)
    VALUES(?,?,1,?)
    ON CONFLICT(user_id,usage_day) DO UPDATE SET
      request_count=request_count+1,
      updated_at=excluded.updated_at
      WHERE request_count < 15
  `).bind(id, day, now).run();
  return Number(result?.meta?.changes || 0) > 0;
}

async function refundAiDailyQuota(env, userId) {
  const id = String(userId || "");
  if (!id || (adminId(env) && id === adminId(env))) return;
  try {
    const unlimited = await env.DB.prepare("SELECT user_id FROM ai_unlimited_users WHERE user_id=?").bind(id).first();
    if (unlimited?.user_id) return;
    const day = new Date(Date.now() + (6.5 * 60 * 60 * 1000)).toISOString().slice(0, 10);
    await env.DB.prepare(
      "UPDATE ai_daily_usage SET request_count=MAX(0,request_count-1),updated_at=? WHERE user_id=? AND usage_day=? AND request_count>0"
    ).bind(Math.floor(Date.now() / 1000), id, day).run();
  } catch (error) {
    console.log("AI quota refund skipped", error?.message || "unknown error");
  }
}

async function reserveChannelSearchQuota(env, message) {
  const isSearchDm = message?.chat?.is_direct_messages || message?.chat?.type === "private";
  if (!isSearchDm || !runtimeSetting(env, "search_quota", settingDefault(env, "SEARCH_QUOTA_ENABLED"))) return true;
  const userId = String(message?.from?.id || "");
  if (!userId) return false;
  if (adminId(env) && userId === adminId(env)) return true;
  const premium = await env.DB.prepare("SELECT user_id FROM channel_search_premium_users WHERE user_id=?").bind(userId).first();
  if (premium?.user_id) return true;
  const memberUnlimited = Boolean(message?.chat?.is_direct_messages) && runtimeSetting(env, "member_search_unlimited", settingDefault(env, "MEMBER_SEARCH_UNLIMITED"));
  if (memberUnlimited && await isBookishDiscussionMember(env, userId)) return true;
  const dailyLimit = memberUnlimited ? nonMemberDailySearchLimit(env) : 10;
  // Bot DM and Channel Direct Message search quota reset at Myanmar Standard Time midnight (UTC+06:30).
  const day = new Date(Date.now() + (6.5 * 60 * 60 * 1000)).toISOString().slice(0, 10);
  const now = Math.floor(Date.now() / 1000);
  const result = await env.DB.prepare(`
    INSERT INTO channel_search_daily_usage(user_id,usage_day,search_count,updated_at)
    VALUES(?,?,1,?)
    ON CONFLICT(user_id,usage_day) DO UPDATE SET
      search_count=search_count+1,
      updated_at=excluded.updated_at
      WHERE search_count < ?
  `).bind(userId, day, now, dailyLimit).run();
  return Number(result?.meta?.changes || 0) > 0;
}

async function isBookishDiscussionMember(env, userId) {
  try {
    const result = await telegram(env, "getChatMember", { chat_id: BOOKISH_DISCUSSION_GROUP_ID, user_id: String(userId) });
    return ["member", "administrator", "creator"].includes(String(result?.result?.status || ""));
  } catch (error) {
    console.log("Bookish Discussion membership check failed", error?.message || "unknown error");
    return false;
  }
}

function channelSearchQuotaMessage(message, env) {
  const mention = userMention(message?.from);
  const memberMode = Boolean(message?.chat?.is_direct_messages) && runtimeSetting(env, "member_search_unlimited", settingDefault(env, "MEMBER_SEARCH_UNLIMITED"));
  if (memberMode) {
    return `${mention ? `${mention} ` : ""}ဒီနေ့ စာအုပ်ရှာဖွေမှု ${nonMemberDailySearchLimit(env)} ကြိမ် ပြည့်သွားပါပြီ။ Bookish Discussion Group member များသာ အကန့်အသတ်မရှိ ရှာနိုင်ပါတယ်။ Unlimited ရှာလိုပါက group ထဲဝင်ပြီး member ဖြစ်ထားပေးပါနော်။`;
  }
  return `${mention ? `${mention} ` : ""}ဒီနေ့ စာအုပ်ရှာဖွေမှု ၁၀ ကြိမ် ပြည့်သွားပါပြီရှင်။ တစ်ရက်စာ ရှာနိုင်ခွင့်ကုန်သွားပါပြီ။ နောက်နေ့မှ ပြန်ရှာပေးပါနော်။`;
}

function channelSearchQuotaExtra(env, message, cleanup = {}) {
  if (!message?.chat?.is_direct_messages || !runtimeSetting(env, "member_search_unlimited", settingDefault(env, "MEMBER_SEARCH_UNLIMITED"))) return cleanup;
  return {
    ...cleanup,
    reply_markup: { inline_keyboard: [[{ text: "📚 Bookish Discussion Group သို့ဝင်ရန်", url: BOOKISH_DISCUSSION_GROUP_INVITE }]] },
  };
}

async function sendChannelQuotaResponse(env, message, cleanup = {}) {
  const chatId = message?.chat?.id;
  const richEnabled = Boolean(message?.chat?.is_direct_messages)
    && runtimeSetting(env, "member_search_unlimited", settingDefault(env, "MEMBER_SEARCH_UNLIMITED"))
    && richSearchEnabled(env, "channel_dm");
  if (richEnabled) {
    const mention = userMention(message?.from);
    const blocks = [
      { type: "heading", size: 2, text: mention ? richMentionText(mention, "🔒 ရှာဖွေမှုကန့်သတ်ချက်") : "🔒 ရှာဖွေမှုကန့်သတ်ချက်" },
      { type: "paragraph", text: `ဒီနေ့ စာအုပ်ရှာဖွေမှု ${nonMemberDailySearchLimit(env)} ကြိမ် ပြည့်သွားပါပြီ။` },
      { type: "paragraph", text: "Bookish Discussion Group member များသာ Channel Direct Message မှာ အကန့်အသတ်မရှိ ရှာနိုင်ပါတယ်။ Unlimited ရှာလိုပါက group ထဲဝင်ပြီး member ဖြစ်ထားပေးပါနော်။" },
      { type: "buttons", align: "center", buttons: [{ text: "📚 Bookish Discussion Group သို့ ဝင်ရန်", url: BOOKISH_DISCUSSION_GROUP_INVITE }] },
    ];
    try { return await sendRichMessage(env, chatId, { blocks, is_rtl: false }, cleanup); } catch (error) { console.log("Rich quota message failed; using HTML fallback", error?.message || "unknown error"); }
  }
  return sendMessage(env, chatId, channelSearchQuotaMessage(message, env), channelSearchQuotaExtra(env, message, cleanup));
}

function queueAiReply(task) {
  const run = aiReplyQueue.then(async () => {
    const result = await task();
    await sleep(5000);
    return result;
  });
  aiReplyQueue = run.catch(() => null);
  return run;
}

function normalizeMyanmarInput(value) {
  let text = String(value ?? "");

  // Convert text containing Zawgyi-only code points before Unicode cleanup.
  // Do not run this on ordinary Unicode text: the converter is intentionally
  // gated because blindly converting Unicode damages valid Burmese text.
  if (/[\u105A\u1060-\u109F]/u.test(text)) text = Rabbit.zg2uni(text);
  text = text.normalize("NFKC");

  // iOS/Android Myanmar keyboards can place the ေ vowel before the base
  // consonant, while the catalog may contain the canonical base+medial+ေ
  // order. Make both forms compare equally without changing displayed text.
  text = text.replace(/\u1031([\u1000-\u1021])([\u103b-\u103e]*)/gu, "$1$2\u1031");
  text = text.replace(/\u1031{2,}/gu, "\u1031");

  // Common keyboard spelling/order variants for Myanmar combining marks.
  text = text
    .replace(/\u103a\u1037/gu, "\u1037\u103a")
    .replace(/\u1037\u1038/gu, "\u1038\u1037")
    // Keyboard variants can encode ဇော် as ဇေါ် (ါ vs ာ).
    .replace(/\u102b\u103a/gu, "\u102c\u103a")
    // Equivalent Burmese conjunction spellings should search identically:
    // နှင့် / နှင့် / နဲ့ are commonly entered by different keyboards.
    .replace(/နှင့်|နှင့်|နဲ့/gu, "နဲ့");
  return text;
}

function normalize(value) {
  return normalizeMyanmarInput(value)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, "")
    .replace(/[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]/gu, "")
    // Myanmar search tolerates omitted/extra tone marks entered by
    // different keyboards: း (U+1038) and ့ (U+1037).
    .replace(/[\u1037\u1038]/gu, "")
    .toLowerCase()
    .replace(/[\s\-–—_.,၊။:;!?()[\]{}"'`/\\|+*=<>၊။၊]+/gu, "");
}

function popularSearchScope(message) {
  return isChannelDirectMessage(message) ? "channel_dm" : null;
}

function searchChatType(message) {
  return isChannelDirectMessage(message) ? "channel_dm" : (message?.chat?.type || "private");
}

function popularPeriodKeys(timestamp = Date.now()) {
  const myanmarDate = new Date(timestamp + (6.5 * 60 * 60 * 1000));
  const year = myanmarDate.getUTCFullYear();
  const month = myanmarDate.getUTCMonth();
  const day = myanmarDate.getUTCDate();
  const daysFromMonday = (myanmarDate.getUTCDay() + 6) % 7;
  const weekStart = new Date(Date.UTC(year, month, day - daysFromMonday));
  return {
    week: weekStart.toISOString().slice(0, 10),
    month: `${year}-${String(month + 1).padStart(2, "0")}`,
  };
}

async function recordPopularSearch(env, message, query) {
  const scope = popularSearchScope(message);
  const queryText = String(query || "").trim().replace(/\s+/gu, " ");
  const searchKey = normalize(queryText);
  const userId = String(message?.from?.id || "");
  if (!scope || !searchKey || !userId || queryText.length > 200) return;
  const now = Math.floor(Date.now() / 1000);
  const periods = popularPeriodKeys(now * 1000);
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO popular_searches(scope,search_key,query_text,total_searches,last_searched_at) VALUES(?,?,?,1,?) ON CONFLICT(scope,search_key) DO UPDATE SET total_searches=total_searches+1,query_text=excluded.query_text,last_searched_at=excluded.last_searched_at"
    ).bind(scope, searchKey, queryText, now),
    env.DB.prepare(
      "INSERT INTO popular_search_users(scope,search_key,user_id,search_count,last_searched_at) VALUES(?,?,?,1,?) ON CONFLICT(scope,search_key,user_id) DO UPDATE SET search_count=search_count+1,last_searched_at=excluded.last_searched_at"
    ).bind(scope, searchKey, userId, now),
    env.DB.prepare(
      "INSERT INTO popular_search_periods(scope,period_type,period_key,search_key,query_text,total_searches,last_searched_at) VALUES(?,?,?,?,?,1,?) ON CONFLICT(scope,period_type,period_key,search_key) DO UPDATE SET total_searches=total_searches+1,query_text=excluded.query_text,last_searched_at=excluded.last_searched_at"
    ).bind(scope, "week", periods.week, searchKey, queryText, now),
    env.DB.prepare(
      "INSERT INTO popular_search_period_users(scope,period_type,period_key,search_key,user_id,search_count,last_searched_at) VALUES(?,?,?,?,?,1,?) ON CONFLICT(scope,period_type,period_key,search_key,user_id) DO UPDATE SET search_count=search_count+1,last_searched_at=excluded.last_searched_at"
    ).bind(scope, "week", periods.week, searchKey, userId, now),
    env.DB.prepare(
      "INSERT INTO popular_search_periods(scope,period_type,period_key,search_key,query_text,total_searches,last_searched_at) VALUES(?,?,?,?,?,1,?) ON CONFLICT(scope,period_type,period_key,search_key) DO UPDATE SET total_searches=total_searches+1,query_text=excluded.query_text,last_searched_at=excluded.last_searched_at"
    ).bind(scope, "month", periods.month, searchKey, queryText, now),
    env.DB.prepare(
      "INSERT INTO popular_search_period_users(scope,period_type,period_key,search_key,user_id,search_count,last_searched_at) VALUES(?,?,?,?,?,1,?) ON CONFLICT(scope,period_type,period_key,search_key,user_id) DO UPDATE SET search_count=search_count+1,last_searched_at=excluded.last_searched_at"
    ).bind(scope, "month", periods.month, searchKey, userId, now),
  ]);
}

async function popularSearchReport(env, message, requestedPeriod = "all") {
  const scope = "channel_dm";
  const period = ["week", "month"].includes(requestedPeriod) ? requestedPeriod : "all";
  let rows;
  let title = "Channel Direct Message — စုစုပေါင်း";
  // Fetch extra candidates, then merge spelling/query variants that resolve
  // to the same book (see popularDedupe.js) before taking the top 10.
  if (period === "all") {
    rows = await env.DB.prepare(
      "SELECT s.search_key,s.query_text,s.total_searches,s.last_searched_at,COUNT(DISTINCT u.user_id) AS unique_users,GROUP_CONCAT(u.user_id) AS user_ids FROM popular_searches s LEFT JOIN popular_search_users u ON u.scope=s.scope AND u.search_key=s.search_key WHERE s.scope=? GROUP BY s.scope,s.search_key,s.query_text,s.total_searches,s.last_searched_at HAVING COUNT(DISTINCT u.user_id) >= 5 ORDER BY s.total_searches DESC,unique_users DESC,s.last_searched_at DESC LIMIT 50"
    ).bind(scope).all();
  } else {
    const periodKey = popularPeriodKeys()[period];
    title = `Channel Direct Message — ${period === "week" ? `ဒီတစ်ပတ် (${periodKey})` : `ဒီလ (${periodKey})`}`;
    rows = await env.DB.prepare(
      "SELECT p.search_key,p.query_text,p.total_searches,p.last_searched_at,COUNT(DISTINCT u.user_id) AS unique_users,GROUP_CONCAT(u.user_id) AS user_ids FROM popular_search_periods p LEFT JOIN popular_search_period_users u ON u.scope=p.scope AND u.period_type=p.period_type AND u.period_key=p.period_key AND u.search_key=p.search_key WHERE p.scope=? AND p.period_type=? AND p.period_key=? GROUP BY p.scope,p.period_type,p.period_key,p.search_key,p.query_text,p.total_searches,p.last_searched_at HAVING COUNT(DISTINCT u.user_id) >= 5 ORDER BY p.total_searches DESC,unique_users DESC,p.last_searched_at DESC LIMIT 50"
    ).bind(scope, period, periodKey).all();
  }
  const candidates = [];
  for (const row of rows.results || []) {
    const found = await searchBooks(env, row.query_text);
    candidates.push({ ...row, book: found.find((book) => book.title && book.link) || null });
  }
  const merged = mergePopularRows(candidates, normalize, 10);
  if (!merged.length) return `<b>📈 Popular Search — ${title}</b>\n\nအနည်းဆုံး လူ ၅ ယောက်က ရှာထားတဲ့ လူကြိုက်များသော ရှာဖွေမှု မရှိသေးပါ။`;
  const lines = merged.map((row, index) => `${index + 1}. <b>${escapeHtml(row.query_text)}</b> — 👥 လူ ${Number(row.unique_users || 0).toLocaleString()} ယောက် · 🔎 ${Number(row.total_searches || 0).toLocaleString()} ကြိမ်`);
  return `<b>📈 Popular Search — ${title}</b>\n\nအများဆုံးရှာထားသော စာရေးသူ/စာအုပ်နာမည်များ\n\n${lines.join("\n")}\n\n<i>လူဦးရေ = မတူညီသော user အရေအတွက်၊ ရှာကြိမ် = စုစုပေါင်းရှာဖွေမှု</i>`;
}

const CATEGORY_SEARCH_ALIASES = [
  ["philosophy", "အတွေးအခေါ်"],
  ["အတွေးအခေါ်စာပေ", "အတွေးအခေါ်"],
  ["ရသစာပေ", "ရသ"],
  ["ဘာသာပြန်စာပေ", "ဘာသာပြန်"],
  ["ဘာသာရေးစာပေ", "ဘာသာရေး"],
  ["တိုးတက်ရေးစာပေ", "တိုးတက်ရေး"],
  ["သမိုင်းစာပေ", "သမိုင်းနောက်ခံ"],
  ["သမိုင်းနောက်ခံစာပေ", "သမိုင်းနောက်ခံ"],
  ["ဟာသစာပေ", "ဟာသ"],
  ["ကဗျာစာပေ", "ကဗျာ"],
  ["ဝတ္ထုတိုစာပေ", "ဝတ္ထုတိုများ"],
  ["အတ္ထုပတ္တိစာပေ", "အတ္ထုပတ္တိ"],
  ["နိုင်ငံရေးစာပေ", "နိုင်ငံရေး"],
];

function categorySearchNeedle(value) {
  let compact = normalize(value);
  for (const [alias, canonical] of CATEGORY_SEARCH_ALIASES.sort((a, b) => normalize(b[0]).length - normalize(a[0]).length)) {
    if (compact.includes(normalize(alias))) return normalize(canonical);
  }
  compact = compact
    .replace(/(?:စာအုပ်များ|စာအုပ်တွေ|စာအုပ်များကို|စာအုပ်တွေကို|စာအုပ်|စာပေ|တွေ|များ|များကို|ရှိလား|ရှိမရှိ|ပေးပါ|ပေး|ရှာပေး)/gu, "")
    .trim();
  return compact;
}

function extractNaturalSearchQuery(text) {
  const original = String(text || "").trim();
  if (!original || original.startsWith("/")) return null;
  const compact = normalize(original);
  const looksLikeBookQuestion = /စာအုပ်|စာရင်း|epub|pdf|file|ဖိုင်|ရှိလား|ရှိလဲ|ရှိသလား|ရှိပါသလား|ရှိမလား|ရှိမရှိ|ရနိုင်မလား|ရမလား|ရှာပေး|ရှာပါ|ရှာချင်|လိုချင်|ဘယ်နှအုပ်|ဘယ်လောက်|အရေအတွက်|ဘယ်စာအုပ်|ရှိသလောက်|ပြပေး/.test(compact);
  if (!looksLikeBookQuestion) return null;
  let query = original
    .replace(/^\s*(?:ဆရာမကြီး|ဆရာကြီး|ဆရာမ|ဆရာ|ဒေါက်တာ|ဦး|ဒေါ်)\s*/gu, "")
    .replace(/(?:စာအုပ်နာမည်|စာအုပ်အမည်|စာအုပ်လေးတွေ|စာအုပ်လေး|စာအုပ်တွေ|စာအုပ်များ|စာအုပ်|epub|pdf|file|ဖိုင်|လေး)/giu, " ")
    .replace(/(?:ခင်ဗျား|ခင်ဗျ|ပါရှင့်|ပါရှင်|ရှင့်|ရှင်|ဗျ|နော်|ရှိမရှိ|ရနိုင်မလား|ရမလား|ရှိလား|ရှိလဲ|ရှိသလား|ရှိပါသလား|ရှိမလား|ရှိသေးလား|ရှိတယ်လား|မရှိဘူးလား|ရှိသလောက်|ပါသလား|လား)/gu, " ")
    .replace(/(?:ခင်ဗျား|ခင်ဗျ|ပါရှင့်|ပါရှင်|ရှင့်|ရှင်|ဗျ|နော်)/gu, " ")
    .replace(/(?:ရှာပေးပါ|ရှာပေး|ရှာပါ|ရှာချင်တယ်|ရှာချင်|ရှာပေးစေချင်|လိုချင်တယ်|လိုချင်|ပေးပါ|ပြပေးပါ|ပြပေး|ဖြေပေးပါ)/gu, " ")
    .replace(/(?:ဘယ်နှအုပ်|ဘယ်နှစ်အုပ်|ဘယ်လောက်|အရေအတွက်|ဘယ်စာအုပ်|ဘယ်ဟာ)/gu, " ")
    .replace(/(?:review|စာအုပ်အညွှန်း|သုံးသပ်ချက်|အညွှန်း)/giu, " ")
    .replace(/(?:အကြောင်းအရာ|အကြောင်းကို|အကြောင်းလေး|အကြောင်း)/gu, " ")
    .replace(/(?:ရဲ့|၏|ရေးတဲ့|ရေးသော|ရေးသည့်|သည်|ကော|ကို|အကြောင်း)/gu, " ")
    .replace(/[၊။!?၊,:;()\[\]{}"'`]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!query || query.length < 2) return null;
  return { query, compact: normalize(query), requestedFormat: /(?:pdf|ပီဒီအက်ဖ်)/iu.test(original) ? "pdf" : "" };
}

function isExplicitSecretaryBookSearch(text) {
  const value = String(text || "").trim();
  if (/^\/(?:search|find)(?:@\w+)?(?:\s|$)/iu.test(value)) return true;
  return /(?:စာအုပ်|စာရေးသူ|စာအုပ်နာမည်).*(?:ရှာပေး|ရှာပါ|ရှာချင်|ရှိလား|ရှိမရှိ|ပေးပါ|လိုချင်)/u.test(value)
    || /(?:ရှာပေး|ရှာပါ|ရှာချင်).*(?:စာအုပ်|စာရေးသူ|စာအုပ်နာမည်)/u.test(value);
}

const REVIEW_SITE_BASE = "https://whispermmepub.github.io/Review/";

function stripHtml(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<\/(?:p|div|h[1-6]|li|blockquote)>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function reviewMatches(query) {
  const cleanedQuery = String(query || "").replace(/(?:အကြောင်းအရာ|အညွှန်း|အကြောင်း|review|summary|ဘာလဲ)/gi, " ").trim();
  const needle = normalize(cleanedQuery);
  const terms = cleanedQuery.split(/\s+/).map(normalize).filter((term) => term.length > 1);
  if (!needle) return [];
  try {
    const response = await fetch(`${REVIEW_SITE_BASE}assets/posts.json`, { headers: { "user-agent": "gemini-telegram-webhook/1.0" } });
    if (!response.ok) return [];
    const posts = await response.json();
    const ranked = (posts || []).map((post) => {
      const haystack = normalize([post.title, post.author, post.excerpt].join(" "));
      const matched = terms.filter((term) => haystack.includes(term)).length;
      const score = haystack.includes(needle) ? 1 : (terms.length ? matched / terms.length : 0);
      return { post, score };
    }).filter((item) => item.score >= (terms.length > 1 ? 0.5 : 1)).sort((a, b) => b.score - a.score).slice(0, 5);
    const results = [];
    for (const { post } of ranked) {
      const link = new URL(String(post.link || ""), REVIEW_SITE_BASE).toString();
      let body = String(post.excerpt || "");
      try {
        const detail = await fetch(link, { headers: { "user-agent": "gemini-telegram-webhook/1.0" } });
        if (detail.ok) body = stripHtml(await detail.text());
      } catch {}
      results.push({ author: post.author || "", title: post.title || "", link, body: body.slice(0, 3500) });
    }
    return results;
  } catch (error) {
    console.error("Review lookup failed", error?.message || "unknown error");
    return [];
  }
}

async function localReviewMatches(env, query) {
  const cleanedQuery = String(query || "").replace(/(?:အကြောင်းအရာ|အညွှန်း|အကြောင်း|review|summary|ဘာလဲ)/gi, " ").trim();
  const needle = normalize(cleanedQuery);
  const rows = await env.DB.prepare("SELECT chat_id,author,title,category,link,raw_text,normalized_title,normalized_author,is_review FROM books WHERE is_review=1 ORDER BY id DESC").all();
  return (rows.results || []).filter((row) => {
    const raw = String(row.raw_text || "");
    return (row.normalized_author || normalize(row.author)).includes(needle) || (row.normalized_title || normalize(row.title)).includes(needle) || normalize(raw).includes(needle);
  }).slice(0, 5).map((row) => ({ author: row.author || "", title: row.title || "", link: row.link || "", body: String(row.raw_text || "").slice(0, 3500) }));
}

function messageLink(chatId, messageId) {
  const id = String(chatId);
  return id.startsWith("-100") ? `https://t.me/c/${id.slice(4)}/${messageId}` : "";
}

function channelPostLink(chat, messageId) {
  if (chat?.username) return `https://t.me/${chat.username}/${messageId}`;
  return messageLink(chat?.id, messageId);
}

function extractEpubRecord(post) {
  const fileName = String(post?.document?.file_name || "").trim();
  if (!/\.epub$/iu.test(fileName)) return null;
  const caption = String(post?.caption || "").trim();
  const baseName = fileName.replace(/\.epub$/iu, "").replace(/[._]+/gu, " ").replace(/\s+/gu, " ").trim();
  const source = caption || baseName;
  const cleaned = source.replace(/https?:\/\/\S+/giu, " ").replace(/\s+/gu, " ").trim();
  const labelledTitle = cleaned.match(/(?:စာအုပ်နာမည်|စာအုပ်အမည်|title|book)\s*[:：-]\s*(.+?)(?=\s+(?:စာရေးသူ|author|စာအုပ်အမျိုးအစား|စာပေအမျိုးအစား|အမျိုးအစား|category|genre)\s*[:：-]|$)/iu)?.[1]?.trim();
  const labelledAuthor = cleaned.match(/(?:စာရေးသူ|author)\s*[:：-]\s*(.+?)(?=\s+(?:စာအုပ်အမျိုးအစား|စာပေအမျိုးအစား|အမျိုးအစား|category|genre)\s*[:：-]|$)/iu)?.[1]?.trim();
  const labelledCategory = cleaned.match(/(?:စာအုပ်အမျိုးအစား|စာပေအမျိုးအစား|အမျိုးအစား|category|genre)\s*[:：-]\s*(.+)$/iu)?.[1]?.trim();
  const parts = splitMetadataParts(cleaned);
  const title = labelledTitle || parts[0] || baseName;
  const author = labelledAuthor || parts[1] || "";
  const category = normalizeBookCategory(labelledCategory || parts[2] || "");
  return { author, title, category, link: channelPostLink(post.chat, post.message_id) };
}
function isGroupMessage(message) {
  return !isChannelDirectMessage(message) && ["group", "supergroup"].includes(message?.chat?.type);
}

function isGroupChat(chat) {
  return !chat?.is_direct_messages && ["group", "supergroup"].includes(chat?.type);
}
function directMessageExtra(message) {
  if (!isChannelDirectMessage(message)) return {};
  const topicId = directMessagesTopicId(message) ?? message?.message_thread_id;
  return topicId != null ? { direct_messages_topic_id: topicId } : {};
}
function autoDeleteEnabled(env) {
  return runtimeSetting(env, "autodelete", settingDefault(env, "AUTO_DELETE_ENABLED"));
}

function allowCatalogSearch(message) {
  const key = `${String(message?.chat?.id || "unknown")}:${String(message?.from?.id || "unknown")}`;
  const now = Date.now();
  const recent = (searchThrottle.get(key) || []).filter((timestamp) => now - timestamp < 10000);
  if (recent.length >= 4) {
    searchThrottle.set(key, recent);
    return false;
  }
  recent.push(now);
  searchThrottle.set(key, recent);
  if (searchThrottle.size > 2000) searchThrottle.delete(searchThrottle.keys().next().value);
  return true;
}

function morningGreetingEnabled(env) {
  return runtimeSetting(env, "morning", settingDefault(env, "ENABLE_MORNING_GREETING"));
}

function weeklyPopularEnabled(env) {
  return runtimeSetting(env, "weekly_popular", settingDefault(env, "WEEKLY_POPULAR_ENABLED"));
}

function memberGreetingEnabled(env) {
  return env.ENABLE_MEMBER_GREETING !== "false" && env.ENABLE_MEMBER_GREETING !== "0";
}

function commandDeleteSeconds(env) {
  return Math.max(0, Number(env.COMMAND_AUTO_DELETE_SECONDS || 30));
}

function resultDeleteSeconds(env) {
  return Math.max(0, Number(env.AUTO_DELETE_MINUTES || 3) * 60);
}

function adminId(env) {
  return String(env.ADMIN_TELEGRAM_ID || env.ADMIN_TELEGRAM_ID2 || "").trim();
}

const BOT_SETTING_DEFS = [
  ["dm_search", "🔎 Bot DM ရှာခွင့်", "DM_SEARCH_ENABLED"],
  ["search_quota", "🔢 Search Quota (Bot DM + Channel DM)", "SEARCH_QUOTA_ENABLED"],
  ["morning", "🌅 မနက်နှုတ်ဆက်", "ENABLE_MORNING_GREETING"],
  ["group_ai", "🤖 Group AI", "GROUP_AI_ENABLED"],
  ["dm_ai", "💬 Bot DM AI", "DM_AI_ENABLED"],
  ["channel_ai", "📣 Channel DM AI", "CHANNEL_DM_AI_ENABLED"],
  ["rich", "✨ Rich Messages", "ENABLE_RICH_MESSAGES"],
  ["secretary", "🧑‍💼 Secretary Mode", "SECRETARY_MODE_ENABLED"],
  ["autodelete", "🧹 Auto Delete", "AUTO_DELETE_ENABLED"],
  ["member_search_unlimited", "👥 Group Member အကန့်အသတ်မရှိ", "MEMBER_SEARCH_UNLIMITED"],
  ["spam_filter", "🚫 Spam စကားလုံး စစ်ဆေးမှု", "GROUP_SPAM_FILTER_ENABLED"],
  ["foreign_script_filter", "🌐 နိုင်ငံခြားစာ စစ်ဆေးမှု", "FOREIGN_SCRIPT_FILTER_ENABLED"],
  ["member_tags", "🏷️ Member Tag အလိုအလျောက်", "MEMBER_TAGS_ENABLED"],
  ["channel_menu", "❤️ Channel DM Menu + စာအုပ်စင်", "CHANNEL_MENU_ENABLED"],
  ["missing_notify", "🔔 တောင်းထားတဲ့စာအုပ် အသိပေးစနစ်", "MISSING_NOTIFY_ENABLED"],
  ["missing_threshold_alert", "🔔 တောင်းဆိုမှု သတိပေးချက် (လူ ၅ ယောက်)", "MISSING_THRESHOLD_ALERT_ENABLED"],
  ["group_search", "👥 Group ထဲ စာအုပ်ရှာခွင့်", "GROUP_SEARCH_ENABLED"],
  ["author_follow", "👤 စာရေးဆရာ စောင့်ကြည့်စနစ်", "AUTHOR_FOLLOW_ENABLED"],
  ["weekly_popular", "🔥 အပတ်စဉ် လူကြိုက်အများဆုံး ကြေညာချက်", "WEEKLY_POPULAR_ENABLED"],
];

async function refreshRuntimeSettings(env, force = false) {
  if (!force && Date.now() - runtimeSettingsLoadedAt < 30000) return;
  const rows = await env.DB.prepare("SELECT setting_key,setting_value FROM bot_settings").all();
  for (const row of rows.results || []) {
    const key = String(row.setting_key);
    const value = String(row.setting_value);
    runtimeSettingsCache.set(key, value === "1");
    runtimeSettingsValues.set(key, value);
  }
  runtimeSettingsLoadedAt = Date.now();
}

function runtimeSetting(env, key, fallback) {
  return runtimeSettingsCache.has(key) ? runtimeSettingsCache.get(key) : fallback;
}

function nonMemberDailySearchLimit(env) {
  const configured = Number(runtimeSettingsValues.get("non_member_search_limit"));
  return [1, 2, 5, 10, 20].includes(configured) ? configured : NON_MEMBER_DAILY_SEARCH_LIMIT;
}

function channelMissingReplyText(env, name = "") {
  const template = String(runtimeSettingsValues.get("channel_missing_reply") || "{name} သည် Channel တွင် မတင်ရသေးပါ။ မရှိပါ။");
  const safeTemplate = escapeHtml(template);
  const safeName = name ? `<b>${escapeHtml(name)}</b>` : "";
  return safeTemplate.replaceAll("{name}", safeName).trim();
}

function normalizeSpamWord(value) {
  return normalizeMyanmarInput(value).toLowerCase().replace(/[\s\-–—_.,၊။:;!?()[\]{}"'`/\\|+*=<>၊။၊]+/gu, "");
}

function memberLevelCongratulations(tag) {
  const messages = {
    "Regular Member": "🎉 Congratulations ပါ။ Group ထဲမှာ တက်တက်ကြွကြွ ပါဝင်ပြောဆိုပေးလို့ Regular Member အဆင့်ကို ရောက်ရှိသွားပါပြီ။",
    "Active Member": "🎉 Congratulations ပါ။ Group ထဲမှာ အမြဲတက်ကြွစွာ ပါဝင်ပေးလို့ Active Member အဆင့်ကို ရောက်ရှိသွားပါပြီ။",
    "Silver Member": "👏 Congratulations ပါ။ သင့်ရဲ့ တက်ကြွတဲ့ ပါဝင်မှုကြောင့် Silver Member အဆင့်ကို ရောက်ရှိသွားပါပြီ။",
    "Gold Member": "🏅 Congratulations ပါ။ Group ရဲ့ အရေးပါတဲ့ စာပေမိတ်ဆွေတစ်ဦးအဖြစ် Gold Member အဆင့်ကို ရောက်ရှိသွားပါပြီ။",
    "Top Fan": "🏆 Congratulations ပါ။ Group ထဲမှာ အများဆုံးတက်ကြွစွာ ပါဝင်သူများထဲက Top Fan အဆင့်ကို ရောက်ရှိသွားပါပြီ။",
  };
  return messages[tag] || "";
}


function memberTagsEnabled(env) {
  return runtimeSetting(env, "member_tags", settingDefault(env, "MEMBER_TAGS_ENABLED"));
}

function missingNotifyEnabled(env) {
  return runtimeSetting(env, "missing_notify", settingDefault(env, "MISSING_NOTIFY_ENABLED"));
}

function missingThresholdAlertEnabled(env) {
  return runtimeSetting(env, "missing_threshold_alert", settingDefault(env, "MISSING_THRESHOLD_ALERT_ENABLED"));
}

function authorFollowEnabled(env) {
  return runtimeSetting(env, "author_follow", settingDefault(env, "AUTHOR_FOLLOW_ENABLED"));
}

// Apply the earned tag in Telegram and record it as applied. Throws on failure
// so callers can keep tag_needs_reapply set for a later retry.
async function applyMemberTag(env, chatId, userId, tag) {
  await telegram(env, "setChatMemberTag", { chat_id: chatId, user_id: userId, tag });
  await env.DB.prepare("UPDATE group_member_activity SET current_tag=?,tag_needs_reapply=0 WHERE group_chat_id=? AND user_id=?")
    .bind(tag, String(chatId), String(userId)).run();
}

// A failed apply for an administrator/creator is expected (setChatMemberTag is
// for regular members; admins have custom titles), so stop retrying for them.
// Demotion back to member reapplies the earned tag via membershipEvent.
async function clearMemberTagRetryIfAdmin(env, chatId, userId) {
  try {
    const status = (await telegram(env, "getChatMember", { chat_id: chatId, user_id: userId })).result?.status;
    if (["administrator", "creator"].includes(status)) {
      await env.DB.prepare("UPDATE group_member_activity SET tag_needs_reapply=0 WHERE group_chat_id=? AND user_id=?")
        .bind(String(chatId), String(userId)).run();
      return true;
    }
  } catch (error) {
    console.log("Member tag admin check skipped", error?.message || "unknown error");
  }
  return false;
}

// Telegram drops the native tag on leave/ban/kick. Forget that it was applied
// (keeping message_count) and flag the earned tag for silent reapply.
async function clearAppliedMemberTag(env, chatId, userId) {
  try {
    await env.DB.prepare(
      "UPDATE group_member_activity SET current_tag='',tag_needs_reapply=CASE WHEN message_count>=10 THEN 1 ELSE 0 END WHERE group_chat_id=? AND user_id=?"
    ).bind(String(chatId), String(userId)).run();
  } catch (error) {
    console.log("Member tag clear skipped", error?.message || "unknown error");
  }
}

// Silently reapply the earned tag (rejoin / unrestrict / demotion). Never sends
// congratulations. On failure the row stays flagged so the next message or the
// cron sweep retries.
async function reapplyEarnedMemberTag(env, chatId, user) {
  if (!user?.id || user.is_bot || !memberTagsEnabled(env)) return;
  const chatKey = String(chatId);
  const userId = String(user.id);
  let row;
  try {
    row = await env.DB.prepare("SELECT message_count,current_tag,tag_needs_reapply FROM group_member_activity WHERE group_chat_id=? AND user_id=?")
      .bind(chatKey, userId).first();
  } catch (error) {
    console.log("Member tag reapply lookup skipped", error?.message || "unknown error");
    return;
  }
  if (!row) return;
  const earnedTag = memberActivityTag(row.message_count);
  if (!earnedTag) return;
  try {
    await applyMemberTag(env, chatKey, userId, earnedTag);
  } catch (error) {
    console.log("Member tag reapply skipped", error?.message || "unknown error");
    try {
      await env.DB.prepare("UPDATE group_member_activity SET current_tag='',tag_needs_reapply=1 WHERE group_chat_id=? AND user_id=?")
        .bind(chatKey, userId).run();
    } catch {}
    await clearMemberTagRetryIfAdmin(env, chatKey, userId);
  }
}

// Bounded heal for members flagged by migration 0026 or a failed apply who may
// never message again. Verifies current membership first; admins/creators are
// skipped (custom titles), left/kicked rows keep their count and flag for the
// rejoin path. Silent: no congratulations, no messages.
async function sweepMemberTagReapply(env, limit = 20) {
  if (!memberTagsEnabled(env)) return;
  let rows;
  try {
    rows = await env.DB.prepare(
      "SELECT group_chat_id,user_id,message_count FROM group_member_activity WHERE tag_needs_reapply=1 ORDER BY last_message_at DESC LIMIT ?"
    ).bind(limit).all();
  } catch (error) {
    console.log("Member tag sweep lookup skipped", error?.message || "unknown error");
    return;
  }
  for (const row of rows.results || []) {
    const earnedTag = memberActivityTag(row.message_count);
    if (!earnedTag) {
      await env.DB.prepare("UPDATE group_member_activity SET tag_needs_reapply=0 WHERE group_chat_id=? AND user_id=?")
        .bind(row.group_chat_id, row.user_id).run().catch(() => {});
      continue;
    }
    let member;
    try {
      member = (await telegram(env, "getChatMember", { chat_id: row.group_chat_id, user_id: row.user_id })).result;
    } catch (error) {
      console.log("Member tag sweep membership check skipped", error?.message || "unknown error");
      continue;
    }
    const status = member?.status || "unknown";
    if (["administrator", "creator"].includes(status) || member?.user?.is_bot) {
      await env.DB.prepare("UPDATE group_member_activity SET tag_needs_reapply=0 WHERE group_chat_id=? AND user_id=?")
        .bind(row.group_chat_id, row.user_id).run().catch(() => {});
    } else if (status === "member" || (status === "restricted" && member?.is_member)) {
      try {
        await applyMemberTag(env, row.group_chat_id, row.user_id, earnedTag);
      } catch (error) {
        console.log("Member tag sweep apply skipped", error?.message || "unknown error");
      }
    } else if (["left", "kicked"].includes(status)) {
      await env.DB.prepare("UPDATE group_member_activity SET current_tag='' WHERE group_chat_id=? AND user_id=?")
        .bind(row.group_chat_id, row.user_id).run().catch(() => {});
    }
    await sleep(100);
  }
}

async function recordGroupMemberActivity(env, message) {
  if (!isGroupMessage(message) || !message?.from?.id || message.from.is_bot || message.sender_chat?.id) return;
  if (!memberTagsEnabled(env)) return;
  const hasContent = Boolean(message.text || message.caption || channelDirectMessageHasMedia(message));
  if (!hasContent || String(message.text || "").trim().startsWith("/")) return;
  const chatId = String(message.chat.id);
  const userId = String(message.from.id);
  const now = Math.floor(Date.now() / 1000);
  const bufferKey = `${chatId}:${userId}`;
  const buffered = memberActivityBuffer.get(bufferKey) || { pending: 0, lastFlushAt: 0 };
  buffered.pending += 1;
  const shouldFlush = buffered.pending >= 5 || !buffered.lastFlushAt || (Date.now() - buffered.lastFlushAt >= 30000);
  if (!shouldFlush) {
    memberActivityBuffer.set(bufferKey, buffered);
    return;
  }
  const increment = buffered.pending;
  buffered.pending = 0;
  buffered.lastFlushAt = Date.now();
  memberActivityBuffer.set(bufferKey, buffered);
  if (memberActivityBuffer.size > 10000) memberActivityBuffer.delete(memberActivityBuffer.keys().next().value);
  try {
    const upsertSql = (withFlag) => `
      INSERT INTO group_member_activity(group_chat_id,user_id,username,first_name,last_name,message_count,last_message_at,current_tag)
      VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(group_chat_id,user_id) DO UPDATE SET
        username=excluded.username,
        first_name=excluded.first_name,
        last_name=excluded.last_name,
        message_count=group_member_activity.message_count+excluded.message_count,
        last_message_at=excluded.last_message_at
      RETURNING message_count,current_tag${withFlag ? ",tag_needs_reapply" : ""}
    `;
    const bindUpsert = (sql) => env.DB.prepare(sql)
      .bind(chatId, userId, message.from.username || "", message.from.first_name || "", message.from.last_name || "", increment, now, "").first();
    let result;
    try {
      result = await bindUpsert(upsertSql(true));
    } catch (error) {
      // Tolerate running briefly before migration 0026 lands.
      if (!String(error?.message || "").includes("tag_needs_reapply")) throw error;
      result = await bindUpsert(upsertSql(false));
    }
    const count = Number(result?.message_count || 1);
    const decision = decideMemberTagAction({
      count,
      currentTag: String(result?.current_tag || ""),
      needsReapply: Number(result?.tag_needs_reapply || 0) === 1,
    });
    if (decision.shouldApply) {
      let tagUpdated = false;
      try {
        await applyMemberTag(env, chatId, userId, decision.earnedTag);
        tagUpdated = true;
      } catch (error) {
        console.log("Member tag update skipped", error?.message || "unknown error");
        // Keep the earned tag flagged so the next flush / cron sweep retries
        // silently instead of waiting for the next level threshold.
        try {
          await env.DB.prepare("UPDATE group_member_activity SET tag_needs_reapply=1 WHERE group_chat_id=? AND user_id=?")
            .bind(chatId, userId).run();
        } catch {}
        await clearMemberTagRetryIfAdmin(env, chatId, userId);
      }
      if (tagUpdated && decision.congratulate) {
        const congratulations = memberLevelCongratulations(decision.earnedTag);
        if (congratulations) {
          try {
            await sendMessage(env, chatId, `${userMention(message.from)} ${congratulations}\n🏷️ Member Tag: <b>${escapeHtml(decision.earnedTag)}</b>`, { __deleteAfterSeconds: 30 });
          } catch (error) {
            console.log("Member level notification skipped", error?.message || "unknown error");
          }
        }
      }
    }
  } catch (error) {
    const retry = memberActivityBuffer.get(bufferKey) || { pending: 0, lastFlushAt: 0 };
    retry.pending += increment;
    retry.lastFlushAt = 0;
    memberActivityBuffer.set(bufferKey, retry);
    console.log("Member activity record skipped", error?.message || "unknown error");
  }
}

function configuredSpamWords(env) {
  const raw = String(runtimeSettingsValues.get("group_spam_words") || "");
  return raw.split(",").map((word) => word.trim()).filter((word) => word.length >= 2)
    .map((word) => ({ display: word, normalized: normalizeSpamWord(word) }))
    .filter((word) => word.normalized.length >= 2);
}

function parseSpamWordInput(value) {
  return String(value || "").split(/[,၊;\n]+/u).map((word) => word.trim()).filter((word) => word.length >= 2 && word.length <= 100);
}

async function setRuntimeSetting(env, key, enabled, userId) {
  await env.DB.prepare(
    "INSERT INTO bot_settings(setting_key,setting_value,updated_by,updated_at) VALUES(?,?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_by=excluded.updated_by,updated_at=excluded.updated_at"
  ).bind(key, enabled ? "1" : "0", String(userId || ""), Math.floor(Date.now() / 1000)).run();
  runtimeSettingsCache.set(key, Boolean(enabled));
  runtimeSettingsValues.set(key, enabled ? "1" : "0");
  runtimeSettingsLoadedAt = Date.now();
}

async function setRuntimeSettingValue(env, key, value, userId) {
  const settingValue = String(value);
  await env.DB.prepare(
    "INSERT INTO bot_settings(setting_key,setting_value,updated_by,updated_at) VALUES(?,?,?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_by=excluded.updated_by,updated_at=excluded.updated_at"
  ).bind(key, settingValue, String(userId || ""), Math.floor(Date.now() / 1000)).run();
  runtimeSettingsValues.set(key, settingValue);
  runtimeSettingsLoadedAt = Date.now();
}

function settingDefault(env, envKey) {
  return settingEnvDefault(env, envKey);
}

function isBotDmMessage(message) {
  return message?.chat?.type === "private" && !message?.chat?.is_direct_messages;
}

function botDmCatalogSearchEnabled(env) {
  return runtimeSetting(env, "dm_search", settingDefault(env, "DM_SEARCH_ENABLED"));
}

function botDmSearchRedirectText() {
  return "Bot DM မှာ စာအုပ်ရှာဖွေမှုကို ပိတ်ထားပါတယ်။ စာအုပ်ရှာရန် Channel Direct Message — https://t.me/TheBookR?direct မှာ ရှာပေးပါ။";
}

function channelEnglishSearchHint(query, chatType) {
  if (chatType !== "channel_dm" || !/[A-Za-z]/u.test(String(query || ""))) return "";
  return "English လို ရေးထားတဲ့ စာအုပ်/စာရေးသူနာမည် မတွေ့ပါက မြန်မာလို ရေးပြီး ထပ်ရှာပေးပါနော်။";
}

function settingsChatType(message) {
  return isGroupChat(message.chat) ? message.chat.type : "private";
}

// Rich-first settings surface with ordinary-button fallback only when Rich
// is off or the Rich send/edit fails. Always edits in place when asked.
async function sendSettingsSurface(env, message, { heading, paragraphs, buttonRows, edit = false }) {
  const chatType = settingsChatType(message);
  if (richSearchEnabled(env, chatType)) {
    const blocks = [{ type: "heading", size: 2, text: heading }];
    for (const text of paragraphs) blocks.push({ type: "paragraph", text });
    for (const row of buttonRows) blocks.push({ type: "buttons", align: "center", buttons: row });
    try {
      return edit
        ? await editRichMessage(env, message.chat.id, message.message_id, { blocks, is_rtl: false })
        : await sendRichMessage(env, message.chat.id, { blocks, is_rtl: false }, directMessageExtra(message));
    } catch (error) {
      console.error("Rich settings surface failed; using HTML fallback", error?.message || "unknown error");
      if (edit) return null; // never duplicate on edit failure
    }
  }
  const text = `<b>${escapeHtml(heading)}</b>\n\n${paragraphs.map((line) => escapeHtml(line)).join("\n\n")}`;
  const extra = { ...directMessageExtra(message), reply_markup: { inline_keyboard: buttonRows } };
  return edit ? editMessage(env, message.chat.id, message.message_id, text, extra) : sendMessage(env, message.chat.id, text, extra);
}

// Grouped Settings menu (approved mockup 2026-12-29): home lists the five
// categories; each category page holds its toggles/selectors/editors and
// re-renders in place on every tap.
async function settingsMenu(env, message, edit = false, categoryId = null) {
  await refreshRuntimeSettings(env);
  const category = categoryId ? settingsCategory(categoryId) : null;
  if (!category) {
    return sendSettingsSurface(env, message, {
      heading: "⚙️ Bot Settings",
      paragraphs: ["ပြင်ချင်တဲ့ အုပ်စုကို ရွေးပါရှင်။\n✅ = ဖွင့်ထားသည်\n❌ = ပိတ်ထားသည်"],
      buttonRows: SETTINGS_CATEGORIES.map((item) => [
        { text: item.title, callback_data: `setting:cat:${item.id}` },
      ]),
      edit,
    });
  }
  const defsByKey = new Map(BOT_SETTING_DEFS.map((definition) => [definition[0], definition]));
  const buttonRows = category.keys.map((key) => {
    const [, label, envKey] = defsByKey.get(key);
    const enabled = runtimeSetting(env, key, settingDefault(env, envKey));
    return [{ text: `${enabled ? "✅" : "❌"} ${label}`, callback_data: `setting:toggle:${key}` }];
  });
  const paragraphs = ["ခလုတ်နှိပ်ပြီး အဖွင့်/အပိတ် ပြောင်းနိုင်ပါတယ်ရှင်။"];
  if (category.id === "search") {
    const selectedQuota = nonMemberDailySearchLimit(env);
    paragraphs.push(`👥 Non-member တစ်နေ့ရှာခွင့် — လက်ရှိ ${selectedQuota} ကြိမ်/နေ့ (ဂဏန်းခလုတ်တွေထဲက ရွေးပါ)`);
    buttonRows.push([1, 2, 5, 10, 20].map((value) => ({
      text: `${value === selectedQuota ? "✅ " : ""}${value} ကြိမ်/နေ့`,
      callback_data: `setting:quota:${value}`,
    })));
    buttonRows.push([{ text: "✏️ မရှိကြောင်းစာသား ပြင်ရန်", callback_data: "setting:channel_missing_text" }]);
  }
  if (category.id === "ai") {
    const secretaryLimit = secretaryHourlyLimit(runtimeSettingsValues.get("secretary_hourly_limit"), env.SECRETARY_MAX_REPLIES_PER_HOUR);
    paragraphs.push(`🧑‍💼 Secretary Auto Reply — လက်ရှိ ${secretaryLimit === 0 ? "အကန့်အသတ်မရှိ" : `တစ်နာရီ ${secretaryLimit} ကြိမ်`} (အောက်က ခလုတ်တွေထဲက ရွေးပါ)`);
    buttonRows.push([10, 30, 60, 0].map((value) => ({
      text: `${value === secretaryLimit ? "✅ " : ""}${value === 0 ? "အကန့်အသတ်မရှိ" : `${value} ကြိမ်/နာရီ`}`,
      callback_data: `setting:secretary_limit:${value}`,
    })));
  }
  if (category.id === "group") {
    const spamWords = configuredSpamWords(env);
    buttonRows.push([{ text: `✏️ Spam စကားလုံးများ ပြင်ရန် (${spamWords.length})`, callback_data: "setting:spam_words" }]);
  }
  buttonRows.push([{ text: "⬅️ Settings ပြန်သွားမယ်", callback_data: "setting:home" }]);
  return sendSettingsSurface(env, message, {
    heading: category.title,
    paragraphs,
    buttonRows,
    edit,
  });
}

async function rememberUser(env, user) {
  if (!user?.id) return;
  const cacheKey = String(user.id);
  const now = Date.now();
  if (now - Number(userWriteCache.get(cacheKey) || 0) < 600000) return;
  userWriteCache.set(cacheKey, now);
  if (userWriteCache.size > 1000) userWriteCache.delete(userWriteCache.keys().next().value);
  await env.DB.prepare(
    `INSERT INTO known_users(user_id,username,first_name,updated_at) VALUES(?,?,?,datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET username=excluded.username,first_name=excluded.first_name,updated_at=excluded.updated_at`
  ).bind(user.id, user.username || "", user.first_name || user.last_name || "").run();
}

async function isAdmin(env, user) {
  return Boolean(user?.id && adminId(env) && String(user.id) === adminId(env));
}

async function isBotUserBlocked(env, user) {
  if (!user?.id) return false;
  const row = await env.DB.prepare("SELECT user_id FROM blocked_bot_users WHERE user_id=?").bind(String(user.id)).first();
  return Boolean(row);
}

async function rememberChat(env, chat) {
  // Channel DM chats carry type "supergroup" + is_direct_messages;
  // storedChatType persists them as "channel_dm" so group broadcast
  // lists never try to post to them (topic-required failure).
  if (!chat?.id || (!chat.is_direct_messages && !["group", "supergroup", "channel"].includes(chat.type))) return;
  const cacheKey = String(chat.id);
  const now = Date.now();
  if (now - Number(chatWriteCache.get(cacheKey) || 0) < 300000) return;
  chatWriteCache.set(cacheKey, now);
  if (chatWriteCache.size > 300) chatWriteCache.delete(chatWriteCache.keys().next().value);
  await env.DB.prepare(
    `INSERT INTO connected_chats(chat_id,chat_type,title,username,last_seen) VALUES(?,?,?,?,?)
     ON CONFLICT(chat_id) DO UPDATE SET chat_type=excluded.chat_type,title=excluded.title,username=excluded.username,last_seen=excluded.last_seen`
  ).bind(chat.id, storedChatType(chat), chat.title || "", chat.username || "", Math.floor(Date.now() / 1000)).run();
}

async function getBotIdentity(env) {
  if (botIdentityCache && Date.now() - botIdentityCache.cachedAt < 900000) return botIdentityCache.value;
  const value = (await telegram(env, "getMe", {})).result || {};
  botIdentityCache = { value, cachedAt: Date.now() };
  return value;
}

async function claimWebhookUpdate(env, updateId) {
  if (updateId === undefined || updateId === null) return true;
  const result = await env.DB.prepare(
    "INSERT OR IGNORE INTO webhook_updates(update_id,received_at) VALUES(?,?)"
  ).bind(Number(updateId), Math.floor(Date.now() / 1000)).run();
  return Number(result?.meta?.changes || 0) === 1;
}

async function pruneWebhookUpdates(env) {
  await env.DB.prepare("DELETE FROM webhook_updates WHERE received_at < ?")
    .bind(Math.floor(Date.now() / 1000) - 172800).run();
}

async function connectedGroups(env) {
  const rows = await env.DB.prepare("SELECT chat_id,chat_type,title,username FROM connected_chats WHERE chat_type IN ('group','supergroup') ORDER BY title").all();
  let botId = null;
  try { botId = (await telegram(env, "getMe", {})).result?.id; } catch {}
  const groups = [];
  for (const row of rows.results || []) {
    try {
      const chat = (await telegram(env, "getChat", { chat_id: row.chat_id })).result || {};
      // Live check: a stale row can still label the Channel DM chat a
      // supergroup; getChat's is_direct_messages flag excludes it.
      if (!isBroadcastGroupChat(chat)) continue;
      let status = "unknown";
      if (botId) status = (await telegram(env, "getChatMember", { chat_id: row.chat_id, user_id: botId })).result?.status || "unknown";
      if (!["member", "administrator", "creator"].includes(status)) continue;
      const link = chat.invite_link || (chat.username ? `https://t.me/${chat.username}` : "");
      groups.push({ chatId: row.chat_id, title: chat.title || row.title || "အမည်မရှိ group", status, link });
    } catch (error) {
      console.log("Connected chat check skipped", row.chat_id, error?.message || "unknown error");
    }
  }
  return groups;
}

const MORNING_GREETING_TEXTS = [
  "🌅 <b>မင်္ဂလာနံနက်ခင်းပါရှင်</b>\nဒီနေ့လည်း စိတ်ချမ်းသာ၊ ကိုယ်ကျန်းမာပြီး ကောင်းမွန်တဲ့နေ့လေး ဖြစ်ပါစေ 📚✨",
  "☀️ <b>Good Morning ပါရှင်</b>\nစာကောင်းတစ်အုပ်နဲ့ စိတ်ကောင်းတစ်စင်းကို ယနေ့နေ့သစ်မှာ ရရှိပါစေ 💛",
  "🌤️ <b>မနက်ခင်းမင်္ဂလာပါ</b>\nအိပ်မက်ကောင်းတွေကို လက်တွေ့အောင်မြင်မှုအဖြစ် ပြောင်းလဲနိုင်တဲ့နေ့ ဖြစ်ပါစေ 🌱",
  "🌼 <b>သာယာတဲ့မနက်ခင်းပါ</b>\nဒီနေ့ရဲ့ အစတိုင်းမှာ အပြုံးနဲ့ ကံကောင်းခြင်းတွေ ပါလာပါစေ 📖",
  "🌞 <b>မင်္ဂလာမနက်ခင်းပါ</b>\nစိတ်ထဲမှာ အလင်းရောင်၊ လက်ထဲမှာ စာအုပ်ကောင်းတစ်အုပ် ရှိပါစေ ✨",
  "☕ <b>Good Morning အားလုံး</b>\nကော်ဖီပူပူတစ်ခွက်လို နွေးထွေးတဲ့နေ့လေး ဖြစ်ပါစေရှင် ☕📚",
  "🌈 <b>မနက်ခင်းလေး လှပပါစေ</b>\nအခက်အခဲတိုင်းကို အေးအေးဆေးဆေး ကျော်ဖြတ်နိုင်ပါစေ 💜",
  "🌻 <b>မင်္ဂလာပါရှင်</b>\nဒီနေ့မှာ ကောင်းသောသတင်း၊ ကောင်းသောလူ၊ ကောင်းသောအခွင့်အရေးတွေ တွေ့ပါစေ 🌻",
  "📚 <b>စာဖတ်သူတို့ရဲ့ မနက်ခင်းမင်္ဂလာပါ</b>\nစာတစ်မျက်နှာက အတွေးတစ်ခုကို ပြောင်းလဲပေးနိုင်ပါတယ်။ ဒီနေ့လည်း စာဖတ်ကြရအောင် ✨",
  "🌅 <b>နံနက်ခင်းအလင်းရောင်နဲ့အတူ</b>\nစိတ်သစ်၊ အားသစ်နဲ့ နေ့သစ်ကို စတင်နိုင်ပါစေရှင် 💫",
  "💐 <b>Good Morning ပါ</b>\nမနေ့ကထက် ပိုကောင်းတဲ့ ကိုယ့်ကိုယ်ကို ဒီနေ့မှာ တွေ့ရှိနိုင်ပါစေ 🌷",
  "🌤️ <b>မင်္ဂလာနံနက်ခင်းပါ</b>\nစိတ်ပူပန်မှုတွေ လျော့ပြီး ပျော်ရွှင်မှုတွေ တိုးပွားပါစေရှင် 😊",
  "☀️ <b>နေ့သစ်မင်္ဂလာပါ</b>\nရည်မှန်းချက်လေးတစ်ခုကို ဒီနေ့မှာ စတင်အကောင်အထည်ဖော်နိုင်ပါစေ 🚀",
  "🌿 <b>အေးချမ်းတဲ့မနက်ခင်းပါ</b>\nစိတ်အေးချမ်းခြင်းနဲ့ အောင်မြင်ခြင်းတွေ ဒီနေ့တစ်နေ့လုံး အတူရှိပါစေ 🍃",
  "📖 <b>စာအုပ်နံ့သင်းတဲ့ မနက်ခင်းပါ</b>\nဖတ်သမျှစာတွေက အသိပညာနဲ့ အားအင်ကောင်းတွေ ဖြစ်လာပါစေရှင် 💙",
  "🌞 <b>Good Morning သူငယ်ချင်းတို့</b>\nအပြုံးတစ်ပွင့်နဲ့ စတင်တဲ့နေ့ဟာ လှပတဲ့နေ့ပါ။ အားလုံးပြုံးနိုင်ပါစေ 😊",
  "🌸 <b>မနက်ခင်းမင်္ဂလာပါ</b>\nဒီနေ့မှာ ကိုယ်ချစ်တဲ့သူတွေနဲ့ နွေးထွေးတဲ့အချိန်တွေ ရပါစေ 🌸",
  "✨ <b>နေ့သစ်ရောက်ပါပြီ</b>\nမဖြစ်နိုင်ဘူးလို့ ထင်ခဲ့တာတွေထဲက တစ်ခုကို ဒီနေ့မှာ ဖြစ်အောင်လုပ်နိုင်ပါစေ 💪",
  "🌅 <b>မင်္ဂလာနံနက်ခင်းပါရှင်</b>\nအလုပ်အကိုင်အဆင်ပြေ၊ စိတ်ချမ်းသာပြီး ကံကောင်းခြင်းများ ရရှိပါစေ 🙏",
  "☕ <b>နံနက်ခင်းလေး သာယာပါစေ</b>\nနားလည်မှုကောင်း၊ စကားကောင်း၊ အတွေးကောင်းတွေနဲ့ ပြည့်စုံပါစေ 📚",
  "🌈 <b>Good Morning ပါ</b>\nဒီနေ့ရဲ့ အခွင့်အရေးတွေကို သတ္တိရှိရှိ ဆုပ်ကိုင်နိုင်ပါစေရှင် 🌈",
  "🌺 <b>မင်္ဂလာမနက်ခင်းပါ</b>\nအေးချမ်းခြင်းက အိမ်မှာ၊ အောင်မြင်ခြင်းက အလုပ်မှာ၊ ပျော်ရွှင်ခြင်းက နှလုံးသားမှာ ရှိပါစေ 💗",
  "📚 <b>စာဖတ်သူများအားလုံး မင်္ဂလာပါ</b>\nဒီနေ့ဖတ်မယ့် စာအုပ်က ဘဝအတွက် အတွေးသစ်တစ်ခု ပေးပါစေ 📖",
  "🌤️ <b>မနက်ခင်းလှလှလေး ဖြစ်ပါစေ</b>\nစတင်ဖို့ အကောင်းဆုံးအချိန်က အခုပါပဲ။ နေ့သစ်ကို ယုံကြည်ချက်နဲ့ စလိုက်ပါ ✨",
  "🌻 <b>Good Morning အားလုံး</b>\nနေ့တိုင်းမှာ ကျေးဇူးတင်စရာလေးတွေ ရှာတွေ့နိုင်ပါစေရှင် 💛",
  "☀️ <b>မင်္ဂလာနံနက်ခင်းပါ</b>\nကျန်းမာခြင်း၊ ချမ်းသာခြင်း၊ စိတ်ချမ်းသာခြင်းတို့နဲ့ ပြည့်စုံပါစေ 🙏",
  "🌿 <b>သာယာတဲ့နေ့သစ်ပါရှင်</b>\nစိတ်ညစ်စရာတွေ လွင့်ပါးပြီး ကောင်းမွန်တဲ့အရာတွေ နီးကပ်လာပါစေ 🍀",
  "💫 <b>မနက်ခင်းမင်္ဂလာပါ</b>\nအိပ်မက်တွေကို မမေ့ဘဲ ဒီနေ့မှာ ခြေလှမ်းတစ်လှမ်း ရှေ့ဆက်နိုင်ပါစေ 🚶",
  "🌸 <b>Good Morning ပါရှင်</b>\nဒီနေ့က မနေ့ကထက် ပိုလှပပြီး မနက်ဖြန်အတွက် ပိုကောင်းတဲ့အမှတ်တရ ဖြစ်ပါစေ 🌸",
  "📖 <b>စာအုပ်ကောင်းနဲ့ နေ့သစ်စကြရအောင်</b>\nအားလုံးအတွက် အောင်မြင်ခြင်းနဲ့ ပျော်ရွှင်ခြင်းများ ရရှိပါစေ ✨",
];

function myanmarClock() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Yangon", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return { date: `${values.year}-${values.month}-${values.day}`, hour: Number(values.hour), minute: Number(values.minute) };
}

async function sendMorningGreetings(env) {
  if (!morningGreetingEnabled(env)) return;
  const clock = myanmarClock();
  // 07:00-07:30 window: a late cron still sends; the morning_greetings
  // reservation row guarantees exactly once per group per day.
  if (!morningGreetingWindowOpen(clock)) return;
  const groups = await connectedGroups(env);
  const dayNumber = Math.floor(Date.parse(`${clock.date}T00:00:00Z`) / 86400000);
  const greeting = MORNING_GREETING_TEXTS[((dayNumber % MORNING_GREETING_TEXTS.length) + MORNING_GREETING_TEXTS.length) % MORNING_GREETING_TEXTS.length];
  for (const group of groups) {
    const reservation = await env.DB.prepare(
      "INSERT OR IGNORE INTO morning_greetings(chat_id,greeting_date,greeting_text,sent_at) VALUES(?,?,?,?)"
    ).bind(group.chatId, clock.date, greeting, Math.floor(Date.now() / 1000)).run();
    if (reservation.meta?.changes !== 1) continue;
    try {
      const sent = await sendMessage(env, group.chatId, greeting);
      await env.DB.prepare("UPDATE morning_greetings SET message_id=? WHERE chat_id=? AND greeting_date=?")
        .bind(sent.result?.message_id || null, group.chatId, clock.date).run();
    } catch (error) {
      await env.DB.prepare("DELETE FROM morning_greetings WHERE chat_id=? AND greeting_date=?").bind(group.chatId, clock.date).run();
      console.log("Morning greeting failed", group.chatId, error?.message || "unknown error");
    }
    // Small spacing so a many-group greeting burst does not trip Telegram
    // rate limits in the first place; 429 retry is the safety net.
    await sleep(100);
  }
}

// Weekly popular-books announcement (owner choice 2026-12-30): every
// Monday at 17:00 Myanmar each connected group gets last week's top 5
// books. Runs on every cron; weeklyPopularWindowOpen gates to Monday
// 17:00+ Myanmar (the 10:30 UTC cron), a late Monday-evening run still
// sends, other days never do, and the weekly_popular_announcements
// reservation guarantees
// exactly once per group per week. This is a group post, not a command
// result: it is never queued for auto-delete (queueDelete is only
// called explicitly for command/result messages).
async function sendWeeklyPopularAnnouncements(env) {
  if (!weeklyPopularEnabled(env)) return;
  const clock = myanmarClock();
  if (!weeklyPopularWindowOpen(clock)) return;
  const weekKey = previousWeekKey(clock.date);
  const rows = await env.DB.prepare(
    `SELECT p.search_key,p.query_text,p.total_searches,p.last_searched_at,
            COUNT(DISTINCT u.user_id) AS unique_users,GROUP_CONCAT(u.user_id) AS user_ids
     FROM popular_search_periods p
     LEFT JOIN popular_search_period_users u
       ON u.scope=p.scope AND u.period_type=p.period_type
      AND u.period_key=p.period_key AND u.search_key=p.search_key
     WHERE p.scope='channel_dm' AND p.period_type='week' AND p.period_key=?
     GROUP BY p.scope,p.period_type,p.period_key,p.search_key,p.query_text,p.total_searches,p.last_searched_at
     ORDER BY p.total_searches DESC,unique_users DESC,p.last_searched_at DESC LIMIT 50`
  ).bind(weekKey).all();
  const candidates = [];
  for (const row of rows.results || []) {
    const found = await searchBooks(env, row.query_text);
    candidates.push({ ...row, book: found.find((book) => book.title && book.link) || null });
  }
  const books = selectWeeklyPopularBooks(mergePopularRows(candidates, normalize, 10));
  if (!books.length) {
    console.log("Weekly popular announcement skipped: fewer than 3 qualifying books", weekKey);
    return;
  }
  const groups = await connectedGroups(env);
  for (const group of groups) {
    const reservation = await env.DB.prepare(
      "INSERT OR IGNORE INTO weekly_popular_announcements(chat_id,week_key,sent_at) VALUES(?,?,?)"
    ).bind(group.chatId, weekKey, Math.floor(Date.now() / 1000)).run();
    if (reservation.meta?.changes !== 1) continue;
    try {
      let sent = null;
      if (richSearchEnabled(env, "group")) {
        try {
          sent = await sendRichMessage(env, group.chatId,
            { blocks: weeklyPopularBlocks(books), is_rtl: false }, {});
        } catch (error) {
          console.log("Rich weekly popular failed; using HTML fallback", group.chatId, error?.message || "unknown error");
        }
      }
      if (!sent) {
        sent = await sendMessage(env, group.chatId, weeklyPopularHtml(books, escapeHtml));
      }
      await env.DB.prepare(
        "UPDATE weekly_popular_announcements SET message_id=? WHERE chat_id=? AND week_key=?"
      ).bind(sent.result?.message_id || null, group.chatId, weekKey).run();
    } catch (error) {
      // Release the reservation so a later cron this Monday evening
      // retries; other groups still get their announcement.
      await env.DB.prepare(
        "DELETE FROM weekly_popular_announcements WHERE chat_id=? AND week_key=?"
      ).bind(group.chatId, weekKey).run();
      console.log("Weekly popular announcement failed", group.chatId, error?.message || "unknown error");
      await alertOwnerError(env, "cron:weeklyPopular", error);
    }
    await sleep(100);
  }
}

async function resolveUserId(env, value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  if (/^-?\d+$/.test(raw)) return raw;
  const username = raw.replace(/^@/, "").toLowerCase();
  const row = await env.DB.prepare("SELECT user_id FROM known_users WHERE lower(username)=?").bind(username).first();
  return row?.user_id ? String(row.user_id) : null;
}

function normalizeChatTarget(value) {
  const raw = String(value || "").trim();
  if (/^-?\d+$/.test(raw)) return raw;
  const withoutQuery = raw.split(/[?#]/, 1)[0].replace(/\/$/, "");
  const match = withoutQuery.match(/^(?:https?:\/\/)?(?:www\.)?t\.me\/([A-Za-z0-9_]+)$/i);
  if (match) return `@${match[1]}`;
  return withoutQuery.startsWith("@") ? withoutQuery : `@${withoutQuery}`;
}

async function queueDelete(env, chatId, messageId, seconds) {
  if (!autoDeleteEnabled(env) || !chatId || !messageId || seconds <= 0) return;
  await env.DB.prepare("INSERT OR IGNORE INTO cleanup_tasks(chat_id,message_id,delete_at) VALUES(?,?,?)")
    .bind(chatId, messageId, Math.floor(Date.now() / 1000) + seconds).run();
}

async function cleanupDue(env) {
  if (!autoDeleteEnabled(env)) return;
  const rows = await env.DB.prepare("SELECT id,chat_id,message_id FROM cleanup_tasks WHERE delete_at<=? LIMIT 100")
    .bind(Math.floor(Date.now() / 1000)).all();
  for (const row of rows.results || []) {
    try { await telegram(env, "deleteMessage", { chat_id: row.chat_id, message_id: row.message_id }); } catch (error) {
      console.log("Delete skipped", error?.message || "unknown error");
    }
    await env.DB.prepare("DELETE FROM cleanup_tasks WHERE id=?").bind(row.id).run();
  }
}

function parseCsvLine(line) {
  const cells = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"' && line[i + 1] === '"' && quoted) {
      cell += '"';
      i += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += char;
    }
  }
  cells.push(cell.trim());
  return cells;
}

function splitMetadataParts(value) {
  return String(value || "")
    .replace(/\r?\n/gu, " ")
    .split(/\s*[-–—|]\s*/u)
    .map((part) => part.trim())
    .filter(Boolean);
}

function cleanMetadataLink(value, fallbackLink = "") {
  return String(value || "").match(/https?:\/\/\S+/iu)?.[0]?.replace(/[\])}>,။၊]+$/u, "") || fallbackLink;
}

function normalizeBookCategory(value) {
  return String(value || "")
    .replace(/^(?:စာအုပ်အမျိုးအစား|စာပေအမျိုးအစား|အမျိုးအစား|category|genre)\s*[:：-]\s*/iu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

function extractRecords(text, fallbackLink = "") {
  const clean = String(text || "").trim();
  if (!clean) return [];
  const lines = clean.split(/\r?\n/).filter(Boolean);
  if (lines.length > 1) {
    const header = parseCsvLine(lines[0]).map((x) => x.toLowerCase());
    const authorIndex = header.findIndex((x) => ["author", "စာရေးသူ"].includes(x));
    const titleIndex = header.findIndex((x) => ["title", "book", "စာအုပ်နာမည်", "စာအုပ်အမည်"].includes(x));
    const categoryIndex = header.findIndex((x) => ["category", "genre", "စာအုပ်အမျိုးအစား", "စာပေအမျိုးအစား", "အမျိုးအစား"].includes(x));
    const linkIndex = header.findIndex((x) => ["link", "url", "စာအုပ်လင့်", "လင့်"].includes(x));
    if (authorIndex >= 0 && titleIndex >= 0 && linkIndex >= 0) {
      return lines.slice(1).map(parseCsvLine).map((row) => ({
        author: row[authorIndex] || "",
        title: row[titleIndex] || "",
        category: normalizeBookCategory(row[categoryIndex] || ""),
        link: cleanMetadataLink(row[linkIndex], fallbackLink),
      })).filter((x) => x.author || x.title || x.link);
    }
  }
  const url = cleanMetadataLink(clean, fallbackLink);
  const labelledAuthor = clean.match(/(?:စာရေးသူ|author)\s*[:：-]\s*(.+?)(?=\s+(?:စာအုပ်နာမည်|စာအုပ်အမည်|title|book|စာအုပ်အမျိုးအစား|စာပေအမျိုးအစား|အမျိုးအစား|category|genre)\s*[:：-]|$)/iu)?.[1]?.trim();
  const labelledTitle = clean.match(/(?:စာအုပ်နာမည်|စာအုပ်အမည်|title|book)\s*[:：-]\s*(.+?)(?=\s+(?:စာရေးသူ|author|စာအုပ်အမျိုးအစား|စာပေအမျိုးအစား|အမျိုးအစား|category|genre)\s*[:：-]|$)/iu)?.[1]?.trim();
  const labelledCategory = clean.match(/(?:စာအုပ်အမျိုးအစား|စာပေအမျိုးအစား|အမျိုးအစား|category|genre)\s*[:：-]\s*(.+?)(?=\s+(?:စာအုပ်လင့်|လင့်|link|url)\s*[:：-]|$)/iu)?.[1]?.trim();
  let author = labelledAuthor || "";
  let title = labelledTitle || "";
  let category = normalizeBookCategory(labelledCategory || "");
  if (!author || !title || !category) {
    const withoutUrl = clean.replace(/https?:\/\/\S+/giu, " ").trim();
    const parts = splitMetadataParts(withoutUrl);
    // Channel text format: author - title - category - link.
    if (parts.length >= 3) {
      author ||= parts[0];
      title ||= parts[1];
      category ||= normalizeBookCategory(parts[2]);
    } else if (parts.length >= 2) {
      author ||= parts[0];
      title ||= parts[1];
    }
  }
  return [{ author, title, category, link: url }];
}
function extractHashtagReview(text, fallbackLink = "") {
  const tags = String(text || "").match(/#([^\s#]+)/g)?.map((tag) => tag.slice(1)) || [];
  const reviewTags = new Set(["bookreview", "review", "စာအုပ်အညွှန်း"]);
  if (!tags.some((tag) => reviewTags.has(tag.toLowerCase()))) return null;
  const meaningful = tags.filter((tag) => !reviewTags.has(tag.toLowerCase()));
  if (!meaningful.length) return null;
  return {
    author: meaningful.length >= 2 ? meaningful[0] : "",
    title: meaningful.length >= 2 ? meaningful[1] : meaningful[0],
    link: String(text || "").match(/https?:\/\/\S+/)?.[0]?.replace(/[\])}>,။၊]+$/, "") || fallbackLink,
  };
}

function isReviewRecord(row) {
  if (row && row.is_review !== undefined && row.is_review !== null && row.raw_text === undefined) {
    return Number(row.is_review) === 1;
  }
  const raw = String(row?.raw_text || "");
  const author = String(row?.author || "");
  const title = String(row?.title || "");
  const link = String(row?.link || "");
  const metadata = [author, title, link].filter(Boolean).join(" - ");
  const hasReviewTag = /#(?:bookreview|review|စာအုပ်အညွှန်း)\b/i.test(raw);
  const hasReviewBody = raw.length > metadata.length + 80;
  const missingBookMetadata = !author.trim() || !title.trim();
  const knownNonBookRecord = /စာအုပ်\s*မရှိပါ|wow\s*reader|android\s*epub\s*app|reviews\.pages\.dev/iu.test(`${author} ${title} ${link}`);
  return String(row?.chat_id || "") === "-2000000001" || hasReviewTag || hasReviewBody || missingBookMetadata || knownNonBookRecord;
}

// Single entry point for every Bot API call. Retries per telegramRetry.js:
// 429 (request not executed) retries any method after retry_after;
// transient 5xx/network retries idempotent methods only, so a send whose
// outcome is ambiguous is never duplicated. Error shape for callers is
// unchanged after retries are exhausted. Logs carry method/retry counts
// only, never the token or body.
async function telegram(env, method, body) {
  let totalWaitedMs = 0;
  for (let attempt = 1; ; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let response;
    let payload;
    try {
      response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      payload = await response.json().catch(() => ({}));
    } catch (error) {
      const decision = decideTelegramRetry({ method, attempt, networkError: true, totalWaitedMs });
      if (!decision.retry) throw error;
      console.log("Telegram retry", method, "attempt", attempt, "network", "waitMs", decision.delayMs);
      totalWaitedMs += decision.delayMs;
      await sleep(decision.delayMs);
      continue;
    } finally {
      clearTimeout(timeout);
    }
    if (response.ok && payload.ok !== false) return payload;
    // Benign 400s (no-op edit on re-tap, stale/deleted message, expired
    // callback query) are success, not errors: return ok-shaped, log
    // only, never throw into the owner-alert path, never send a
    // duplicate replacement. See classifyBenignTelegramError.
    const benign = classifyBenignTelegramError({
      method,
      status: response.status,
      errorCode: payload.error_code,
      description: payload.description,
    });
    if (benign) {
      console.log("Telegram benign", method, benign);
      return { ok: true, result: true, benign };
    }
    const decision = decideTelegramRetry({
      method,
      attempt,
      status: response.status,
      errorCode: payload.error_code,
      retryAfterSeconds: payload.parameters?.retry_after,
      totalWaitedMs,
    });
    if (!decision.retry) {
      throw new Error(`Telegram ${method} HTTP ${response.status}: ${payload.description || "unknown error"}`);
    }
    console.log("Telegram retry", method, "attempt", attempt, "status", response.status, "waitMs", decision.delayMs);
    totalWaitedMs += decision.delayMs;
    await sleep(decision.delayMs);
  }
}

async function ensureWebhook(env) {
  if (env.ENABLE_WEBHOOK !== "true" || !env.TELEGRAM_BOT_TOKEN || !env.WORKER_URL) return;
  // Fail closed: without the secret, registering would strip Telegram's
  // secret_token and reopen spoofing. Skip; cron alerts the owner.
  // Recovery: set TELEGRAM_SECRET_TOKEN secret, then POST
  // /setup-webhook-secret with the secret header (see README).
  if (!env.TELEGRAM_SECRET_TOKEN) { console.error("TELEGRAM_SECRET_TOKEN missing; webhook not re-registered"); return; }
  await telegram(env, "setWebhook", {
    url: env.WORKER_URL,
    secret_token: env.TELEGRAM_SECRET_TOKEN || undefined,
    allowed_updates: ["message", "edited_message", "channel_post", "edited_channel_post", "callback_query", "inline_query", "chat_member", "my_chat_member", "business_connection", "business_message", "edited_business_message", "deleted_business_messages"],
  });
}

function draftTextFromRichMessage(richMessage) {
  const texts = [];
  const walk = (value) => {
    if (!value) return;
    if (typeof value === "string") { texts.push(value); return; }
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (typeof value === "object") {
      if (typeof value.text === "string") texts.push(value.text);
      if (value.blocks) walk(value.blocks);
      if (value.items) walk(value.items);
    }
  };
  walk(richMessage?.blocks || richMessage);
  return texts.join("\n").replace(/\n{3,}/gu, "\n\n").trim().slice(0, 4096);
}

async function sendPrivateDraftPreview(env, chatId, text, draftId = Math.max(1, Math.floor(Date.now() % 2000000000))) {
  const source = String(text || "").slice(0, 4096);
  if (!source) return;
  const steps = Math.min(6, Math.max(2, Math.ceil(source.length / 70)));
  for (let index = 1; index <= steps; index += 1) {
    const end = Math.max(1, Math.ceil(source.length * index / steps));
    await telegram(env, "sendMessageDraft", { chat_id: chatId, draft_id: draftId, text: source.slice(0, end), parse_mode: "HTML" });
    if (index < steps) await new Promise((resolve) => setTimeout(resolve, 90));
  }
}

function progressivePlainText(text) {
  return escapeHtml(String(text || "").replace(/<[^>]*>/gu, "").replace(/\n{3,}/gu, "\n\n").trim()).slice(0, 4096);
}

async function sendProgressivePreview(env, chatId, text, telegramExtra = {}) {
  const source = progressivePlainText(text);
  if (!source) return null;
  const first = await telegram(env, "sendMessage", { chat_id: chatId, text: source.slice(0, Math.min(70, source.length)), parse_mode: "HTML", disable_web_page_preview: true, ...telegramExtra });
  const messageId = first.result?.message_id;
  if (!messageId) return first;
  const steps = Math.min(6, Math.max(2, Math.ceil(source.length / 70)));
  for (let index = 2; index <= steps; index += 1) {
    const end = Math.max(1, Math.ceil(source.length * index / steps));
    await new Promise((resolve) => setTimeout(resolve, 90));
    await telegram(env, "editMessageText", { chat_id: chatId, message_id: messageId, text: source.slice(0, end), parse_mode: "HTML", disable_web_page_preview: true, ...telegramExtra });
  }
  return first;
}

async function sendMessage(env, chatId, text, extra = {}) {
  const { __deleteAfterSeconds, __streamDraft, __progressiveReply, ...telegramExtra } = extra;
  if (__streamDraft) {
    try { await sendPrivateDraftPreview(env, chatId, text); } catch (error) { console.log("Private draft preview skipped", error?.message || "unknown error"); }
  }
  if (__progressiveReply) {
    try {
      const preview = await sendProgressivePreview(env, chatId, text, telegramExtra);
      if (preview?.result?.message_id) await telegram(env, "deleteMessage", { chat_id: chatId, message_id: preview.result.message_id });
    } catch (error) { console.log("Progressive preview skipped", error?.message || "unknown error"); }
  }
  const result = await telegram(env, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...telegramExtra,
  });
  if (__deleteAfterSeconds && result.result?.message_id) {
    await queueDelete(env, chatId, result.result.message_id, __deleteAfterSeconds);
  }
  return result;
}

function richSearchEnabled(env, chatType) {
  if (!runtimeSetting(env, "rich", settingDefault(env, "ENABLE_RICH_MESSAGES"))) return false;
  if (chatType === "private") return env.RICH_MESSAGES_PRIVATE === "true";
  if (["group", "supergroup"].includes(chatType)) return env.RICH_MESSAGES_GROUP === "true";
  if (chatType === "channel_dm") return env.RICH_MESSAGES_CHANNEL_DM === "true";
  return false;
}

async function sendRichMessage(env, chatId, richMessage, extra = {}) {
  const { __deleteAfterSeconds, __streamDraft, __progressiveReply, ...telegramExtra } = extra;
  if (__streamDraft) {
    try { await sendPrivateDraftPreview(env, chatId, draftTextFromRichMessage(richMessage)); } catch (error) { console.log("Private rich draft preview skipped", error?.message || "unknown error"); }
  }
  const result = await telegram(env, "sendRichMessage", {
    chat_id: chatId,
    rich_message: richMessage,
    disable_notification: false,
    ...telegramExtra,
  });
  if (__deleteAfterSeconds && result.result?.message_id) {
    await queueDelete(env, chatId, result.result.message_id, __deleteAfterSeconds);
  }
  return result;
}

async function editRichMessage(env, chatId, messageId, richMessage, extra = {}) {
  const { __deleteAfterSeconds, ...telegramExtra } = extra;
  return telegram(env, "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    rich_message: richMessage,
    ...telegramExtra,
  });
}

function secretaryEnabled(env) {
  return runtimeSetting(env, "secretary", settingDefault(env, "SECRETARY_MODE_ENABLED"));
}

function secretaryOwnerId(env) {
  return String(adminId(env) || "").trim();
}

async function saveBusinessConnection(env, connection) {
  if (!connection?.id) return;
  const rights = connection.rights || {};
  await env.DB.prepare(
    `INSERT INTO business_connections(connection_id,user_id,user_chat_id,can_reply,can_read_messages,is_enabled,updated_at)
     VALUES(?,?,?,?,?,?,?)
     ON CONFLICT(connection_id) DO UPDATE SET
       user_id=excluded.user_id,user_chat_id=excluded.user_chat_id,
       can_reply=excluded.can_reply,can_read_messages=excluded.can_read_messages,
       is_enabled=excluded.is_enabled,updated_at=excluded.updated_at`
  ).bind(
    String(connection.id),
    Number(connection.user?.id || 0),
    Number(connection.user_chat_id || 0),
    rights.can_reply ? 1 : 0,
    rights.can_read_messages ? 1 : 0,
    connection.is_enabled === false ? 0 : 1,
    Math.floor(Date.now() / 1000),
  ).run();
}

async function secretaryDraft(env, message) {
  if (!secretaryEnabled(env) || !message?.business_connection_id || !message?.chat?.id || !message?.text) return;
  const ownerId = secretaryOwnerId(env);
  if (!ownerId) return;
  const connection = await env.DB.prepare(
    "SELECT can_reply,is_enabled FROM business_connections WHERE connection_id=?"
  ).bind(String(message.business_connection_id)).first();
  if (connection && (!Number(connection.is_enabled) || !Number(connection.can_reply))) return;
  if (!connection) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO business_connections(connection_id,user_id,user_chat_id,can_reply,can_read_messages,is_enabled,updated_at)
       VALUES(?,?,?,?,?,?,?)`
    ).bind(String(message.business_connection_id), 0, 0, 1, 1, 1, Math.floor(Date.now() / 1000)).run();
  }
  const endpoint = env.AI_API_URL || "https://api.openai.com/v1/chat/completions";
  if (!env.AI_API_KEY) return sendMessage(env, ownerId, "Secretary Mode အတွက် AI API key မရှိသေးပါ။");
  const recent = await env.DB.prepare(
    "SELECT original_text,draft_text FROM secretary_drafts WHERE connection_id=? AND chat_id=? AND status IN ('approved','pending') ORDER BY created_at DESC LIMIT 6"
  ).bind(String(message.business_connection_id), Number(message.chat.id)).all();
  const context = (recent.results || []).reverse().map((row) => `Customer: ${row.original_text}\nAssistant: ${row.draft_text}`).join("\n\n");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  let draft;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${env.AI_API_KEY}` },
      body: JSON.stringify({
        model: env.AI_MODEL || "gemini-3.8-flash",
        temperature: 0.35,
        max_tokens: 500,
        messages: [
          { role: "system", content: "You are a careful male Burmese-speaking secretary. Draft a concise, polite reply to the customer in a natural male Burmese style. Use masculine polite forms such as ခင်ဗျာ or ပါဗျာ when appropriate; never use feminine forms such as ရှင်. Do not claim to be the account owner. Do not invent prices, promises, availability, or personal facts. If the message needs the owner's decision, say that the owner will follow up. Return only the reply text, without headings or quotation marks." },
          { role: "user", content: `${context ? `Recent conversation:\n${context}\n\n` : ""}Customer message:\n${String(message.text).slice(0, 4000)}` },
        ],
      }),
    });
    if (!response.ok) throw new Error(`Secretary AI HTTP ${response.status}`);
    const payload = await response.json();
    draft = String(payload?.choices?.[0]?.message?.content || "").trim().slice(0, 3500);
    if (!draft) throw new Error("empty secretary draft");
  } catch (error) {
    console.error("Secretary draft failed", error?.message || "unknown error");
    return sendMessage(env, ownerId, "Secretary Mode က AI draft မရေးနိုင်သေးပါ။ ခဏကြာပြီး ပြန်စမ်းပါ။");
  } finally {
    clearTimeout(timeout);
  }
  const token = crypto.randomUUID().replaceAll("-", "").slice(0, 20);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO secretary_drafts(token,connection_id,owner_id,chat_id,source_message_id,original_text,draft_text,status,created_at,expires_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)`
  ).bind(token, String(message.business_connection_id), Number(ownerId), Number(message.chat.id), Number(message.message_id), String(message.text).slice(0, 4000), draft, "pending", now, now + 86400).run();
  return sendMessage(env, ownerId,
    `<b>Secretary Mode — စာကြမ်းအသစ်</b>\n\n<b>Customer:</b> ${escapeHtml(message.text).slice(0, 3000)}\n\n<b>AI Draft:</b> ${escapeHtml(draft)}`,
    { reply_markup: { inline_keyboard: [[{ text: "✅ Send to customer", callback_data: `secretary:approve:${token}` }, { text: "❌ Reject", callback_data: `secretary:reject:${token}` }]] } });
}

async function handleBusinessConnection(env, connection) {
  await saveBusinessConnection(env, connection);
  if (secretaryEnabled(env) && secretaryOwnerId(env) && connection?.is_enabled !== false) {
    await sendMessage(env, secretaryOwnerId(env), `✅ Secretary Mode connection ${escapeHtml(String(connection.id))} ကို မှတ်သားပြီးပါပြီ။`);
  }
}

async function sendBusinessMessage(env, message, text, extra = {}) {
  const { reply = true, ...telegramExtra } = extra;
  return telegram(env, "sendMessage", {
    chat_id: Number(message.chat.id),
    business_connection_id: String(message.business_connection_id),
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(reply && message.message_id ? { reply_parameters: { message_id: Number(message.message_id) } } : {}),
    ...telegramExtra,
  });
}

async function sendBusinessTyping(env, message) {
  try {
    await telegram(env, "sendChatAction", {
      chat_id: Number(message.chat.id),
      business_connection_id: String(message.business_connection_id),
      action: "typing",
    });
  } catch (error) {
    console.log("Business typing indicator skipped", error?.message || "unknown error");
  }
}

function sendTyping(env, message) {
  if (!message?.chat?.id) return Promise.resolve();
  return telegram(env, "sendChatAction", {
    chat_id: message.chat.id,
    action: "typing",
    ...directMessageExtra(message),
  }).catch((error) => console.log("Typing indicator skipped", error?.message || "unknown error"));
}

async function allowSecretaryReply(env, message) {
  const connectionId = String(message.business_connection_id || "");
  const chatId = Number(message.chat?.id || 0);
  const now = Math.floor(Date.now() / 1000);
  if (!connectionId || !chatId) return false;
  const minimumInterval = Math.max(5, Number(env.SECRETARY_MIN_REPLY_INTERVAL_SECONDS || 12));
  // Per-chat hourly cap follows the same configured limit as the global
  // one below (Settings selector > env > default 30; 0 = unlimited).
  const hourlyLimit = secretaryHourlyLimit(runtimeSettingsValues.get("secretary_hourly_limit"), env.SECRETARY_MAX_REPLIES_PER_HOUR);
  const row = await env.DB.prepare(
    "SELECT window_started_at,last_replied_at,reply_count FROM secretary_rate_limits WHERE connection_id=? AND chat_id=?"
  ).bind(connectionId, chatId).first();
  let windowStarted = Number(row?.window_started_at || now);
  let count = Number(row?.reply_count || 0);
  if (now - windowStarted >= 3600) {
    windowStarted = now;
    count = 0;
  }
  if (row && now - Number(row.last_replied_at || 0) < minimumInterval) return false;
  if (hourlyLimit > 0 && count >= hourlyLimit) return false;
  // Global cap across all customers, claimed atomically in D1. Counted on
  // reply-generation attempt (before the AI call), so a failed generation
  // still consumes a slot -- this bounds AI quota drain worst-case.
  if (hourlyLimit > 0) {
    const claim = await env.DB.prepare(
      `INSERT INTO secretary_global_rate(id,window_started_at,reply_count) VALUES(1,?,1)
       ON CONFLICT(id) DO UPDATE SET
         window_started_at=CASE WHEN excluded.window_started_at-window_started_at>=3600 THEN excluded.window_started_at ELSE window_started_at END,
         reply_count=CASE WHEN excluded.window_started_at-window_started_at>=3600 THEN 1 ELSE reply_count+1 END
       WHERE excluded.window_started_at-window_started_at>=3600 OR reply_count < ?`
    ).bind(now, hourlyLimit).run();
    if (Number(claim?.meta?.changes || 0) !== 1) {
      if (secretaryLimitLogWindow !== Math.floor(now / 3600)) {
        secretaryLimitLogWindow = Math.floor(now / 3600);
        console.log("Secretary hourly limit reached; auto-reply paused this hour", hourlyLimit);
      }
      return false;
    }
  }
  await env.DB.prepare(
    `INSERT INTO secretary_rate_limits(connection_id,chat_id,window_started_at,last_replied_at,reply_count)
     VALUES(?,?,?,?,?)
     ON CONFLICT(connection_id,chat_id) DO UPDATE SET
       window_started_at=excluded.window_started_at,last_replied_at=excluded.last_replied_at,reply_count=excluded.reply_count`
  ).bind(connectionId, chatId, windowStarted, now, count + 1).run();
  return true;
}

async function findSecretaryFaq(env, text) {
  const normalizedText = normalize(text);
  if (!normalizedText) return null;
  const [faqResult, taughtResult] = await Promise.all([
    env.DB.prepare("SELECT trigger,answer FROM secretary_faq ORDER BY LENGTH(trigger) DESC LIMIT 200").all(),
    env.DB.prepare("SELECT trigger,answer FROM owner_taught_answers ORDER BY LENGTH(trigger) DESC LIMIT 200").all(),
  ]);
  const rows = [...(faqResult.results || []), ...(taughtResult.results || [])];
  const exact = rows.find((row) => {
    const trigger = normalize(row.trigger);
    return trigger.length >= 2 && (normalizedText.includes(trigger) || trigger.includes(normalizedText));
  });
  if (exact?.answer) return String(exact.answer);

  // Owner-approved teaching entries may use slightly different wording,
  // spelling, or word order. Use a conservative character n-gram score so
  // unrelated questions do not accidentally receive a saved private answer.
  const ngrams = (value) => {
    const text = String(value || "");
    if (text.length < 2) return new Set(text ? [text] : []);
    const set = new Set();
    for (let index = 0; index < text.length - 1; index += 1) set.add(text.slice(index, index + 2));
    return set;
  };
  const querySet = ngrams(normalizedText);
  if (querySet.size < 2) return null;
  const ranked = rows.map((row) => {
    const trigger = normalize(row.trigger);
    if (trigger.length < 4) return { row, score: 0 };
    const triggerSet = ngrams(trigger);
    let overlap = 0;
    for (const gram of triggerSet) if (querySet.has(gram)) overlap += 1;
    const dice = (2 * overlap) / (querySet.size + triggerSet.size);
    const containment = normalizedText.includes(trigger) || trigger.includes(normalizedText) ? 1 : 0;
    return { row, score: Math.max(dice, containment) };
  }).sort((a, b) => b.score - a.score);
  const best = ranked[0];
  const second = ranked[1];
  if (best?.row?.answer && best.score >= 0.72 && (!second || best.score - second.score >= 0.04)) {
    return String(best.row.answer);
  }
  return null;
}

function faqMessageOptions(answer) {
  const urls = [...String(answer || "").matchAll(/https?:\/\/[^\s<>]+/giu)].map((match) => match[0].replace(/[),.!?]+$/gu, ""));
  const uniqueUrls = [...new Set(urls)];
  if (!uniqueUrls.length) return {};
  return {
    reply_markup: {
      inline_keyboard: uniqueUrls.map((url, index) => [{
        text: url.includes("play.google.com") ? "📲 WoW Reader Download" : `🔗 Link ${index + 1}`,
        url,
      }]),
    },
  };
}

function faqDisplayText(answer) {
  return String(answer || "")
    .replace(/https?:\/\/[^\s<>]+/giu, "")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}

async function sendFaqResponse(env, message, answer, cleanup = {}) {
  const chatId = message.chat.id;
  const chatType = searchChatType(message);
  const mention = ["group", "supergroup"].includes(message.chat?.type) ? userMention(message.from) : "";
  const text = faqDisplayText(answer) || "အဖြေကို ကြည့်ရန် အောက်က link ကို နှိပ်ပါရှင်။";
  const urls = [...String(answer || "").matchAll(/https?:\/\/[^\s<>]+/giu)].map((match) => match[0].replace(/[),.!?]+$/gu, ""));
  const uniqueUrls = [...new Set(urls)];
  if (richSearchEnabled(env, chatType)) {
    try {
      const blocks = [{ type: "heading", size: 2, text: mention ? richMentionText(mention, "✅ အဖြေ") : "✅ အဖြေ" }];
      blocks.push({ type: "paragraph", text });
      for (const [index, url] of uniqueUrls.entries()) {
        const isChannelDm = /t\.me\/.+\?direct/iu.test(url);
        const label = isChannelDm ? "📨 Channel Direct Message ဖွင့်ရန်" : (url.includes("play.google.com") ? "📲 WoW Reader Download" : `🔗 Link ${index + 1} ဖွင့်ရန်`);
        blocks.push({ type: "buttons", align: "left", buttons: [{ text: label, url }] });
      }
      return await sendRichMessage(env, chatId, { blocks, is_rtl: false }, cleanup);
    } catch (error) {
      console.error("Rich FAQ response failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  const prefix = mention ? `${mention} ` : "";
  return sendMessage(env, chatId, `${prefix}${escapeHtml(text)}`, { ...cleanup, ...faqMessageOptions(answer) });
}

const SECRETARY_FALLBACKS = {
  greeting: [
    "မင်္ဂလာပါခင်ဗျာ။ စာပို့လာတာကို လက်ခံရရှိပါတယ်။ ဘာကူညီပေးရမလဲခင်ဗျာ။",
    "မင်္ဂလာပါခင်ဗျာ။ အဆင်ပြေပါသလား။ မေးချင်တာလေး ပြောပေးပါခင်ဗျာ။",
    "ဟယ်လိုခင်ဗျာ။ စာပို့ထားတာတွေ့ပါတယ်။ လိုအပ်တာကို ပြောလို့ရပါတယ်ခင်ဗျာ။",
  ],
  thanks: [
    "ရပါတယ်ခင်ဗျာ။ လိုအပ်တာရှိရင် အချိန်မရွေး ပြောလို့ရပါတယ်။",
    "ကျေးဇူးတင်စရာမလိုပါဘူးခင်ဗျာ။ ကူညီပေးရတာ ဝမ်းသာပါတယ်။",
  ],
  general: [
    "စာပို့လာတာ ကျေးဇူးပါခင်ဗျာ။ အကြောင်းအရာလေးကို စစ်ပြီး ပြန်ဖြေပေးပါမယ်။",
    "နားလည်ပါတယ်ခင်ဗျာ။ ဒီကိစ္စကို သေချာစဉ်းစားပြီး ပြန်ပြောပေးပါမယ်။",
    "မေးထားတာလေးကို လက်ခံထားပါတယ်ခင်ဗျာ။ လိုအပ်တာရှိရင် ထပ်ပြောပေးပါ။",
    "ဟုတ်ကဲ့ခင်ဗျာ။ အကြောင်းအရာလေးကို ကြည့်ပြီး အဆင်ပြေအောင် ကူညီပေးပါမယ်။",
    "စာရောက်ပါတယ်ခင်ဗျာ။ ခဏလေး စစ်ပေးပြီး ပြန်အကြောင်းကြားပါမယ်။",
    "နားလည်ပါပြီခင်ဗျာ။ ပိုတိကျအောင် အသေးစိတ်လေး ပြောပေးရင် ကူညီပေးရလွယ်ပါမယ်။",
    "အခုချက်ချင်း မသေချာသေးလို့ မှားမပြောချင်ပါဘူးခင်ဗျာ။ စစ်ဆေးပြီး ပြန်ဖြေပေးပါမယ်။",
  ],
};
const secretaryFallbackState = new Map();
function secretaryFallback(message) {
  const text = String(message.text || "");
  const key = /မင်္ဂလာ|hello|ဟယ်လို|hi\b/iu.test(text) ? "greeting" : (/ကျေးဇူး|thanks|thank you/iu.test(text) ? "thanks" : "general");
  const pool = SECRETARY_FALLBACKS[key];
  const stateKey = `${message.business_connection_id}:${message.chat.id}:${key}`;
  const previous = secretaryFallbackState.get(stateKey);
  const candidates = pool.map((_, index) => index).filter((index) => index !== previous);
  const index = candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
  secretaryFallbackState.set(stateKey, index);
  if (secretaryFallbackState.size > 1000) secretaryFallbackState.delete(secretaryFallbackState.keys().next().value);
  return pool[index];
}


async function sendBusinessBookResults(env, message, query, rows) {
  const visible = rows.slice(0, BOOK_RESULTS_PER_PAGE);
  const authorOnly = rows.length > 0 && rows.every((row) => normalize(row.author) === normalize(query));
  const lines = [`<b>📚 ${escapeHtml(query)}</b>`, searchTotalText(rows.length, visible.length)];
  const items = visible.map((row) => {
    let url = "";
    try {
      const parsed = new URL(String(row.link || ""));
      if (["http:", "https:"].includes(parsed.protocol)) url = parsed.toString();
    } catch { url = ""; }
    return { label: `📖 ${bookListLabel(row, { authorOnly })}`, url };
  });
  const buttons = htmlItemRows(items);
  return sendBusinessMessage(env, message, lines.join("\n"), {
    ...(buttons.length ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });
}

async function loadSecretaryContext(env, message) {
  const connectionId = String(message?.business_connection_id || "");
  const chatId = String(message?.chat?.id || "");
  if (!connectionId || !chatId) return [];
  try {
    const row = await env.DB.prepare(
      "SELECT messages_json,updated_at FROM secretary_conversation_context WHERE connection_id=? AND chat_id=?"
    ).bind(connectionId, chatId).first();
    if (!row || Math.floor(Date.now() / 1000) - Number(row.updated_at || 0) > 86400) return [];
    const messages = JSON.parse(String(row.messages_json || "[]"));
    if (!Array.isArray(messages)) return [];
    return messages.filter((item) => ["user", "assistant"].includes(item?.role) && typeof item?.content === "string")
      .slice(-12).map((item) => ({ role: item.role, content: item.content.slice(0, 2500) }));
  } catch (error) {
    console.log("Secretary context load skipped", error?.message || "unknown error");
    return [];
  }
}

async function saveSecretaryContext(env, message, messages) {
  const connectionId = String(message?.business_connection_id || "");
  const chatId = String(message?.chat?.id || "");
  if (!connectionId || !chatId) return;
  const compact = messages.filter((item) => ["user", "assistant"].includes(item?.role) && typeof item?.content === "string")
    .slice(-12).map((item) => ({ role: item.role, content: item.content.slice(0, 2500) }));
  await env.DB.prepare(
    `INSERT INTO secretary_conversation_context(connection_id,chat_id,messages_json,updated_at)
     VALUES(?,?,?,?)
     ON CONFLICT(connection_id,chat_id) DO UPDATE SET messages_json=excluded.messages_json,updated_at=excluded.updated_at`
  ).bind(connectionId, chatId, JSON.stringify(compact), Math.floor(Date.now() / 1000)).run();
}

function secretaryConversationMessages(systemPrompt, text, history = [], catalogContext = "") {
  return [
    { role: "system", content: systemPrompt },
    ...history,
    { role: "user", content: `${catalogContext ? `Known book catalog:\n${catalogContext}\n\n` : ""}Customer message:\n${String(text).slice(0, 4000)}` },
  ];
}

async function openAiSecretaryReply(env, text, catalogContext = "", history = []) {
  if (!env.OPENAI_API_KEY) return "";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: env.OPENAI_MODEL || "gpt-4o-mini",
        temperature: 0.35,
        max_tokens: 500,
        messages: secretaryConversationMessages(
          "You are a warm, concise male Burmese-speaking secretary. Reply naturally and politely in a male Burmese style using ခင်ဗျာ or ပါဗျာ when appropriate. Never use feminine forms such as ရှင်. Maintain continuity with the conversation history. Do not invent facts, prices, promises, or personal information. Return only the reply text.",
          text,
          history,
          catalogContext,
        ),
      }),
    });
    if (!response.ok) return "";
    const payload = await response.json();
    return String(payload?.choices?.[0]?.message?.content || "").trim().slice(0, 3500);
  } catch {
    return "";
  } finally {
    clearTimeout(timeout);
  }
}

function groqApiKeys(env) {
  const keys = [env.GROQ_API_KEY, ...Array.from({ length: 10 }, (_, index) => env[`GROQ_API_KEY_${index + 1}`])];
  if (env.GROQ_API_KEYS) {
    try {
      const parsed = JSON.parse(env.GROQ_API_KEYS);
      if (Array.isArray(parsed)) keys.push(...parsed);
    } catch {
      keys.push(...String(env.GROQ_API_KEYS).split(/[\n,]/u));
    }
  }
  return [...new Set(keys.map((key) => String(key || "").trim()).filter(Boolean))];
}
async function groqSecretaryReply(env, text, catalogContext = "", history = []) {
  const keys = groqApiKeys(env);
  if (!keys.length) return "";
  for (const key of keys) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: env.GROQ_MODEL || "qwen/qwen3.8-27b",
          temperature: 0.35,
          max_tokens: 500,
          messages: secretaryConversationMessages(
            "You are a warm, concise male Burmese-speaking secretary. Reply naturally and politely in a male Burmese style using ခင်ဗျာ or ပါဗျာ when appropriate. Never use feminine forms such as ရှင်. Maintain continuity with the conversation history. Do not invent facts, prices, promises, or personal information. Return only the reply text.",
            text,
            history,
            catalogContext,
          ),
        }),
      });
      if (response.ok) {
        const payload = await response.json();
        const answer = String(payload?.choices?.[0]?.message?.content || "").trim().slice(0, 3500);
        if (answer) return answer;
      }
    } catch {
      // Try the next permitted key, then continue to the other providers.
    } finally {
      clearTimeout(timeout);
    }
  }
  return "";
}

async function groupMentionGeminiReply(env, text) {
  if (!env.AI_API_KEY) return "";
  const endpoint = env.AI_API_URL || "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${env.AI_API_KEY}` },
      body: JSON.stringify({
        model: env.AI_MODEL || "gemini-3.8-flash",
        temperature: 0.35,
        max_tokens: 900,
        messages: [
          { role: "system", content: "You are a helpful Burmese-speaking group assistant. Give a complete but compact answer, not a fragment. For a broad question such as 'ebook အကြောင်း', explain what an ebook is, EPUB and PDF differences, device/app compatibility, key advantages or limitations, and a practical recommendation in 3-5 short points or paragraphs. Finish every sentence and do not stop halfway. Do not claim to know private information. Do not invent book availability or links; the catalog search handles books separately. This mode accepts text only and must not process or request images, videos, documents, audio, stickers, or other media. Return only the answer text without meta-commentary or Markdown markers." },
          { role: "user", content: String(text || "").slice(0, 4000) },
        ],
      }),
    });
    if (!response.ok) {
      console.log("Group Gemini AI skipped", response.status);
      return "";
    }
    const payload = await response.json();
    return String(payload?.choices?.[0]?.message?.content || "").trim().slice(0, 3500);
  } catch (error) {
    console.log("Group Gemini AI failed", error?.message || "unknown error");
    return "";
  } finally {
    clearTimeout(timeout);
  }
}

async function fallbackAiReply(env, text) {
  const system = "You are a helpful Burmese-speaking assistant. Give a complete but compact answer. Finish every sentence. Do not claim to know private information. Do not invent book availability or links; the catalog search handles books separately. Return only the answer text without meta-commentary or Markdown markers.";
  const providers = [
    ...groqApiKeys(env).map((key) => ({ url: "https://api.groq.com/openai/v1/chat/completions", key, model: env.GROQ_MODEL || "qwen/qwen3.8-27b", label: "Groq" })),
    ...(env.OPENAI_API_KEY ? [{ url: "https://api.openai.com/v1/chat/completions", key: env.OPENAI_API_KEY, model: env.OPENAI_MODEL || "gpt-4o-mini", label: "OpenAI" }] : []),
  ];
  for (const provider of providers) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(provider.url, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${provider.key}` },
        body: JSON.stringify({
          model: provider.model,
          temperature: 0.35,
          max_tokens: 900,
          messages: [
            { role: "system", content: system },
            { role: "user", content: String(text || "").slice(0, 4000) },
          ],
        }),
      });
      if (!response.ok) { console.log("AI fallback skipped", provider.label, response.status); continue; }
      const payload = await response.json();
      const answer = String(payload?.choices?.[0]?.message?.content || "").trim().slice(0, 3500);
      if (answer) return answer;
    } catch (error) {
      console.log("AI fallback failed", provider.label, error?.message || "unknown error");
    } finally {
      clearTimeout(timeout);
    }
  }
  return "";
}

// Gemini first, then Groq, then OpenAI. Quota is counted once by the caller
// per user request regardless of how many providers are tried.
async function aiReplyWithFallback(env, text) {
  const gemini = await groupMentionGeminiReply(env, text);
  if (gemini) return gemini;
  return fallbackAiReply(env, text);
}

function plainAiText(answer) {
  return String(answer || "")
    .replace(/\*\*(.+?)\*\*/gu, "$1")
    .replace(/^#{1,6}\s*/gmu, "")
    .replace(/^\s*[*-]\s+/gmu, "• ")
    .replace(/\n{3,}/gu, "\n\n")
    .trim()
    .slice(0, 3800);
}

function buildRichAiMessage(answer) {
  const lines = String(answer || "").replace(/\r/gu, "").split("\n");
  const blocks = [];
  const urls = new Set();
  let paragraph = [];
  let listItems = [];
  let listType = "1";
  const flushParagraph = () => {
    const text = paragraph.join("\n").trim();
    if (text) blocks.push({ type: "paragraph", text });
    paragraph = [];
  };
  const flushList = () => {
    if (!listItems.length) return;
    blocks.push({
      type: "list",
      items: listItems.map((text, index) => ({
        blocks: [{ type: "paragraph", text }],
        ...(listType === "1" ? { value: index + 1, type: "1" } : {}),
      })),
    });
    listItems = [];
  };
  for (const rawLine of lines) {
    const line = rawLine.trim();
    for (const match of line.matchAll(/https?:\/\/[^\s<>]+/giu)) urls.add(match[0].replace(/[),.!?]+$/gu, ""));
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    const heading = line.match(/^#{1,3}\s+(.+)$/u);
    const bullet = line.match(/^(?:[-*•])\s+(.+)$/u);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/u);
    const quote = line.match(/^>\s?(.*)$/u);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ type: "heading", size: heading[0].startsWith("# ") ? 2 : 3, text: heading[1].trim() });
    } else if (bullet || numbered) {
      flushParagraph();
      if (numbered && listType !== "1") flushList();
      if (bullet && listType !== "bullet") { flushList(); listType = "bullet"; }
      if (numbered) listType = "1";
      listItems.push((bullet || numbered)[1].trim());
    } else if (quote) {
      flushParagraph();
      flushList();
      blocks.push({ type: "blockquote", blocks: [{ type: "paragraph", text: quote[1].trim() }] });
    } else {
      flushList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();
  if (!blocks.length) blocks.push({ type: "paragraph", text: String(answer || "") });
  if (urls.size) {
    blocks.push({ type: "buttons", align: "left", buttons: [...urls].slice(0, 4).map((url, index) => ({ text: url.includes("play.google.com") ? "📲 App ဖွင့်ရန်" : `🔗 Link ${index + 1}`, url })) });
  }
  return { blocks, is_rtl: false };
}

async function streamGroupMentionGeminiReply(env, message, text, cleanup = {}) {
  const isGroup = ["group", "supergroup"].includes(message?.chat?.type);
  const enabled = isGroup
    ? runtimeSetting(env, "group_ai", settingDefault(env, "GROUP_AI_ENABLED")) && env.GROUP_AI_MENTION_ONLY === "true"
    : message?.chat?.is_direct_messages
      ? runtimeSetting(env, "channel_ai", settingDefault(env, "CHANNEL_DM_AI_ENABLED"))
      : message?.chat?.type === "private" && runtimeSetting(env, "dm_ai", settingDefault(env, "DM_AI_ENABLED"));
  if (!enabled || !env.AI_API_KEY) return null;
  const endpoint = env.AI_API_URL || "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  let sent = null;
  let answer = "";
  let lastEditAt = 0;
  let lastShown = "";
  const editProgress = async (force = false) => {
    if (!answer || (!force && answer.length - lastShown.length < 32 && Date.now() - lastEditAt < 700)) return;
    if (!sent?.result?.message_id) {
      sent = await sendMessage(env, message.chat.id, escapeHtml(answer), cleanup);
    } else {
      await editMessage(env, message.chat.id, sent.result.message_id, escapeHtml(answer));
    }
    lastShown = answer;
    lastEditAt = Date.now();
  };
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${env.AI_API_KEY}` },
      body: JSON.stringify({
        model: env.AI_MODEL || "gemini-3.6-flash",
        temperature: 0.35,
        max_tokens: 900,
        stream: true,
        messages: [
          { role: "system", content: "You are a helpful Burmese-speaking group assistant. Answer the user's text question naturally, clearly, and with enough useful detail. For educational questions such as ebook formats, explain the main formats, device/app compatibility, strengths, limitations, and a practical recommendation. Use short paragraphs or bullets when helpful, but do not be overly brief. Do not claim to know private information. Do not invent book availability or links; the catalog search handles books separately. This mode accepts text only and must not process or request images, videos, documents, audio, stickers, or other media. Return only the answer text without meta-commentary." },
          { role: "user", content: String(text || "").slice(0, 4000) },
        ],
      }),
    });
    if (!response.ok || !response.body) return null;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let sawDelta = false;
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const lines = buffer.split(/\r?\n/gu);
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        try {
          const delta = String(JSON.parse(data)?.choices?.[0]?.delta?.content || "");
          if (delta) {
            sawDelta = true;
            answer += delta;
            await editProgress();
          }
        } catch {}
      }
      if (done) break;
    }
    await editProgress(true);
    if (sent?.result?.message_id && answer.trim()) {
      try {
        await editRichMessage(env, message.chat.id, sent.result.message_id, buildRichAiMessage(answer));
      } catch (error) {
        console.log("Rich AI final render skipped", error?.message || "unknown error");
      }
    }
    return sawDelta && answer.trim() ? answer.trim().slice(0, 3500) : null;
  } catch (error) {
    console.log("Group Gemini streaming failed", error?.message || "unknown error");
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function streamPrivateAiReply(env, message, text, cleanup = {}) {
  if (message?.chat?.type !== "private" || !runtimeSetting(env, "dm_ai", settingDefault(env, "DM_AI_ENABLED")) || !env.AI_API_KEY) return null;
  const endpoint = env.AI_API_URL || "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  const draftId = Math.max(1, Math.floor(Date.now() % 2000000000));
  let answer = "";
  let buffer = "";
  let lastDraft = "";
  let lastDraftAt = 0;
  const publishDraft = async (force = false) => {
    const rendered = escapeHtml(plainAiText(answer)).slice(0, 4096);
    if (!rendered || (!force && rendered === lastDraft) || (!force && rendered.length - lastDraft.length < 16 && Date.now() - lastDraftAt < 500)) return;
    await telegram(env, "sendMessageDraft", { chat_id: message.chat.id, draft_id: draftId, text: rendered, parse_mode: "HTML" });
    lastDraft = rendered;
    lastDraftAt = Date.now();
  };
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${env.AI_API_KEY}` },
      body: JSON.stringify({
        model: env.AI_MODEL || "gemini-3.6-flash",
        temperature: 0.35,
        max_tokens: 900,
        stream: true,
        messages: [
          { role: "system", content: "You are a helpful Burmese-speaking assistant. Answer the user's text question naturally, clearly, and with enough useful detail. Use short paragraphs or bullets when helpful. Do not invent private facts, book availability, or links. This mode accepts text only. Return only the answer text without meta-commentary or Markdown markers." },
          { role: "user", content: String(text || "").slice(0, 4000) },
        ],
      }),
    });
    if (!response.ok || !response.body) return null;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const lines = buffer.split(/\r?\n/gu);
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        try {
          const delta = String(JSON.parse(data)?.choices?.[0]?.delta?.content || "");
          if (delta) {
            answer += delta;
            await publishDraft(false);
          }
        } catch {}
      }
      if (done) break;
    }
    await publishDraft(true);
    if (!answer.trim()) return null;
    return sendMessage(env, message.chat.id, escapeHtml(plainAiText(answer)), { ...cleanup, __streamDraft: false });
  } catch (error) {
    console.log("Private AI streaming failed", error?.message || "unknown error");
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function probeAiProvider(endpoint, key, model) {
  if (!key) return "မထည့်ရသေးပါ";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, temperature: 0, max_tokens: 20, messages: [{ role: "user", content: "Reply with OK" }] }),
    });
    if (response.ok) return "OK";
    const payload = await response.json().catch(() => ({}));
    const detail = String(payload?.error?.message || payload?.error?.status || "HTTP error").replace(/\s+/gu, " ").slice(0, 120);
    return `${response.status}: ${detail}`;
  } catch (error) {
    return error?.name === "AbortError" ? "timeout" : `${error?.name || "error"}`;
  } finally {
    clearTimeout(timeout);
  }
}

async function workerUsageToday(env) {
  const accountTag = String(env.CF_ACCOUNT_ID || "").trim();
  const token = String(env.CF_ANALYTICS_API_TOKEN || "").trim();
  if (!accountTag || !token) throw new Error("Cloudflare metrics credentials are not configured");
  const end = new Date();
  const start = new Date(end);
  start.setUTCHours(0, 0, 0, 0);
  const query = `query GetWorkersUsage($accountTag: string, $datetimeStart: string, $datetimeEnd: string, $scriptName: string) {
    viewer { accounts(filter: {accountTag: $accountTag}) {
      workersInvocationsAdaptive(limit: 10000, filter: {scriptName: $scriptName, datetime_geq: $datetimeStart, datetime_leq: $datetimeEnd}) {
        sum { requests errors subrequests }
      }
    } }
  }`;
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables: { accountTag, datetimeStart: start.toISOString(), datetimeEnd: end.toISOString(), scriptName: "gemini-telegram-webhook" } }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.errors?.length) throw new Error(payload.errors?.[0]?.message || `Cloudflare metrics HTTP ${response.status}`);
  const rows = payload?.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive || [];
  const totals = rows.reduce((sum, item) => {
    sum.requests += Number(item?.sum?.requests || 0);
    sum.errors += Number(item?.sum?.errors || 0);
    sum.subrequests += Number(item?.sum?.subrequests || 0);
    return sum;
  }, { requests: 0, errors: 0, subrequests: 0 });
  return { ...totals, limit: Number(env.WORKER_DAILY_REQUEST_LIMIT || 100000), updatedAt: end.toISOString() };
}

async function checkWorkerUsageAlert(env) {
  const ownerId = adminId(env);
  if (!ownerId) return;
  try {
    const usage = await workerUsageToday(env);
    const day = usage.updatedAt.slice(0, 10);
    const ratio = usage.limit ? usage.requests / usage.limit : 0;
    const level = ratio >= 1 ? 100 : ratio >= 0.9 ? 90 : ratio >= 0.8 ? 80 : 0;
    const previous = await env.DB.prepare("SELECT alert_day,alert_level FROM worker_usage_alerts WHERE id=1").first();
    const previousLevel = previous?.alert_day === day ? Number(previous.alert_level || 0) : 0;
    if (level <= 0 || level <= previousLevel) {
      await env.DB.prepare("INSERT INTO worker_usage_alerts(id,alert_day,alert_level,updated_at) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET alert_day=excluded.alert_day,updated_at=excluded.updated_at")
        .bind(day, previous?.alert_day === day ? previousLevel : 0, Math.floor(Date.now() / 1000)).run();
      return;
    }
    const label = level === 100 ? "ပြည့်သွားပါပြီ" : `${level}% ရောက်ပါပြီ`;
    await sendMessage(env, ownerId, `<b>⚠️ Cloudflare Worker Limit Alert</b>\n\nယနေ့ Worker request အသုံးပြုမှု <b>${label}</b>။\n📨 အသုံးပြုပြီး: <b>${usage.requests.toLocaleString()}</b> / <b>${usage.limit.toLocaleString()}</b>\n✅ ကျန်ရှိ: <b>${Math.max(0, usage.limit - usage.requests).toLocaleString()}</b> requests\n📅 UTC နေ့စွဲ: <code>${day}</code>${level === 100 ? "\n\nWorker limit ပြည့်သွားရင် Cloudflare က request ကို Error 1027 ပြန်နိုင်ပါတယ်။" : "\n\nLimit မပြည့်ခင် အသုံးပြုမှုကို လျှော့ချဖို့ စစ်ဆေးပေးပါ။"}`);
    await env.DB.prepare("INSERT INTO worker_usage_alerts(id,alert_day,alert_level,updated_at) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET alert_day=excluded.alert_day,alert_level=excluded.alert_level,updated_at=excluded.updated_at")
      .bind(day, level, Math.floor(Date.now() / 1000)).run();
  } catch (error) {
    await reportHandlerError(env, "cron:usageCheck", error);
  }
}

// Owner error alert: throttled in D1 (same signature max 1/hour, max
// 10/day) so isolate restarts cannot spam. Never throws and never alerts
// about its own failure. Message carries no secrets or user text.
async function alertOwnerError(env, source, error) {
  // Benign Telegram 400s (message is not modified etc.) never alert,
  // even if a caller bypassed the telegram() helper's own handling.
  if (isBenignTelegramErrorMessage(error)) {
    console.log("Owner alert skipped (benign)", source, error?.message || "unknown error");
    return;
  }
  try {
    const ownerId = adminId(env);
    if (!ownerId) return;
    const now = Math.floor(Date.now() / 1000);
    const signature = errorAlertSignature(source, error);
    const day = new Date(Date.now() + 6.5 * 3600 * 1000).toISOString().slice(0, 10);
    const [sigRow, dayRow] = await Promise.all([
      env.DB.prepare("SELECT last_alert_at FROM owner_error_alerts WHERE signature=?").bind(signature).first(),
      env.DB.prepare("SELECT alert_count FROM owner_error_alert_daily WHERE alert_day=?").bind(day).first(),
    ]);
    if (!shouldSendErrorAlert({
      lastAlertAt: Number(sigRow?.last_alert_at || 0),
      alertsToday: Number(dayRow?.alert_count || 0),
      nowSeconds: now,
    })) return;
    // Claim the throttle slots before sending so concurrent failures of
    // the same kind collapse into one alert.
    await env.DB.batch([
      env.DB.prepare("INSERT INTO owner_error_alerts(signature,last_alert_at) VALUES(?,?) ON CONFLICT(signature) DO UPDATE SET last_alert_at=excluded.last_alert_at")
        .bind(signature, now),
      env.DB.prepare("INSERT INTO owner_error_alert_daily(alert_day,alert_count) VALUES(?,1) ON CONFLICT(alert_day) DO UPDATE SET alert_count=alert_count+1")
        .bind(day),
    ]);
    const myanmarTime = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Yangon", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false,
    }).format(new Date());
    await sendMessage(env, ownerId,
      `<b>⚠️ Bot Error Alert</b>\n\n📍 နေရာ: <code>${escapeHtml(String(source || "unknown"))}</code>\n🕐 မြန်မာအချိန်: ${escapeHtml(myanmarTime)}\n❌ ${escapeHtml(sanitizeErrorMessage(error))}\n\n<i>ဒီအမှားမျိုးကို တစ်နာရီအတွင်း ထပ်အသိမပေးပါ။</i>`);
  } catch (alertError) {
    console.error("Owner error alert failed", alertError?.message || "unknown error");
  }
}

function reportHandlerError(env, source, error) {
  console.error(source, error?.message || "unknown error");
  return alertOwnerError(env, source, error);
}

// 90-day prune of log-like tables only (PRUNE_TABLES). Batched via rowid
// sub-select; a missing legacy table is skipped, never fatal.
// webhook_updates keeps its existing 2-day dedupe prune separately.
async function pruneOldLogs(env) {
  const cutoff = pruneCutoffSeconds(Math.floor(Date.now() / 1000));
  const summary = {};
  for (const { table, column } of PRUNE_TABLES) {
    let deleted = 0;
    try {
      for (let batch = 0; batch < 4; batch += 1) {
        const result = await env.DB.prepare(
          `DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE ${column} < ? LIMIT ${PRUNE_BATCH_LIMIT})`
        ).bind(cutoff).run();
        const changes = Number(result?.meta?.changes || 0);
        deleted += changes;
        if (changes < PRUNE_BATCH_LIMIT) break;
      }
    } catch (error) {
      console.log("Prune skipped", table, error?.message || "unknown error");
    }
    if (deleted) summary[table] = deleted;
  }
  // Missing-book prompt tokens expire after 30 days (buttons only;
  // pending requests themselves are never pruned).
  try {
    const promptCutoff = Math.floor(Date.now() / 1000) - MISSING_PROMPT_TTL_SECONDS;
    const result = await env.DB.prepare(
      `DELETE FROM missing_book_request_prompts WHERE rowid IN (SELECT rowid FROM missing_book_request_prompts WHERE created_at < ? LIMIT ${PRUNE_BATCH_LIMIT})`
    ).bind(promptCutoff).run();
    const changes = Number(result?.meta?.changes || 0);
    if (changes) summary.missing_book_request_prompts = changes;
  } catch (error) {
    console.log("Prune skipped", "missing_book_request_prompts", error?.message || "unknown error");
  }
  if (Object.keys(summary).length) console.log("Pruned old logs", JSON.stringify(summary));
  return summary;
}

async function secretaryAutoReply(env, message) {
  await refreshRuntimeSettings(env).catch(() => {});
  if (!secretaryEnabled(env) || !message?.business_connection_id || !message?.chat?.id) return;
  if (!message?.text && !message?.caption && !channelDirectMessageHasMedia(message)) return;
  if (message.from?.is_bot || message.sender_business_bot) return;
  console.log("Secretary business message received", message.chat.id, "chars", String(message.text || message.caption || "").length);
  const connection = await env.DB.prepare(
    "SELECT user_id,can_reply,is_enabled FROM business_connections WHERE connection_id=?"
  ).bind(String(message.business_connection_id)).first();
  if (connection && (!Number(connection.is_enabled) || !Number(connection.can_reply))) return;
  // Telegram may deliver the owner's own outgoing business message as business_message.
  // Never draft or send an AI reply to the owner themselves.
  const senderId = String(message.from?.id || "");
  if ((connection?.user_id && String(connection.user_id) === senderId) || (secretaryOwnerId(env) && secretaryOwnerId(env) === senderId)) return;
  if (!(await allowSecretaryReply(env, message))) return;
  const text = String(message.text || message.caption || "").trim();
  if (!text) {
    return sendBusinessMessage(env, message, "ပို့ထားတဲ့ ဖိုင်/ပုံလေး ရပါတယ်ခင်ဗျာ။ စာအုပ်နာမည် ဒါမှမဟုတ် လိုအပ်တာလေးကို စာသားနဲ့ ရေးပို့ပေးရင် ကူညီပေးရလွယ်ပါမယ်ခင်ဗျာ။");
  }
  const faqAnswer = await findSecretaryFaq(env, text).catch(() => null);
  if (faqAnswer) return sendBusinessMessage(env, message, escapeHtml(faqDisplayText(faqAnswer) || faqAnswer));
  const exactRows = await searchExactBook(env, text).catch(() => []);
  if (exactRows.length) return sendBusinessBookResults(env, message, text, exactRows);
  const history = await loadSecretaryContext(env, message);
  const userTurn = { role: "user", content: text.slice(0, 2500) };
  const saveAndSendSecretaryAnswer = async (answer) => {
    const cleanAnswer = String(answer || "").trim().slice(0, 3500);
    if (!cleanAnswer) return sendBusinessMessage(env, message, secretaryFallback(message));
    try {
      await saveSecretaryContext(env, message, [...history, userTurn, { role: "assistant", content: cleanAnswer }]);
    } catch (error) {
      console.log("Secretary context save skipped", error?.message || "unknown error");
    }
    return sendBusinessMessage(env, message, escapeHtml(cleanAnswer));
  };
  await sendBusinessTyping(env, message);
  const endpoint = env.AI_API_URL || "https://api.openai.com/v1/chat/completions";
  const catalogContext = "";
  const groqAnswer = await groqSecretaryReply(env, text, catalogContext, history);
  if (groqAnswer) return saveAndSendSecretaryAnswer(groqAnswer);
  if (!env.AI_API_KEY) {
    const openAiAnswer = await openAiSecretaryReply(env, text, catalogContext, history);
    return openAiAnswer ? saveAndSendSecretaryAnswer(openAiAnswer) : saveAndSendSecretaryAnswer(secretaryFallback(message));
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${env.AI_API_KEY}` },
      body: JSON.stringify({
        model: env.AI_MODEL || "gemini-3.8-flash",
        temperature: 0.35,
        max_tokens: 500,
        messages: secretaryConversationMessages(
          "You are a warm, concise male Burmese-speaking secretary replying automatically on behalf of the account owner. Read the conversation history and maintain the current topic unless the customer clearly changes it. Infer the intent and answer helpfully and naturally in a male Burmese style using ခင်ဗျာ or ပါဗျာ when appropriate; never use feminine forms such as ရှင်. Do not perform catalog/book searches in this Secretary Mode. Do not claim to be the owner. Do not invent personal facts, prices, availability, or promises. If the owner must decide, say that the owner will follow up. Return only the reply text.",
          text,
          history,
          catalogContext,
        ),
      }),
    });
    if (!response.ok) throw new Error(`Secretary AI HTTP ${response.status}`);
    const payload = await response.json();
    const answer = String(payload?.choices?.[0]?.message?.content || "").trim().slice(0, 3500);
    if (!answer) throw new Error("empty secretary auto reply");
    return saveAndSendSecretaryAnswer(answer);
  } catch (error) {
    console.error("Secretary auto reply failed", error?.message || "unknown error");
    const openAiAnswer = await openAiSecretaryReply(env, text, catalogContext, history);
    return openAiAnswer ? saveAndSendSecretaryAnswer(openAiAnswer) : saveAndSendSecretaryAnswer(secretaryFallback(message));
  } finally {
    clearTimeout(timeout);
  }
}

async function handleSecretaryCallback(env, query, token, choice) {
  const ownerId = secretaryOwnerId(env);
  if (!ownerId || String(query.from?.id || "") !== ownerId) {
    return sendMessage(env, query.message.chat.id, "ဒီ approval button ကို ပိုင်ရှင်ပဲ အသုံးပြုနိုင်ပါတယ်။");
  }
  const draft = await env.DB.prepare(
    "SELECT token,connection_id,owner_id,chat_id,source_message_id,draft_text,status FROM secretary_drafts WHERE token=? AND expires_at>?"
  ).bind(token, Math.floor(Date.now() / 1000)).first();
  if (!draft || draft.status !== "pending") return editMessage(env, query.message.chat.id, query.message.message_id, "ဒီ Secretary draft သက်တမ်းကုန်သွားပါပြီ သို့မဟုတ် အသုံးပြုပြီးပါပြီ။");
  if (choice === "reject") {
    await env.DB.prepare("UPDATE secretary_drafts SET status='rejected' WHERE token=?").bind(token).run();
    return editMessage(env, query.message.chat.id, query.message.message_id, "❌ Secretary draft ကို မပို့တော့ပါ။");
  }
  try {
    await telegram(env, "sendMessage", {
      chat_id: Number(draft.chat_id),
      business_connection_id: String(draft.connection_id),
      text: escapeHtml(String(draft.draft_text || "")),
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_parameters: { message_id: Number(draft.source_message_id) },
    });
    await env.DB.prepare("UPDATE secretary_drafts SET status='approved' WHERE token=?").bind(token).run();
    return editMessage(env, query.message.chat.id, query.message.message_id, "✅ Customer ဆီ reply ပို့ပြီးပါပြီ။");
  } catch (error) {
    console.error("Secretary send failed", error?.message || "unknown error");
    return editMessage(env, query.message.chat.id, query.message.message_id, "⚠️ Customer ဆီ reply မပို့နိုင်သေးပါ။ Draft ကို မပျက်သေးပါ။");
  }
}

async function editMessage(env, chatId, messageId, text, extra = {}) {
  const { __deleteAfterSeconds, ...telegramExtra } = extra;
  return telegram(env, "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...telegramExtra,
  });
}

async function telegramHealth(env) {
  if (!env.TELEGRAM_BOT_TOKEN) return "missing token";
  try {
    const result = await telegram(env, "getMe", {});
    return result.ok ? "ok" : "telegram error";
  } catch (error) {
    console.error("Telegram health failed", error?.message || "unknown error");
    return "error";
  }
}

async function webhookHealth(env) {
  try {
    const result = await telegram(env, "getWebhookInfo", {});
    const info = result.result || {};
    return `pending ${info.pending_update_count || 0}${info.last_error_message ? `; error ${info.last_error_message}` : ""}`;
  } catch {
    return "unavailable";
  }
}

async function saveRecords(env, chatId, messageId, records, rawText, options = {}) {
  const statements = [];
  records.forEach((record, recordNo) => {
    const author = record.author || "";
    const title = record.title || "";
    const category = normalizeBookCategory(record.category || "");
    const link = record.link || messageLink(chatId, messageId);
    const createdAt = new Date().toISOString();
    const isReview = isReviewRecord({ chat_id: chatId, author, title, link, raw_text: rawText || "" }) ? 1 : 0;
    statements.push(env.DB.prepare(
      `INSERT INTO books(chat_id,message_id,record_no,author,title,category,link,raw_text,created_at,normalized_title,normalized_author,is_review)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(chat_id,message_id,record_no) DO UPDATE SET
         author=excluded.author,title=excluded.title,category=excluded.category,link=excluded.link,
         raw_text=excluded.raw_text,created_at=excluded.created_at,
         normalized_title=excluded.normalized_title,normalized_author=excluded.normalized_author,is_review=excluded.is_review`
    ).bind(chatId, messageId, recordNo, author, title, category, link, rawText || "", createdAt, normalize(title), normalize(author), isReview));
    statements.push(env.DB.prepare(
      `INSERT INTO github_sync_outbox(chat_id,message_id,record_no,author,title,link,created_at)
       VALUES(?,?,?,?,?,?,?)
       ON CONFLICT(chat_id,message_id,record_no) DO UPDATE SET
         author=excluded.author,title=excluded.title,link=excluded.link,created_at=excluded.created_at,
         sync_state='pending',attempt_count=0,last_error='',synced_at=''`
    ).bind(chatId, messageId, recordNo, author, title, link, createdAt));
  });
  for (let index = 0; index < statements.length; index += 50) {
    await env.DB.batch(statements.slice(index, index + 50));
  }
  bookRowsCache = null;
  bookSearchEntriesCache = null;
  bookRowsCacheAt = 0;
  if (options.notifyMissing && records.length) {
    const imported = records.map((record) => ({
      author: record.author || "",
      title: record.title || "",
      category: normalizeBookCategory(record.category || ""),
      link: record.link || messageLink(chatId, messageId),
    }));
    try {
      await notifyMissingForRecords(env, imported);
    } catch (error) {
      console.error("Missing request notification failed", error?.message || "unknown error");
    }
    try {
      await notifyAuthorFollowersForRecords(env, imported);
    } catch (error) {
      console.error("Author follow notification failed", error?.message || "unknown error");
    }
  }
  if (statements.length) await syncPendingGitHub(env);
}

const GITHUB_BOOKS_API = "https://api.github.com/repos/aungsoemoethailand-arch/gemini-telegram-bot/contents/data/telegram_books.csv";
const GITHUB_BOOKS_BRANCH = "main";

function publicBookMetadata(record) {
  const author = String(record.author || "").replace(/\s+/gu, " ").trim();
  const title = String(record.title || "").replace(/\s+/gu, " ").trim();
  const link = String(record.link || "").trim();
  if (!title || author.length > 100 || title.length > 160 || link.length > 2048) return null;
  if (link && !/^https?:\/\/\S+$/iu.test(link)) return null;
  return { author, title, link };
}

function csvField(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function csvRow(values) {
  return values.map(csvField).join(",");
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field === "") {
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n") {
      row.push(field.replace(/\r$/u, ""));
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error("invalid_csv_quotes");
  if (field.length || row.length) {
    row.push(field.replace(/\r$/u, ""));
    rows.push(row);
  }
  return rows;
}

function decodeBase64Utf8(encoded) {
  const binary = atob(String(encoded || "").replace(/\s/gu, ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new TextDecoder().decode(bytes);
}

function encodeBase64Utf8(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

async function markGitHubOutbox(env, records, state, error = "") {
  const syncedAt = state === "synced" ? new Date().toISOString() : "";
  const increment = state === "pending" ? 1 : 0;
  const statements = records.map((record) => env.DB.prepare(
    `UPDATE github_sync_outbox
     SET sync_state=?,attempt_count=attempt_count+?,last_error=?,synced_at=?
     WHERE chat_id=? AND message_id=? AND record_no=?`
  ).bind(state, increment, error.slice(0, 120), syncedAt, record.chat_id, record.message_id, record.record_no));
  for (let index = 0; index < statements.length; index += 50) {
    await env.DB.batch(statements.slice(index, index + 50));
  }
}

async function syncPendingGitHub(env) {
  const token = String(env.GITHUB_SYNC_TOKEN || "").trim();
  if (!token) return;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "gemini-telegram-webhook",
  };

  for (let batchNumber = 0; batchNumber < 10; batchNumber += 1) {
    let pending = [];
    try {
      const result = await env.DB.prepare(
        `SELECT chat_id,message_id,record_no,author,title,link
         FROM github_sync_outbox WHERE sync_state='pending' ORDER BY created_at LIMIT 50`
      ).all();
      pending = result.results || [];
      if (!pending.length) return;

      const valid = [];
      const blocked = [];
      for (const record of pending) {
        const book = publicBookMetadata(record);
        if (book) valid.push({ record, book });
        else blocked.push(record);
      }
      if (blocked.length) await markGitHubOutbox(env, blocked, "blocked", "unsafe_public_metadata");
      if (!valid.length) continue;

      let content = "author,title,link\n";
      let sha = "";
      const getResponse = await fetch(`${GITHUB_BOOKS_API}?ref=${GITHUB_BOOKS_BRANCH}`, { headers });
      if (getResponse.status === 404) {
        // The file is created on the first successful sync if the backfill has not been pushed yet.
      } else if (!getResponse.ok) {
        await markGitHubOutbox(env, valid.map(({ record }) => record), "pending", `github_get_${getResponse.status}`);
        console.warn("GitHub book metadata read failed", getResponse.status);
        return;
      } else {
        const file = await getResponse.json();
        if (!file.content || file.encoding !== "base64" || Number(file.size || 0) > 900000) {
          await markGitHubOutbox(env, valid.map(({ record }) => record), "pending", "github_file_unavailable_or_too_large");
          console.warn("GitHub book metadata file cannot be read safely");
          return;
        }
        content = decodeBase64Utf8(file.content);
        sha = file.sha;
      }

      const parsed = parseCsvRows(content.replace(/^\uFEFF/u, ""));
      const header = parsed.shift() || [];
      if (header.length < 3 || header[0] !== "author" || header[1] !== "title" || header[2] !== "link") {
        await markGitHubOutbox(env, valid.map(({ record }) => record), "pending", "github_csv_header_mismatch");
        console.warn("GitHub book metadata header does not match expected format");
        return;
      }
      const makeKey = (book) => JSON.stringify([book.author, book.title, book.link]);
      const existing = new Set(parsed.filter((row) => row.length >= 3).map((row) => makeKey({ author: row[0], title: row[1], link: row[2] })));
      const additions = [];
      for (const entry of valid) {
        const key = makeKey(entry.book);
        if (!existing.has(key)) {
          additions.push(entry.book);
          existing.add(key);
        }
      }

      if (additions.length) {
        const updatedContent = `${content}${content.endsWith("\n") ? "" : "\n"}${additions.map((book) => csvRow([book.author, book.title, book.link])).join("\n")}\n`;
        const body = { message: `Sync ${additions.length} Telegram book metadata record(s) [skip ci]`, content: encodeBase64Utf8(updatedContent), branch: GITHUB_BOOKS_BRANCH };
        if (sha) body.sha = sha;
        const putResponse = await fetch(GITHUB_BOOKS_API, { method: "PUT", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if ((putResponse.status === 409 || putResponse.status === 422) && batchNumber < 9) continue;
        if (!putResponse.ok) {
          await markGitHubOutbox(env, valid.map(({ record }) => record), "pending", `github_put_${putResponse.status}`);
          console.warn("GitHub book metadata write failed", putResponse.status);
          return;
        }
      }

      await markGitHubOutbox(env, valid.map(({ record }) => record), "synced");
    } catch (error) {
      if (pending.length) {
        try {
          const retryable = pending.filter((record) => record.title && String(record.title).length <= 160 && String(record.author || "").length <= 100);
          if (retryable.length) await markGitHubOutbox(env, retryable, "pending", "github_sync_error");
        } catch {
          // Keep the original failure out of user-facing responses and retry on the next cron.
        }
      }
      console.warn("GitHub book metadata sync failed", error?.message || "unknown error");
      return;
    }
  }
}

async function importNewCatalogRecords(env, post, records, rawText) {
  await saveRecords(env, post.chat.id, post.message_id, records, rawText, { notifyMissing: true });
}

async function importChannelPost(env, post) {
  if (!isAllowedChannelPost(post, env)) {
    console.log("Channel post import ignored (not catalog channel)", JSON.stringify({ chatId: post?.chat?.id || null, username: post?.chat?.username || null }));
    return;
  }
  const text = post.text || post.caption || "";
  if (post.document?.file_name?.toLowerCase().endsWith(".csv")) {
    const file = await telegram(env, "getFile", { file_id: post.document.file_id });
    // File download is a plain idempotent GET (the one Bot API call that
    // cannot go through telegram()); retry 429/5xx/network the same way.
    let csv = null;
    let totalWaitedMs = 0;
    for (let attempt = 1; csv === null; attempt += 1) {
      try {
        const response = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${file.result.file_path}`);
        if (response.ok) {
          csv = await response.text();
          break;
        }
        const decision = decideTelegramRetry({ method: "getFile", attempt, status: response.status, totalWaitedMs });
        if (!decision.retry) throw new Error(`Telegram file download HTTP ${response.status}`);
        console.log("Telegram retry", "fileDownload", "attempt", attempt, "status", response.status, "waitMs", decision.delayMs);
        totalWaitedMs += decision.delayMs;
        await sleep(decision.delayMs);
      } catch (error) {
        if (csv !== null || /^Telegram file download/.test(error?.message || "")) throw error;
        const decision = decideTelegramRetry({ method: "getFile", attempt, networkError: true, totalWaitedMs });
        if (!decision.retry) throw error;
        console.log("Telegram retry", "fileDownload", "attempt", attempt, "network", "waitMs", decision.delayMs);
        totalWaitedMs += decision.delayMs;
        await sleep(decision.delayMs);
      }
    }
    await importNewCatalogRecords(env, post, extractRecords(csv, messageLink(post.chat.id, post.message_id)), csv);
    return;
  }
  if (post.document) {
    const epubRecord = extractEpubRecord(post);
    if (epubRecord) {
      await importNewCatalogRecords(env, post, [epubRecord], post.caption || post.document.file_name || "");
      return;
    }
    // Only EPUB documents are book sources. KFX and every other file type stay ignored.
    if (post.document.file_name) return;
  }
  if (text) {
    const review = extractHashtagReview(text, messageLink(post.chat.id, post.message_id));
    if (review) await saveRecords(env, post.chat.id, post.message_id, [review], text);
    else await importNewCatalogRecords(env, post, extractRecords(text, messageLink(post.chat.id, post.message_id)), text);
  }
}

let authorAliasCache = null;
let allowedLinkDomainCache = null;

function normalizeAllowedLinkDomain(value) {
  let raw = String(value || "").trim().toLowerCase();
  if (!raw) return "";
  try {
    const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return raw.replace(/^https?:\/\//i, "").split(/[/?#]/, 1)[0].replace(/^www\./, "");
  }
}

async function loadAllowedLinkDomains(env, refresh = false) {
  if (!refresh && allowedLinkDomainCache && allowedLinkDomainCache.expiresAt > Date.now()) return allowedLinkDomainCache.domains;
  const result = await env.DB.prepare("SELECT domain FROM allowed_link_domains").all();
  const domains = new Set((result.results || []).map((row) => normalizeAllowedLinkDomain(row.domain)).filter(Boolean));
  allowedLinkDomainCache = { expiresAt: Date.now() + 60_000, domains };
  return domains;
}

async function loadAuthorAliasData(env, refresh = false) {
  if (!refresh && authorAliasCache && authorAliasCache.expiresAt > Date.now()) return authorAliasCache.data;
  const result = await env.DB.prepare("SELECT alias_key,alias_name,group_id,position FROM author_aliases ORDER BY group_id,position").all();
  const rows = result.results || [];
  const byKey = new Map();
  const membersByGroup = new Map();
  for (const row of rows) {
    const groupId = String(row.group_id || "");
    const aliasKey = String(row.alias_key || normalize(row.alias_name));
    if (!groupId || !aliasKey) continue;
    byKey.set(aliasKey, row);
    if (!membersByGroup.has(groupId)) membersByGroup.set(groupId, []);
    membersByGroup.get(groupId).push(row);
  }
  const displayByGroup = new Map();
  for (const [groupId, members] of membersByGroup) {
    members.sort((a, b) => Number(a.position || 0) - Number(b.position || 0));
    displayByGroup.set(groupId, members.map((row) => row.alias_name).join("/"));
  }
  const data = { rows, byKey, membersByGroup, displayByGroup };
  authorAliasCache = { expiresAt: Date.now() + 60_000, data };
  return data;
}

function authorIdentity(author, aliases) {
  const raw = String(author || "").trim();
  const linked = aliases.byKey.get(normalize(raw));
  if (!linked) return { key: `raw:${raw}`, display: raw };
  const groupId = String(linked.group_id);
  return { key: `group:${groupId}`, display: aliases.displayByGroup.get(groupId) || linked.alias_name || raw };
}

async function mergeAuthorAliases(env, inputNames) {
  const aliases = await loadAuthorAliasData(env, true);
  const merged = [];
  const seen = new Set();
  let groupId = "";
  const add = (name) => {
    const clean = String(name || "").trim().replace(/\s+/gu, " ");
    const key = normalize(clean);
    if (!key || seen.has(key)) return;
    seen.add(key);
    merged.push({ aliasKey: key, aliasName: clean });
  };
  for (const name of inputNames) {
    const key = normalize(name);
    const existing = aliases.byKey.get(key);
    if (!existing) {
      add(name);
      continue;
    }
    if (!groupId) groupId = String(existing.group_id);
    const members = aliases.membersByGroup.get(String(existing.group_id)) || [existing];
    for (const member of members) add(member.alias_name);
  }
  if (merged.length < 2) throw new Error("At least two distinct names are required");
  if (merged.length > 100) throw new Error("Alias group is too large");
  if (!groupId) groupId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await env.DB.batch(merged.map((item, position) => env.DB.prepare(
    "INSERT INTO author_aliases(alias_key,alias_name,group_id,position,created_at) VALUES(?,?,?,?,?) ON CONFLICT(alias_key) DO UPDATE SET alias_name=excluded.alias_name,group_id=excluded.group_id,position=excluded.position"
  ).bind(item.aliasKey, item.aliasName, groupId, position, createdAt)));
  authorAliasCache = null;
  return merged.map((item) => item.aliasName);
}

// Lightweight catalog load: no raw_text, no 2000 cap. Normalized columns
// (migration 0027) avoid re-normalizing every row; fall back to computing
// for any row not yet backfilled. Scales to tens of thousands of books.
const BOOK_LIGHT_COLUMNS = "id,chat_id,author,title,category,link,normalized_title,normalized_author,is_review";
async function loadBookSearchEntries(env) {
  const now = Date.now();
  if (!bookRowsCache || now - bookRowsCacheAt > 30000) {
    const rows = await env.DB.prepare(`SELECT ${BOOK_LIGHT_COLUMNS} FROM books ORDER BY id DESC`).all();
    bookRowsCache = rows.results || [];
    bookSearchEntriesCache = bookRowsCache.map((row) => ({
      row,
      author: row.normalized_author || normalize(row.author),
      authorCore: normalize(String(row.author || "").replace(/\([^)]*\)/gu, " ")),
      title: row.normalized_title || normalize(row.title),
      category: normalize(row.category),
      isReview: isReviewRecord(row),
    }));
    bookRowsCacheAt = now;
  }
  return bookSearchEntriesCache;
}

async function searchBooks(env, query) {
  query = capSearchQuery(query);
  const needle = normalize(query);
  if (!isMeaningfulQuery(needle)) return [];
  await loadBookSearchEntries(env);
  const categoryNeedle = categorySearchNeedle(query);
  const parts = String(query || "").split(/\s+/).map(normalize).filter(Boolean);
  const aliases = await loadAuthorAliasData(env);
  const queryGroup = aliases.byKey.get(needle)?.group_id || "";
  return bookSearchEntriesCache.filter((entry) => {
    if (entry.isReview) return false;
    const combined = `${entry.author}${entry.title}${entry.category}`;
    const authorGroup = aliases.byKey.get(entry.author)?.group_id || "";
    return entry.author.includes(needle) || entry.authorCore.includes(needle) || entry.title.includes(needle) || entry.category.includes(needle) || (categoryNeedle && entry.category === categoryNeedle) || (queryGroup && authorGroup === queryGroup) || (parts.length > 1 && parts.every((part) => combined.includes(part)));
  }).map((entry) => entry.row);
}

function editDistance(left, right) {
  const a = [...String(left || "")];
  const b = [...String(right || "")];
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

function similarityScore(left, right) {
  const a = normalize(left);
  const b = normalize(right);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.94;
  const distance = editDistance(a, b);
  return 1 - (distance / Math.max(a.length, b.length));
}

async function findClosestBooks(env, query, limit = 3, minimumScore = null) {
  query = capSearchQuery(query);
  await loadBookSearchEntries(env);
  const needle = normalize(query);
  if (needle.length < 3) return [];
  return bookSearchEntriesCache
    .filter((entry) => !entry.isReview && entry.title && entry.author)
    .map((entry) => {
      const titleScore = similarityScore(needle, entry.title);
      const authorScore = Math.max(similarityScore(needle, entry.author), similarityScore(needle, entry.authorCore));
      const score = Math.max(titleScore, authorScore * 0.96);
      return { row: entry.row, title: entry.title, score, titleScore, authorScore };
    })
    .filter((item) => {
      if (minimumScore === null) return item.score >= (needle.length >= 8 ? 0.54 : 0.68);
      // Very short titles such as “မ” are not useful nearest matches for an
      // unrelated query. Only allow them when the user searched that title
      // exactly or the title itself is an exceptionally close match.
      if (item.title.length <= 3 && item.title !== needle && item.titleScore < 0.9) return false;
      return item.score >= minimumScore;
    })
    .sort((a, b) => b.score - a.score)
    .filter((item, index, all) => index === all.findIndex((candidate) => normalize(candidate.row.title) === normalize(item.row.title) && normalize(candidate.row.author) === normalize(item.row.author)))
    .slice(0, limit)
    .map((item) => item.row);
}

async function sendFuzzySuggestion(env, chatId, query, cleanup = {}, mention = "", chatType = "private") {
  // Channel DM may use fuzzy recovery only for a high-confidence typo match;
  // unrelated nearest books must still remain hidden there.
  const minimumScore = chatType === "channel_dm" ? 0.78 : null;
  const suggestions = await findClosestBooks(env, query, 3, minimumScore);
  if (!suggestions.length) return null;
  const token = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  const stored = JSON.stringify({ kind: "fuzzy", query: String(query || ""), suggestions: suggestions.slice(0, 3) });
  searchSessionCache.set(token, stored);
  if (searchSessionCache.size > 500) searchSessionCache.delete(searchSessionCache.keys().next().value);
  env.DB.prepare("INSERT OR REPLACE INTO search_sessions(token,query,created_at) VALUES(?,?,?)")
    .bind(token, stored, Math.floor(Date.now() / 1000)).run().catch((error) => console.log("Fuzzy search session persistence skipped", error?.message || "unknown error"));
  const englishHint = channelEnglishSearchHint(query, chatType);
  const lines = [`🔎 <b>${escapeHtml(query)}</b> ကို Catalog ထဲမှာ မတွေ့သေးပါဘူးရှင်။`, englishHint, `အနီးစပ်ဆုံး စာအုပ်တွေကို အောက်မှာ ပြထားပါတယ်။`, "", ...suggestions.map((row, index) => `📖 <b>${index + 1}. ${escapeHtml(row.title || "စာအုပ်")} - ${escapeHtml(row.author || "စာရေးသူမသိ")}</b>`), "", "မှန်ကန်တဲ့ စာအုပ်ကို ရွေးပေးပါရှင်။ မဟုတ်ရင် စာလုံးပေါင်းကို သေချာရေးပြီး ထပ်ရှာပေးပါ။"].filter(Boolean);
  const buttons = suggestions.map((row, index) => [{ text: `${index + 1}. ${`${row.title || "စာအုပ်"} - ${row.author || "စာရေးသူမသိ"}`.slice(0, 58)}`, callback_data: `fuzzy:yes:${token}:${index}` }]);
  buttons.push([{ text: "❌ မဟုတ်ဘူး၊ ပြန်ရှာမယ်", callback_data: `fuzzy:no:${token}` }]);
  const missingButton = await missingRequestRichButton(env, query, chatType, "🔔 ဒါမဟုတ်ဘူး၊ တောင်းထားမယ်");
  if (missingButton) buttons.push([missingButton]);
  const fuzzyMenuButton = chatType === "channel_dm" && channelMenuEnabled(env) ? menuHomeButton() : null;
  if (fuzzyMenuButton) buttons.push([fuzzyMenuButton]);
  if (richSearchEnabled(env, chatType)) {
    try {
      const blocks = [
        { type: "heading", size: 2, text: mention ? richMentionText(mention, `🔎 ${query}`) : `🔎 ${query}` },
        { type: "paragraph", text: `ဒီစာအုပ်နာမည်ကို Catalog ထဲမှာ အတိအကျ မတွေ့သေးပါဘူးရှင်။${englishHint ? `\n${englishHint}` : ""}\nအနီးစပ်ဆုံးစာအုပ်တွေကို ပြထားပါတယ်။` },
      ];
      suggestions.forEach((row, index) => {
        const title = String(row.title || "စာအုပ်");
        const author = String(row.author || "စာရေးသူမသိ");
        blocks.push({ type: "paragraph", text: `📖 ${index + 1}. ${title} — ${author}${row.category ? `\n🏷️ ${row.category}` : ""}` });
        blocks.push({ type: "buttons", align: "left", buttons: [{ text: `${index + 1}. ${`${title} - ${author}`.slice(0, 58)}`, callback_data: `fuzzy:yes:${token}:${index}` }] });
      });
      blocks.push({ type: "paragraph", text: missingButton
        ? "မှန်ကန်တဲ့စာအုပ်ကို ရွေးပါ။ ဒါတွေမဟုတ်ဘဲ တောင်းထားချင်ရင် အောက်က ခလုတ်ကို နှိပ်ထားပေးပါရှင်။"
        : "မှန်ကန်တဲ့စာအုပ်ကို ရွေးပါ။ မဟုတ်ရင် စာလုံးပေါင်းကို သေချာရေးပြီး ထပ်ရှာပါ။" });
      blocks.push({ type: "buttons", align: "center", buttons: [{ text: "❌ မဟုတ်ဘူး၊ ပြန်ရှာမယ်", callback_data: `fuzzy:no:${token}` }] });
      if (missingButton) blocks.push({ type: "buttons", align: "center", buttons: [missingButton] });
      if (fuzzyMenuButton) blocks.push({ type: "buttons", align: "center", buttons: [fuzzyMenuButton] });
      return await sendRichMessage(env, chatId, { blocks, is_rtl: false }, cleanup);
    } catch (error) {
      console.error("Rich fuzzy suggestion failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  return sendMessage(env, chatId, `${mention ? `${mention} ရေ၊ ` : ""}${lines.join("\n")}`, { ...cleanup, reply_markup: { inline_keyboard: buttons } });
}


const CHANNEL_DM_URL = "http://t.me/TheBookR?direct";
const MISSING_LIST_PAGE_SIZE = 5;

function channelMissingPlainText(env, name = "") {
  const template = String(runtimeSettingsValues.get("channel_missing_reply") || "{name} သည် Channel တွင် မတင်ရသေးပါ။ မရှိပါ။");
  return template.replaceAll("{name}", name ? `“${name}”` : "").replace(/\s+/gu, " ").trim();
}

async function createMissingPrompt(env, query) {
  const queryText = String(query || "").trim().replace(/\s+/gu, " ").slice(0, 200);
  const token = crypto.randomUUID().replaceAll("-", "").slice(0, 16);
  await env.DB.prepare(
    "INSERT INTO missing_book_request_prompts(token,query_key,query_text,created_at) VALUES(?,?,?,?)"
  ).bind(token, normalize(queryText), queryText, Math.floor(Date.now() / 1000)).run();
  return token;
}

// Rich button for requesting a missing book. Channel DM gets the request
// button itself (notifications only ever go to Channel DM); Bot DM gets a
// Rich link button into Channel DM; groups get no request button.
async function missingRequestRichButton(env, query, chatType, label = "🔔 ရလာရင် အကြောင်းကြားပါ") {
  if (!isMeaningfulQuery(normalize(query))) return null;
  if (!missingNotifyEnabled(env)) return null;
  if (chatType === "channel_dm") {
    const token = await createMissingPrompt(env, query);
    return { text: label, callback_data: `miss:req:${token}` };
  }
  if (chatType === "private") {
    return { text: "📣 Channel DM မှာ တောင်းထားရန်", url: CHANNEL_DM_URL };
  }
  return null;
}

async function sendMissingNoResult(env, chatId, query, cleanup = {}, mention = "", chatType = "private", englishHint = "", editMessageId = null) {
  if (chatType !== "channel_dm" && chatType !== "private") {
    return sendMessage(env, chatId, `${mention ? `${mention} ရေ၊ ` : ""}<b>${escapeHtml(query)}</b> — ${nextNoResult(chatId)}`, cleanup);
  }
  const button = await missingRequestRichButton(env, query, chatType);
  const bodyText = chatType === "channel_dm"
    ? channelMissingPlainText(env, query)
    : nextNoResult(chatId);
  const hintText = !missingNotifyEnabled(env)
    ? "စာလုံးပေါင်းလေး ပြန်စစ်ပြီး ထပ်ရှာပေးပါနော်။"
    : chatType === "channel_dm"
    ? "ဒီစာအုပ်ကို channel မှာ တင်ပေးလိုက်တဲ့အခါ ဒီ Channel Direct Message မှာပဲ အသိပေးစေချင်ရင် အောက်က ခလုတ်ကို နှိပ်ထားပေးပါရှင်။"
    : "မရှိသေးတဲ့စာအုပ်ကို တောင်းထားပြီး ရလာတဲ့အခါ အသိပေးခံချင်ရင် Channel Direct Message မှာ ရှာပြီး တောင်းထားပေးပါရှင်။";
  const blocks = [
    { type: "heading", size: 2, text: `🔎 ${query}` },
    { type: "paragraph", text: `${bodyText}${englishHint ? `\n${englishHint}` : ""}\n\n${hintText}` },
  ];
  if (button) blocks.push({ type: "buttons", align: "center", buttons: [button] });
  const noResultMenuButton = chatType === "channel_dm" && channelMenuEnabled(env) ? menuHomeButton() : null;
  if (noResultMenuButton) blocks.push({ type: "buttons", align: "center", buttons: [noResultMenuButton] });
  if (richSearchEnabled(env, chatType)) {
    try {
      return editMessageId
        ? await editRichMessage(env, chatId, editMessageId, { blocks, is_rtl: false })
        : await sendRichMessage(env, chatId, { blocks, is_rtl: false }, cleanup);
    } catch (error) {
      console.error("Rich missing-book message failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  const htmlText = chatType === "channel_dm"
    ? `${channelMissingReplyText(env, query)}${englishHint ? `\n\n${englishHint}` : ""}\n\n${escapeHtml(hintText)}`
    : `<b>${escapeHtml(query)}</b> — ${escapeHtml(bodyText)}\n\n${escapeHtml(hintText)}`;
  const fallbackRows = [];
  if (button) fallbackRows.push([button]);
  if (noResultMenuButton) fallbackRows.push([noResultMenuButton]);
  const payload = {
    ...cleanup,
    ...(fallbackRows.length ? { reply_markup: { inline_keyboard: fallbackRows } } : {}),
  };
  return editMessageId ? editMessage(env, chatId, editMessageId, htmlText, payload) : sendMessage(env, chatId, htmlText, payload);
}

// Edit the tapped no-result/fuzzy message in place into the confirmation so
// the 🔔 button is consumed and can never be tapped again into duplicates.
async function sendMissingConfirmation(env, message, requestRow, editMessageId = null) {
  const blocks = missingConfirmationBlocks(requestRow);
  const extra = directMessageExtra(message);
  const fallbackRows = [
    [{ text: "❌ တောင်းဆိုမှု ပယ်ဖျက်မယ်", callback_data: `miss:cancel:${requestRow.id}` }],
    [{ text: "🏠 Menu", callback_data: "menu:home" }],
  ];
  const htmlText = `🔔 <b>တောင်းဆိုမှု မှတ်ထားပြီရှင်</b>\n\n“${escapeHtml(requestRow.query_text)}” ကို တောင်းဆိုထားတဲ့အဖြစ် မှတ်ထားပြီးပါပြီ။\n\nဒီစာအုပ်ကို channel မှာ တင်ပေးလိုက်တဲ့အခါ ဒီ Channel Direct Message မှာပဲ အသိပေးပါမယ်ရှင်။ တောင်းထားတာတွေကို Menu &gt; 🔔 တောင်းထားတဲ့စာအုပ်များ ကနေ ကြည့်နိုင်ပြီး မလိုတော့ရင် ပယ်ဖျက်နိုင်ပါတယ်။`;
  if (richSearchEnabled(env, "channel_dm")) {
    try {
      return editMessageId
        ? await editRichMessage(env, message.chat.id, editMessageId, { blocks, is_rtl: false })
        : await sendRichMessage(env, message.chat.id, { blocks, is_rtl: false }, extra);
    } catch (error) {
      console.error("Rich missing confirmation failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  const payload = { ...extra, reply_markup: { inline_keyboard: fallbackRows } };
  return editMessageId
    ? editMessage(env, message.chat.id, editMessageId, htmlText, payload)
    : sendMessage(env, message.chat.id, htmlText, payload);
}

async function handleMissingRequestCallback(env, query, token) {
  const message = query.message;
  if (!missingNotifyEnabled(env)) {
    await telegram(env, "answerCallbackQuery", { callback_query_id: query.id, text: "တောင်းထားတဲ့စာအုပ် အသိပေးစနစ်ကို ခဏ ပိတ်ထားပါတယ်ရှင်။" }).catch(() => {});
    return editMessage(env, message.chat.id, message.message_id,
      "🔔 တောင်းထားတဲ့စာအုပ် အသိပေးစနစ်ကို ခဏ ပိတ်ထားပါတယ်ရှင်။ နောက်မှ ပြန်ရှာပြီး တောင်းထားပေးပါနော်။",
      { reply_markup: { inline_keyboard: [[{ text: "🏠 Menu", callback_data: "menu:home" }]] } }).catch(() => null);
  }
  const answer = (text) => telegram(env, "answerCallbackQuery", {
    callback_query_id: query.id, ...(text ? { text } : {}),
  }).catch(() => {});
  if (!isChannelDirectMessage(message)) {
    await answer("Channel Direct Message မှာပဲ တောင်းထားနိုင်ပါတယ်ရှင်။");
    const cleanup = isGroupMessage(message) ? { __deleteAfterSeconds: resultDeleteSeconds(env) } : {};
    return sendMessage(env, message.chat.id,
      `စာအုပ်တောင်းထားတာကို Channel Direct Message မှာပဲ လက်ခံပါတယ်ရှင်။ ${CHANNEL_DM_URL} မှာ စာအုပ်နာမည် ရှာပြီး တောင်းထားပေးပါနော်။`,
      cleanup);
  }
  const prompt = await env.DB.prepare(
    "SELECT query_key,query_text,created_at FROM missing_book_request_prompts WHERE token=?"
  ).bind(token).first();
  if (!prompt?.query_key || missingPromptExpired(prompt.created_at, Math.floor(Date.now() / 1000))) {
    await answer("ဒီခလုတ် သက်တမ်းကုန်သွားပါပြီရှင်။");
    return editMessage(env, message.chat.id, message.message_id,
      "ဒီတောင်းဆိုမှု ခလုတ် သက်တမ်းကုန်သွားပါပြီရှင်။ စာအုပ်နာမည်ကို ပြန်ရေးရှာပြီး ထပ်တောင်းထားပေးပါနော်။",
      { reply_markup: { inline_keyboard: [[{ text: "🏠 Menu", callback_data: "menu:home" }]] } }
    ).catch(() => null);
  }
  // The book may have arrived between the search and the button tap.
  const existing = await searchBooks(env, prompt.query_text);
  if (existing.length) {
    await answer("ဒီစာအုပ် ရနေပါပြီရှင် 🎉");
    return sendSearch(env, message.chat.id, prompt.query_text, directMessageExtra(message), false,
      { user: query.from, chatType: "channel_dm", recordPopular: false }, existing, "", message.message_id)
      .catch(() => null);
  }
  const now = Math.floor(Date.now() / 1000);
  const topicId = directMessageExtra(message).direct_messages_topic_id ?? null;
  // Shown only on the owner/group-admin /missing list, never to users.
  const requesterUsername = String(query.from?.username || "").replace(/^@/, "");
  const requesterFirstName = String(query.from?.first_name || query.from?.last_name || "");
  const prior = await env.DB.prepare(
    "SELECT id,status FROM missing_book_requests WHERE query_key=? AND user_id=?"
  ).bind(prompt.query_key, String(query.from.id)).first();
  const decision = missingRequestDecision(prior?.status);
  if (decision !== "already-pending") {
    const pendingRow = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM missing_book_requests WHERE user_id=? AND status='pending'"
    ).bind(String(query.from.id)).first();
    if (!missingRequestCapDecision({ pendingCount: Number(pendingRow?.n || 0), decision }).allowed) {
      await answer("တောင်းထားတာ များနေပါပြီရှင်။");
      return editMessage(env, message.chat.id, message.message_id,
        "🔔 တောင်းထားတဲ့ စာအုပ် အခု ၂၀ အုပ် ပြည့်နေပါပြီရှင်။ Menu > 🔔 တောင်းထားတဲ့စာအုပ်များ ကနေ မလိုတာတွေ ပယ်ဖျက်ပြီးမှ ထပ်တောင်းထားပေးပါနော်။",
        { reply_markup: { inline_keyboard: [[{ text: "🏠 Menu", callback_data: "menu:home" }]] } }).catch(() => null);
    }
  }
  if (decision === "already-pending") {
    // Double/repeat tap of the same prompt: refresh delivery target only.
    // request_count must never inflate from duplicate taps.
    await env.DB.prepare(
      "UPDATE missing_book_requests SET query_text=?, chat_id=?, topic_id=?, username=?, first_name=? WHERE id=? AND status='pending'"
    ).bind(prompt.query_text, String(message.chat.id), topicId, requesterUsername, requesterFirstName, prior.id).run();
    await answer("တောင်းဆိုမှု မှတ်ထားပြီးသားပါရှင် 🔔");
  } else if (decision === "reactivate") {
    await env.DB.prepare(
      `UPDATE missing_book_requests SET query_text=?, chat_id=?, topic_id=?, status='pending',
         request_count=request_count+1, last_requested_at=?, last_error='',
         username=?, first_name=?,
         notified_at=NULL, dismissed_by='', dismissed_at=NULL WHERE id=?`
    ).bind(prompt.query_text, String(message.chat.id), topicId, now, requesterUsername, requesterFirstName, prior.id).run();
    await answer("🔔 တောင်းဆိုမှု မှတ်ထားပြီရှင်");
  } else {
    await env.DB.prepare(
      `INSERT INTO missing_book_requests(query_key,query_text,user_id,chat_id,topic_id,status,request_count,first_requested_at,last_requested_at,username,first_name)
       VALUES(?,?,?,?,?,'pending',1,?,?,?,?,?)
       ON CONFLICT(query_key,user_id) DO NOTHING`
    ).bind(prompt.query_key, prompt.query_text, String(query.from.id), String(message.chat.id), topicId, now, now, requesterUsername, requesterFirstName).run();
    await answer("🔔 တောင်းဆိုမှု မှတ်ထားပြီရှင်");
  }
  const row = await env.DB.prepare(
    "SELECT id,query_text FROM missing_book_requests WHERE query_key=? AND user_id=?"
  ).bind(prompt.query_key, String(query.from.id)).first();
  if (!row) return null;
  if (decision !== "already-pending") {
    await maybeAlertMissingThreshold(env, {
      queryKey: prompt.query_key,
      queryText: prompt.query_text,
      latestRequester: { userId: String(query.from.id), username: requesterUsername, firstName: requesterFirstName },
    });
  }
  // Edit in place: consumes the 🔔 button. If the edit itself fails the
  // original button stays and a re-tap is idempotent, so never send a
  // duplicate confirmation message.
  return sendMissingConfirmation(env, message, row, message.message_id).catch((error) => {
    console.error("Missing confirmation edit failed", error?.message || "unknown error");
    return null;
  });
}

async function handleMissingCancelCallback(env, query, requestId, fromList = false, listPage = 0) {
  const message = query.message;
  const answer = (text) => telegram(env, "answerCallbackQuery", {
    callback_query_id: query.id, ...(text ? { text } : {}),
  }).catch(() => {});
  const row = await env.DB.prepare(
    "SELECT id,query_key,query_text,user_id,status FROM missing_book_requests WHERE id=?"
  ).bind(Number(requestId)).first();
  if (!row || String(row.user_id) !== String(query.from?.id)) {
    await answer("ဒီတောင်းဆိုမှုကို တောင်းထားတဲ့သူကပဲ ပယ်ဖျက်နိုင်ပါတယ်ရှင်။");
    return null;
  }
  if (row.status === "pending") {
    await env.DB.prepare(
      "UPDATE missing_book_requests SET status='cancelled' WHERE id=? AND status='pending'"
    ).bind(row.id).run();
    await resetMissingThresholdAlertIfBelow(env, row.query_key);
    await answer("✅ တောင်းဆိုမှု ပယ်ဖျက်ပြီးပါပြီ");
  } else if (row.status === "cancelled") {
    await answer("ပယ်ဖျက်ပြီးသားပါရှင်");
  } else {
    await answer("ဒီတောင်းဆိုမှုက အခုအခြေအနေမှာ ပယ်ဖျက်စရာ မလိုတော့ပါဘူးရှင်။");
    return null;
  }
  if (fromList) {
    // Re-render the my-requests list in the same message.
    return handleMyRequestsCommand(env, { ...message, from: query.from }, message.message_id, listPage)
      .catch(() => null);
  }
  const blocks = [
    { type: "heading", size: 2, text: "✅ တောင်းဆိုမှု ပယ်ဖျက်ပြီးပါပြီ" },
    { type: "paragraph", text: `“${row.query_text}” အတွက် အသိပေးမှု မပို့တော့ပါဘူးရှင်။ နောက်မှ ပြန်လိုချင်ရင် စာအုပ်နာမည် ပြန်ရှာပြီး တောင်းထားနိုင်ပါတယ်။` },
    { type: "buttons", align: "center", buttons: [{ text: "🏠 Menu", callback_data: "menu:home" }] },
  ];
  if (richSearchEnabled(env, "channel_dm")) {
    try {
      return await editRichMessage(env, message.chat.id, message.message_id, { blocks, is_rtl: false });
    } catch (error) {
      console.error("Rich missing cancel edit failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  return editMessage(env, message.chat.id, message.message_id,
    `✅ <b>တောင်းဆိုမှု ပယ်ဖျက်ပြီးပါပြီ</b>\n\n“${escapeHtml(row.query_text)}” အတွက် အသိပေးမှု မပို့တော့ပါဘူးရှင်။`,
    { reply_markup: { inline_keyboard: [[{ text: "🏠 Menu", callback_data: "menu:home" }]] } }
  ).catch(() => null);
}

async function missingCandidateKeysForBook(env, book) {
  const titleKey = normalize(book.title || "");
  const authorKey = normalize(book.author || "");
  let authorAliasKeys = [];
  try {
    const aliases = await loadAuthorAliasData(env);
    const linked = aliases.byKey.get(authorKey);
    if (linked) {
      authorAliasKeys = (aliases.membersByGroup.get(String(linked.group_id)) || [])
        .map((row) => String(row.alias_key || normalize(row.alias_name)));
    }
  } catch (error) {
    console.log("Author alias lookup for missing match skipped", error?.message || "unknown error");
  }
  return missingCandidateKeys({ titleKey, authorKey, authorAliasKeys });
}

// ---- Missing-request threshold owner alert ----
// Distinct pending requesters reaching 5 for one query DM the owner once
// per crossing (claim row in missing_threshold_alerts), so he knows what
// to upload first. The claim is deleted when the pending count drops
// below 5 (cancel/dismiss/fulfilled, plus cron cleanup), so a later
// re-crossing alerts again. Repeat taps by the same user never count
// twice: counting is COUNT(DISTINCT user_id) over pending rows, and the
// check only runs on create/reactivate, never already-pending.
async function missingPendingDistinctUsers(env, queryKey) {
  const row = await env.DB.prepare(
    "SELECT COUNT(DISTINCT user_id) AS users FROM missing_book_requests WHERE query_key=? AND status='pending'"
  ).bind(queryKey).first();
  return Number(row?.users || 0);
}

async function resetMissingThresholdAlertIfBelow(env, queryKey) {
  try {
    if ((await missingPendingDistinctUsers(env, queryKey)) < 5) {
      await env.DB.prepare("DELETE FROM missing_threshold_alerts WHERE query_key=?").bind(queryKey).run();
    }
  } catch (error) {
    console.log("Missing threshold reset skipped", error?.message || "unknown error");
  }
}

async function maybeAlertMissingThreshold(env, { queryKey, queryText = "", latestRequester = null } = {}) {
  let claimed = false;
  try {
    if (!queryKey) return false;
    const distinctUsers = await missingPendingDistinctUsers(env, queryKey);
    const existing = await env.DB.prepare(
      "SELECT query_key FROM missing_threshold_alerts WHERE query_key=?"
    ).bind(queryKey).first();
    const decision = missingThresholdDecision({
      distinctUsers,
      alreadyAlerted: Boolean(existing),
      enabled: missingThresholdAlertEnabled(env),
    });
    if (decision === "reset") {
      await env.DB.prepare("DELETE FROM missing_threshold_alerts WHERE query_key=?").bind(queryKey).run();
      return false;
    }
    if (decision !== "alert") return false;
    const ownerId = adminId(env);
    if (!ownerId) return false;
    // Claim first so concurrent taps/cron collapse into one alert.
    const claim = await env.DB.prepare(
      `INSERT INTO missing_threshold_alerts(query_key,query_text,distinct_users,alerted_at)
       VALUES(?,?,?,?) ON CONFLICT(query_key) DO NOTHING`
    ).bind(queryKey, String(queryText || ""), distinctUsers, Math.floor(Date.now() / 1000)).run();
    if (Number(claim?.meta?.changes || 0) !== 1) return false;
    claimed = true;
    let latest = latestRequester;
    if (!latest) {
      latest = await env.DB.prepare(
        `SELECT user_id,username,first_name FROM missing_book_requests
         WHERE query_key=? AND status='pending' ORDER BY last_requested_at DESC LIMIT 1`
      ).bind(queryKey).first();
    }
    const latestLabel = latest
      ? formatMissingRequesters([{
          userId: latest.userId ?? latest.user_id,
          username: latest.username || "",
          firstName: latest.firstName ?? latest.first_name ?? "",
        }], 1)
      : "";
    const blocks = missingThresholdAlertBlocks({ queryText, distinctUsers, latestRequesterLabel: latestLabel });
    try {
      if (richSearchEnabled(env, "private")) {
        await sendRichMessage(env, ownerId, { blocks, is_rtl: false }, {});
      } else {
        throw new Error("rich_disabled");
      }
    } catch (richError) {
      await sendMessage(env, ownerId,
        `🔔 <b>တောင်းဆိုသူ များလာပါပြီ</b>\n\n“${escapeHtml(String(queryText || ""))}” ကို လူ ${distinctUsers} ယောက် တောင်းထားပါပြီ။${latestLabel ? `\nနောက်ဆုံး တောင်းသူ: ${escapeHtml(latestLabel)}` : ""}\n\nအရင်တင်ပေးရင် ကောင်းမယ့် စာအုပ်ပါ။ စာရင်းအပြည့်အစုံကို /missing နဲ့ စစ်နိုင်ပါတယ်။`);
    }
    return true;
  } catch (error) {
    // Release only our own claim so the cron sweep can retry the alert.
    if (claimed) {
      await env.DB.prepare("DELETE FROM missing_threshold_alerts WHERE query_key=?")
        .bind(queryKey).run().catch(() => {});
    }
    console.error("Missing threshold owner alert failed", error?.message || "unknown error");
    return false;
  }
}

// Cron safety net (twice-daily schedule): alert crossings the tap path
// missed (toggle was off, send failed, pre-existing requests), and clear
// claims whose pending count fell below 5 (fulfilled/cancelled/dismissed)
// so a later re-crossing alerts again.
async function sweepMissingThresholdAlerts(env) {
  await env.DB.prepare(
    `DELETE FROM missing_threshold_alerts WHERE query_key IN (
       SELECT a.query_key FROM missing_threshold_alerts a
       WHERE (SELECT COUNT(DISTINCT m.user_id) FROM missing_book_requests m
              WHERE m.query_key=a.query_key AND m.status='pending') < 5)`
  ).run();
  if (!missingThresholdAlertEnabled(env)) return 0;
  const rows = await env.DB.prepare(
    `SELECT m.query_key AS query_key,
            (SELECT query_text FROM missing_book_requests
             WHERE query_key=m.query_key AND status='pending'
             ORDER BY last_requested_at DESC LIMIT 1) AS query_text
     FROM missing_book_requests m
     WHERE m.status='pending'
       AND NOT EXISTS (SELECT 1 FROM missing_threshold_alerts a WHERE a.query_key=m.query_key)
     GROUP BY m.query_key
     HAVING COUNT(DISTINCT m.user_id) >= 5
     LIMIT 10`
  ).all();
  let alerted = 0;
  for (const row of rows.results || []) {
    if (await maybeAlertMissingThreshold(env, { queryKey: row.query_key, queryText: row.query_text || "" })) alerted += 1;
    await sleep(100);
  }
  return alerted;
}

async function notifyMissingRequest(env, row, book) {
  const now = Math.floor(Date.now() / 1000);
  // Claim first so duplicate imports/edits can never notify twice.
  const claim = await env.DB.prepare(
    `UPDATE missing_book_requests
     SET status='notified', notified_at=?, fulfilled_title=?, fulfilled_author=?, fulfilled_link=?
     WHERE id=? AND status='pending'`
  ).bind(now, String(book.title || ""), String(book.author || ""), String(book.link || ""), row.id).run();
  if (Number(claim?.meta?.changes || 0) !== 1) return false;
  const extra = row.topic_id != null ? { direct_messages_topic_id: row.topic_id } : {};
  const bookLine = `📖 ${book.title || "စာအုပ်"}${book.author ? ` — ${book.author}` : ""}${book.category ? `\n🏷️ ${book.category}` : ""}`;
  const blocks = [
    { type: "heading", size: 2, text: "🎉 တောင်းဆိုထားတဲ့ စာအုပ် ရပါပြီရှင်" },
    { type: "paragraph", text: `ရှာထားတုန်းက catalog ထဲမှာ မရှိသေးတဲ့ “${row.query_text}” ကို channel မှာ တင်ပေးလိုက်ပါပြီ။ စောင့်ပေးတဲ့အတွက် ကျေးဇူးတင်ပါတယ်ရှင်။` },
    { type: "paragraph", text: bookLine },
  ];
  if (book.link) blocks.push({ type: "buttons", align: "left", buttons: [{ text: "📖 ဖတ်ရန်", url: String(book.link) }] });
  try {
    if (richSearchEnabled(env, "channel_dm")) {
      await sendRichMessage(env, row.chat_id, { blocks, is_rtl: false }, extra);
    } else {
      throw new Error("rich_disabled");
    }
    return true;
  } catch (richError) {
    try {
      // Last-resort fallback only if the Rich send fails.
      await sendMessage(env, row.chat_id,
        `🎉 <b>တောင်းဆိုထားတဲ့ စာအုပ် ရပါပြီရှင်</b>\n\nရှာထားတုန်းက catalog ထဲမှာ မရှိသေးတဲ့ “${escapeHtml(row.query_text)}” ကို channel မှာ တင်ပေးလိုက်ပါပြီ။ စောင့်ပေးတဲ့အတွက် ကျေးဇူးတင်ပါတယ်ရှင်။\n\n📖 <b>${escapeHtml(book.title || "စာအုပ်")}</b>${book.author ? ` — ${escapeHtml(book.author)}` : ""}${book.category ? `\n🏷️ ${escapeHtml(book.category)}` : ""}`,
        { ...extra, ...(book.link ? { reply_markup: { inline_keyboard: [[{ text: "📖 ဖတ်ရန်", url: String(book.link) }]] } } : {}) });
      return true;
    } catch (error) {
      await env.DB.prepare(
        `UPDATE missing_book_requests
         SET status='pending', notified_at=NULL, notify_attempts=notify_attempts+1, last_error=?
         WHERE id=? AND status='notified'`
      ).bind(String(error?.message || richError?.message || "notify_failed").slice(0, 200), row.id).run();
      console.error("Missing request notification send failed", error?.message || "unknown error");
      return false;
    }
  }
}

async function notifyMissingForRecords(env, records) {
  if (!missingNotifyEnabled(env)) return 0; // pending stays pending; sweep notifies when back on
  let notified = 0;
  for (const book of records || []) {
    if (!book?.title || notified >= 100) continue;
    const candidateKeys = await missingCandidateKeysForBook(env, book);
    if (!candidateKeys.length) continue;
    const placeholders = candidateKeys.map(() => "?").join(",");
    const rows = await env.DB.prepare(
      `SELECT id,query_key,query_text,user_id,chat_id,topic_id FROM missing_book_requests
       WHERE status='pending' AND query_key IN (${placeholders}) ORDER BY last_requested_at`
    ).bind(...candidateKeys).all();
    for (const row of rows.results || []) {
      if (!isExactMissingMatch(row.query_key, candidateKeys)) continue;
      if (await notifyMissingRequest(env, row, book)) notified += 1;
      if (notified >= 100) break;
      await sleep(100);
    }
    for (const key of candidateKeys) await resetMissingThresholdAlertIfBelow(env, key);
  }
  return notified;
}


// ---- Author Follow (Channel DM only) ----
// Follow buttons appear only where author identity is certain (author
// search results, a single-book result, catalog authors page) and always
// derive the author from a catalog book row. New-book notification matches
// the exact normalized author key or an alias-group member key — never fuzzy.

async function authorCandidateKeys(env, author) {
  const authorKey = normalize(author || "");
  if (!authorKey) return [];
  const keys = new Set([authorKey]);
  try {
    const aliases = await loadAuthorAliasData(env);
    const linked = aliases.byKey.get(authorKey);
    if (linked) {
      for (const row of aliases.membersByGroup.get(String(linked.group_id)) || []) {
        keys.add(String(row.alias_key || normalize(row.alias_name)));
      }
    }
  } catch (error) {
    console.log("Author alias lookup for follow skipped", error?.message || "unknown error");
  }
  return [...keys].filter(Boolean);
}

async function authorFollowRows(env, userId, candidateKeys) {
  if (!userId || !candidateKeys.length) return [];
  try {
    const rows = await env.DB.prepare(
      `SELECT id,author_key,author_display FROM author_follows
       WHERE user_id=? AND author_key IN (${candidateKeys.map(() => "?").join(",")})`
    ).bind(String(userId), ...candidateKeys).all();
    return rows.results || [];
  } catch (error) {
    console.log("Author follow lookup skipped", error?.message || "unknown error");
    return [];
  }
}

// Follow button for a search/catalog surface, or null when the feature or
// the Channel DM menu is off. `context` re-renders the same page in place.
async function authorFollowButton(env, userId, book, context = "") {
  if (!book?.id || !String(book.author || "").trim()) return null;
  if (!channelMenuEnabled(env) || !authorFollowEnabled(env)) return null;
  const candidateKeys = await authorCandidateKeys(env, book.author);
  const following = (await authorFollowRows(env, userId, candidateKeys)).length > 0;
  return {
    text: authorFollowButtonLabel(book.author, following),
    callback_data: `author:toggle:${book.id}${context ? `:${context}` : ""}`,
  };
}


async function sendAuthorFollowList(env, message, userId, page = 0, editMessageId = null) {
  const extra = directMessageExtra(message);
  const rows = await env.DB.prepare(
    `SELECT id,author_display,created_at FROM author_follows
     WHERE user_id=? ORDER BY created_at DESC, id DESC`
  ).bind(String(userId)).all();
  const all = rows.results || [];
  const { page: safePage, pageCount, total, items } = shelfPage(all, page, 5);
  const blocks = [{ type: "heading", size: 2, text: `👤 စောင့်ကြည့်ထားတဲ့ စာရေးဆရာများ (${total} ဦး)` }];
  const fallbackLines = [`👤 <b>စောင့်ကြည့်ထားတဲ့ စာရေးဆရာများ (${total} ဦး)</b>`];
  const fallbackButtons = [];
  if (!total) {
    blocks.push({ type: "paragraph", text: "စောင့်ကြည့်ထားတဲ့ စာရေးဆရာ မရှိသေးပါဘူးရှင်။ စာရေးဆရာနာမည် ရှာတွေ့တဲ့အခါ “🔔 စာအုပ်အသစ် ရရင် အကြောင်းကြားပါ” ခလုတ်နဲ့ စောင့်ကြည့်ထားနိုင်ပါတယ်။" });
    fallbackLines.push("\nစောင့်ကြည့်ထားတဲ့ စာရေးဆရာ မရှိသေးပါဘူးရှင်။");
  } else {
    const start = safePage * 5 + 1;
    const sub = `စာမျက်နှာ ${safePage + 1}/${pageCount}`;
    blocks.push({ type: "paragraph", text: sub });
    fallbackLines.push(sub);
    const listItems = items.map((row) => ({
      label: `👤 ${row.author_display || "စာရေးဆရာ"}`,
      actionIcon: "🗑️", actionCallback: `author:remove:${row.id}:${safePage}`,
    }));
    pushRichItems(blocks, listItems);
    fallbackButtons.push(...htmlItemRows(listItems));
  }
  const nav = navButtonsRow({
    prevCallback: safePage > 0 ? `menu:authors:${safePage - 1}` : "",
    nextCallback: safePage < pageCount - 1 ? `menu:authors:${safePage + 1}` : "",
    homeCallback: "menu:home",
  });
  pushRichRow(blocks, nav);
  fallbackButtons.push(nav);
  if (richSearchEnabled(env, "channel_dm")) {
    try {
      return editMessageId
        ? await editRichMessage(env, message.chat.id, editMessageId, { blocks, is_rtl: false })
        : await sendRichMessage(env, message.chat.id, { blocks, is_rtl: false }, extra);
    } catch (error) {
      console.error("Rich author follow list failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  const payload = { ...extra, reply_markup: { inline_keyboard: fallbackButtons } };
  return editMessageId
    ? editMessage(env, message.chat.id, editMessageId, fallbackLines.join("\n"), payload)
    : sendMessage(env, message.chat.id, fallbackLines.join("\n"), payload);
}

async function handleAuthorFollowCallback(env, query, parsed) {
  const message = query.message;
  const answer = (text) => telegram(env, "answerCallbackQuery", {
    callback_query_id: query.id,
    ...(text ? { text } : {}),
  }).catch(() => {});
  await refreshRuntimeSettings(env).catch(() => {});
  if (!isChannelDirectMessage(message) || !query.from?.id || query.from.is_bot) {
    await answer("ဒီခလုတ်ကို Channel Direct Message မှာပဲ သုံးနိုင်ပါတယ်ရှင်။");
    return null;
  }
  if (await isBotUserBlocked(env, query.from)) {
    await answer();
    return null;
  }
  if (!channelMenuEnabled(env) || !authorFollowEnabled(env)) {
    await answer("စာရေးဆရာ စောင့်ကြည့်စနစ်ကို ခဏ ပိတ်ထားပါတယ်ရှင်။");
    return null;
  }
  const userId = String(query.from.id);
  const editId = message.message_id;
  if (parsed.kind === "list") {
    await answer();
    return sendAuthorFollowList(env, message, userId, parsed.page, editId).catch(() => null);
  }
  if (parsed.kind === "remove") {
    await env.DB.prepare("DELETE FROM author_follows WHERE id=? AND user_id=?")
      .bind(parsed.followId, userId).run();
    await answer("စောင့်ကြည့်တာ ဖြုတ်လိုက်ပါပြီရှင်");
    return sendAuthorFollowList(env, message, userId, parsed.page, editId).catch(() => null);
  }
  if (parsed.kind === "toggle") {
    const book = await env.DB.prepare("SELECT id,author,title FROM books WHERE id=?").bind(parsed.bookId).first();
    if (!book || !String(book.author || "").trim()) {
      await answer("ဒီစာရေးဆရာကို catalog ထဲမှာ မတွေ့တော့ပါဘူးရှင်။");
      return null;
    }
    const candidateKeys = await authorCandidateKeys(env, book.author);
    const existing = await authorFollowRows(env, userId, candidateKeys);
    if (existing.length) {
      await env.DB.prepare(
        `DELETE FROM author_follows WHERE user_id=? AND author_key IN (${candidateKeys.map(() => "?").join(",")})`
      ).bind(userId, ...candidateKeys).run();
      await answer(`🔕 ${book.author} စောင့်ကြည့်တာ ဖြုတ်လိုက်ပါပြီရှင်`);
    } else {
      const countRow = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM author_follows WHERE user_id=?"
      ).bind(userId).first();
      if (!authorFollowCapDecision({ count: Number(countRow?.n || 0) }).allowed) {
        await answer("စောင့်ကြည့်ထားတာ အဦး ၅၀ ပြည့်နေပါပြီရှင်။ Menu > 👤 စောင့်ကြည့်ထားတဲ့ စာရေးဆရာများ ကနေ မလိုတာတွေ ဖြုတ်ပြီးမှ ထပ်စောင့်ကြည့်ပေးပါနော်။");
        return null;
      }
      const topicId = directMessageExtra(message).direct_messages_topic_id ?? null;
      await env.DB.prepare(
        `INSERT INTO author_follows(user_id,author_key,author_display,chat_id,topic_id,created_at)
         VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,author_key) DO NOTHING`
      ).bind(userId, normalize(book.author), String(book.author).trim(),
        String(message.chat.id), topicId, Math.floor(Date.now() / 1000)).run();
      await answer(`🔔 ${book.author} စာအုပ်အသစ် ရရင် အကြောင်းကြားပါမယ်ရှင်`);
    }
    // Re-render the same page in place so the label flips; edit failure
    // sends nothing new (a re-tap simply toggles again, never duplicates).
    if (parsed.context === "a") {
      return catalogPage(env, message.chat.id, "authors", parsed.contextValue || 0, {}, editId, "channel_dm", userId)
        .catch(() => null);
    }
    if (parsed.context === "q" && parsed.contextToken) {
      const cached = searchSessionCache.get(parsed.contextToken);
      const session = cached ? { query: cached } : await env.DB.prepare(
        "SELECT query FROM search_sessions WHERE token=? AND created_at>=?"
      ).bind(parsed.contextToken, Math.floor(Date.now() / 1000) - 86400).first().catch(() => null);
      if (!session) return null;
      let stored;
      try { stored = JSON.parse(String(session.query || "")); } catch { return null; }
      return sendSearchPage(env, message.chat.id, stored.query, parsed.contextValue || 0,
        directMessageExtra(message), Boolean(stored.exact), parsed.contextToken, editId,
        stored.mention || "", stored.introIndex ?? null,
        Array.isArray(stored.rows) ? stored.rows : null,
        stored.formatRequest || "", "channel_dm", userId).catch(() => null);
    }
    return null;
  }
  await answer();
  return null;
}

async function sendAuthorNewBookMessage(env, target, blocks, htmlText, link) {
  const extra = target.topic_id != null ? { direct_messages_topic_id: target.topic_id } : {};
  try {
    if (richSearchEnabled(env, "channel_dm")) {
      await sendRichMessage(env, target.chat_id, { blocks, is_rtl: false }, extra);
      return true;
    }
    throw new Error("rich_disabled");
  } catch (richError) {
    try {
      await sendMessage(env, target.chat_id, htmlText,
        { ...extra, ...(link ? { reply_markup: { inline_keyboard: [[{ text: "📖 ဖတ်ရန်", url: String(link) }]] } } : {}) });
      return true;
    } catch (error) {
      console.error("Author follow notification send failed", error?.message || "unknown error");
      return false;
    }
  }
}

// New books by followed authors -> Channel DM only, exact author/alias
// match, claim-first dedupe per user+book. Bulk imports: at most 5
// individual messages per user per run, extras as one summary message.
async function notifyAuthorFollowersForRecords(env, records) {
  if (!authorFollowEnabled(env)) return 0;
  const now = Math.floor(Date.now() / 1000);
  const matches = [];
  for (const book of records || []) {
    if (!book?.title || !book?.author || isReviewRecord(book)) continue;
    if (matches.length >= AUTHOR_NOTIFY_TOTAL_CAP) break;
    const candidateKeys = await authorCandidateKeys(env, book.author);
    if (!candidateKeys.length) continue;
    const bookKey = authorBookKey(normalize(book.title), normalize(book.author));
    if (!bookKey) continue;
    const follows = await env.DB.prepare(
      `SELECT user_id,author_key,author_display,chat_id,topic_id FROM author_follows
       WHERE author_key IN (${candidateKeys.map(() => "?").join(",")})`
    ).bind(...candidateKeys).all();
    for (const follow of follows.results || []) {
      if (!isAuthorFollowMatch(follow.author_key, candidateKeys)) continue;
      if (matches.length >= AUTHOR_NOTIFY_TOTAL_CAP) break;
      // Claim first so duplicate imports/edits can never notify twice.
      const claim = await env.DB.prepare(
        `INSERT INTO author_follow_notifications(user_id,book_key,author_key,notified_at)
         VALUES(?,?,?,?) ON CONFLICT(user_id,book_key) DO NOTHING`
      ).bind(String(follow.user_id), bookKey, String(follow.author_key), now).run();
      if (Number(claim?.meta?.changes || 0) !== 1) continue;
      matches.push({ ...follow, book_key: bookKey, book });
    }
  }
  let sent = 0;
  for (const plan of planAuthorNotifications(matches)) {
    for (const match of plan.individual) {
      const book = match.book;
      const authorName = String(book.author || match.author_display || "");
      const blocks = [
        { type: "heading", size: 2, text: `🎉 ${authorName} စာအုပ်အသစ် ရပါပြီရှင်` },
        { type: "paragraph", text: `📖 ${book.title} — ${authorName}${book.category ? `\n🏷️ ${book.category}` : ""}` },
      ];
      if (book.link) blocks.push({ type: "buttons", align: "left", buttons: [{ text: "📖 ဖတ်ရန်", url: String(book.link) }] });
      const htmlText = `🎉 <b>${escapeHtml(authorName)} စာအုပ်အသစ် ရပါပြီရှင်</b>\n\n📖 <b>${escapeHtml(book.title)}</b> — ${escapeHtml(authorName)}${book.category ? `\n🏷️ ${escapeHtml(book.category)}` : ""}`;
      const ok = await sendAuthorNewBookMessage(env, match, blocks, htmlText, book.link);
      if (ok) sent += 1;
      else {
        // Release the claim so a later import/edit can retry this user.
        await env.DB.prepare("DELETE FROM author_follow_notifications WHERE user_id=? AND book_key=?")
          .bind(String(match.user_id), match.book_key).run().catch(() => {});
      }
      await sleep(100);
    }
    if (plan.summary.length) {
      const target = plan.summary[0];
      const listed = plan.summary.slice(0, 10);
      const lines = listed.map((match) => `📖 ${match.book.title} — ${match.book.author}`);
      if (plan.summary.length > listed.length) lines.push(`နောက်ထပ် ${plan.summary.length - listed.length} အုပ် ရှိပါသေးတယ်ရှင်။`);
      const blocks = [
        { type: "heading", size: 2, text: "🎉 စောင့်ကြည့်ထားတဲ့ စာရေးဆရာများ စာအုပ်အသစ် ရပါပြီရှင်" },
        { type: "paragraph", text: lines.join("\n") },
      ];
      if (channelMenuEnabled(env)) {
        blocks.push({ type: "buttons", align: "center", buttons: [{ text: "🏠 Menu", callback_data: "menu:home" }] });
      }
      const htmlText = `🎉 <b>စောင့်ကြည့်ထားတဲ့ စာရေးဆရာများ စာအုပ်အသစ် ရပါပြီရှင်</b>\n\n${lines.map(escapeHtml).join("\n")}`;
      const ok = await sendAuthorNewBookMessage(env, target, blocks, htmlText, "");
      if (ok) sent += 1;
      else {
        for (const match of plan.summary) {
          await env.DB.prepare("DELETE FROM author_follow_notifications WHERE user_id=? AND book_key=?")
            .bind(String(match.user_id), match.book_key).run().catch(() => {});
        }
      }
      await sleep(100);
    }
  }
  return sent;
}

// Cron safety net: exact-match pending requests against the whole catalog.
// Covers failed notification sends and any import path that bypassed the
// immediate notification. Fuzzy/near matches are never auto-notified.
async function sweepMissingRequests(env) {
  if (!missingNotifyEnabled(env)) return 0;
  const pending = await env.DB.prepare(
    `SELECT id,query_key,query_text,user_id,chat_id,topic_id FROM missing_book_requests
     WHERE status='pending' ORDER BY last_requested_at LIMIT 200`
  ).all();
  const requests = pending.results || [];
  if (!requests.length) return 0;
  const bookRows = await env.DB.prepare(
    "SELECT author,title,category,link,normalized_title,normalized_author,is_review FROM books ORDER BY id DESC"
  ).all();
  const bookByKey = new Map();
  for (const book of bookRows.results || []) {
    if (isReviewRecord(book) || !book.title) continue;
    for (const key of await missingCandidateKeysForBook(env, book)) {
      if (!bookByKey.has(key)) bookByKey.set(key, book);
    }
  }
  let notified = 0;
  for (const row of requests) {
    const book = bookByKey.get(row.query_key);
    if (!book) continue;
    if (await notifyMissingRequest(env, row, book)) notified += 1;
    if (notified >= 50) break;
    await sleep(100);
  }
  return notified;
}

async function canUseMissingList(env, chat, from, senderChat = null) {
  const chatKind = chat?.is_direct_messages ? "channel_dm"
    : isGroupChat(chat) ? "group"
    : chat?.type === "private" ? "private" : "other";
  const isOwner = await isAdmin(env, from);
  let groupStatus = "";
  let anyConnectedGroupAdmin = false;
  if (!isOwner && chatKind === "group" && from?.id
      && !(senderChat?.id && String(senderChat.id) === String(chat.id))
      && String(from.id) !== "1087968824") {
    try {
      groupStatus = (await telegram(env, "getChatMember", { chat_id: chat.id, user_id: from.id })).result?.status || "";
    } catch (error) {
      console.log("Missing list group admin check failed", error?.message || "unknown error");
    }
  }
  if (!isOwner && chatKind === "private" && from?.id) {
    try {
      const groups = await env.DB.prepare(
        `SELECT chat_id FROM connected_chats WHERE chat_type IN ('group','supergroup')
         ORDER BY last_seen DESC LIMIT 20`
      ).all();
      const statuses = await Promise.all((groups.results || []).map(async (row) => {
        try {
          return (await telegram(env, "getChatMember", { chat_id: row.chat_id, user_id: from.id })).result?.status || "";
        } catch {
          return "";
        }
      }));
      anyConnectedGroupAdmin = statuses.some((status) => ["administrator", "creator"].includes(status));
    } catch (error) {
      console.log("Missing list connected group check failed", error?.message || "unknown error");
    }
  }
  return missingPermissionDecision({
    isOwner,
    chatKind,
    senderChatIsGroup: Boolean(senderChat?.id && String(senderChat.id) === String(chat?.id)),
    isAnonymousAdmin: String(from?.id || "") === "1087968824",
    groupStatus,
    anyConnectedGroupAdmin,
  });
}

function missingListCleanup(env, chat) {
  return isGroupChat(chat) ? { __deleteAfterSeconds: resultDeleteSeconds(env) } : {};
}


async function sendMissingList(env, chat, page = 0, editMessageId = null) {
  const cleanup = missingListCleanup(env, chat);
  const rows = await env.DB.prepare(
    `SELECT m.query_key,m.query_text,m.user_id,m.request_count,m.last_requested_at,
            COALESCE(NULLIF(m.username,''), k.username, '') AS username,
            COALESCE(NULLIF(m.first_name,''), k.first_name, '') AS first_name
     FROM missing_book_requests m
     LEFT JOIN known_users k ON CAST(k.user_id AS TEXT) = CAST(m.user_id AS TEXT)
     WHERE m.status='pending' ORDER BY m.last_requested_at DESC LIMIT 500`
  ).all();
  const groups = groupMissingRequests(rows.results || []);
  const chatType = isGroupChat(chat) ? chat.type : "private";
  if (!groups.length) {
    const blocks = [
      { type: "heading", size: 2, text: "📋 တောင်းထားတဲ့ စာအုပ်စာရင်း" },
      { type: "paragraph", text: "အခုလက်ရှိ မတွေ့သေးလို့ တောင်းထားတဲ့ စာအုပ် မရှိသေးပါဘူးရှင်။" },
    ];
    if (richSearchEnabled(env, chatType)) {
      try {
        return editMessageId
          ? await editRichMessage(env, chat.id, editMessageId, { blocks, is_rtl: false })
          : await sendRichMessage(env, chat.id, { blocks, is_rtl: false }, cleanup);
      } catch (error) {
        console.error("Rich missing list failed; using HTML fallback", error?.message || "unknown error");
      }
    }
    return editMessageId ? editMessage(env, chat.id, editMessageId, "📋 <b>တောင်းထားတဲ့ စာအုပ်စာရင်း</b>\n\nအခုလက်ရှိ မတွေ့သေးလို့ တောင်းထားတဲ့ စာအုပ် မရှိသေးပါဘူးရှင်။", cleanup) : sendMessage(env, chat.id, "📋 <b>တောင်းထားတဲ့ စာအုပ်စာရင်း</b>\n\nအခုလက်ရှိ မတွေ့သေးလို့ တောင်းထားတဲ့ စာအုပ် မရှိသေးပါဘူးရှင်။", cleanup);
  }
  const { page: safePage, pageCount, items } = paginate(groups, page, MISSING_LIST_PAGE_SIZE);
  const totalUsers = new Set((rows.results || []).map((row) => String(row.user_id))).size;
  const entries = [];
  for (const [index, group] of items.entries()) {
    const number = safePage * MISSING_LIST_PAGE_SIZE + index + 1;
    const lastDate = group.lastRequestedAt
      ? new Date(group.lastRequestedAt * 1000).toISOString().slice(0, 10) : "-";
    let nearText = "";
    try {
      const near = await findClosestBooks(env, group.queryText, 1, 0.78);
      if (near.length && normalize(near[0].title) !== group.queryKey) {
        nearText = `\n⚠️ အနီးစပ်ဆုံး catalog စာအုပ်: ${near[0].title} — ${near[0].author || "စာရေးသူမသိ"} (အလိုအလျောက် အသိမပေးထားပါ)`;
      }
    } catch (error) {
      console.log("Missing list near-match check skipped", error?.message || "unknown error");
    }
    const token = await createMissingPrompt(env, group.queryText);
    const requesterText = formatMissingRequesters(group.requesters, 5);
    entries.push({
      label: `📋 ${group.queryText}`,
      sub: `👥 လူ ${group.distinctUsers} ယောက် · 🔔 ${group.totalRequests} ကြိမ် · နောက်ဆုံး ${lastDate}${requesterText ? `\n👤 တောင်းသူ: ${requesterText}` : ""}${nearText}`,
      actionIcon: "🗑️", actionCallback: `miss:dismiss:${token}`,
    });
  }
  const start = safePage * MISSING_LIST_PAGE_SIZE + 1;
  const sub = `စာအုပ်/နာမည် ${groups.length} မျိုး · တောင်းထားသူ လူ ${totalUsers} ယောက် · စာမျက်နှာ ${safePage + 1}/${pageCount}`;
  const blocks = [
    { type: "heading", size: 2, text: "📋 မတွေ့သေးလို့ တောင်းထားတဲ့ စာအုပ်များ" },
    { type: "paragraph", text: sub },
  ];
  const fallbackLines = [`📋 <b>မတွေ့သေးလို့ တောင်းထားတဲ့ စာအုပ်များ</b>`, sub];
  const fallbackButtons = [];
  pushRichItems(blocks, entries);
  fallbackLines.push(...htmlItemSubLines(entries.map((entry) => ({ ...entry, sub: escapeHtml(entry.sub) }))));
  fallbackButtons.push(...htmlItemRows(entries));
  const nav = navButtonsRow({
    prevCallback: safePage > 0 ? `miss:list:${safePage - 1}` : "",
    nextCallback: safePage < pageCount - 1 ? `miss:list:${safePage + 1}` : "",
  });
  pushRichRow(blocks, nav);
  if (nav.length) fallbackButtons.push(nav);
  if (richSearchEnabled(env, chatType)) {
    try {
      return editMessageId
        ? await editRichMessage(env, chat.id, editMessageId, { blocks, is_rtl: false })
        : await sendRichMessage(env, chat.id, { blocks, is_rtl: false }, cleanup);
    } catch (error) {
      console.error("Rich missing list failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  const listPayload = { ...cleanup, reply_markup: { inline_keyboard: fallbackButtons } };
  return editMessageId
    ? editMessage(env, chat.id, editMessageId, fallbackLines.join("\n"), listPayload)
    : sendMessage(env, chat.id, fallbackLines.join("\n"), listPayload);
}

async function handleMissingListCommand(env, message) {
  const cleanup = { ...missingListCleanup(env, message.chat), ...directMessageExtra(message) };
  if (isChannelDirectMessage(message)) {
    return sendMessage(env, message.chat.id,
      "တောင်းထားတဲ့ စာအုပ်စာရင်းကို group ထဲမှာဖြစ်စေ Bot DM မှာဖြစ်စေ Bot owner / group admin ကပဲ စစ်နိုင်ပါတယ်ရှင်။",
      cleanup);
  }
  if (!(await canUseMissingList(env, message.chat, message.from, message.sender_chat))) {
    return sendMessage(env, message.chat.id,
      "ဒီ command ကို Bot owner သို့မဟုတ် group admin ကပဲ သုံးနိုင်ပါတယ်ရှင်။",
      cleanup);
  }
  const pageArg = Number(String(message.text || "").trim().split(/\s+/)[1] || 1);
  return sendMissingList(env, message.chat, Number.isInteger(pageArg) && pageArg > 0 ? pageArg - 1 : 0);
}

async function handleMyRequestsCommand(env, message, editMessageId = null, page = 0) {
  const cleanup = { ...missingListCleanup(env, message.chat), ...directMessageExtra(message) };
  if (!isChannelDirectMessage(message)) {
    const blocks = [
      { type: "heading", size: 2, text: "🔔 တောင်းထားတဲ့ စာအုပ်များ" },
      { type: "paragraph", text: "တောင်းထားတာတွေကို Channel Direct Message မှာပဲ ကြည့်ပြီး ပယ်ဖျက်နိုင်ပါတယ်ရှင်။" },
      { type: "buttons", align: "center", buttons: [{ text: "📣 Channel DM သို့ သွားရန်", url: CHANNEL_DM_URL }] },
    ];
    const chatType = isGroupMessage(message) ? message.chat.type : "private";
    if (richSearchEnabled(env, chatType)) {
      try {
        return await sendRichMessage(env, message.chat.id, { blocks, is_rtl: false }, cleanup);
      } catch (error) {
        console.error("Rich myrequests guide failed; using HTML fallback", error?.message || "unknown error");
      }
    }
    return sendMessage(env, message.chat.id,
      `🔔 တောင်းထားတာတွေကို Channel Direct Message မှာပဲ ကြည့်ပြီး ပယ်ဖျက်နိုင်ပါတယ်ရှင်။ ${CHANNEL_DM_URL}`,
      cleanup);
  }
  const rows = await env.DB.prepare(
    `SELECT id,query_text,last_requested_at FROM missing_book_requests
     WHERE user_id=? AND status='pending' ORDER BY last_requested_at DESC`
  ).bind(String(message.from.id)).all();
  const allRequests = rows.results || [];
  // 5 per page like shelf/popular so the card never gets very long.
  const { page: safePage, pageCount, items: requests } = shelfPage(allRequests, page, 5);
  const start = safePage * 5 + 1;
  const blocks = [{ type: "heading", size: 2, text: "🔔 တောင်းထားတဲ့ စာအုပ်များ" }];
  const fallbackLines = ["🔔 <b>တောင်းထားတဲ့ စာအုပ်များ</b>"];
  const fallbackButtons = [];
  if (!allRequests.length) {
    blocks.push({ type: "paragraph", text: "အခုလက်ရှိ တောင်းထားတဲ့ စာအုပ် မရှိသေးပါဘူးရှင်။ စာအုပ်နာမည် ရှာလို့ မတွေ့ရင် “🔔 ရလာရင် အကြောင်းကြားပါ” ခလုတ်နဲ့ တောင်းထားနိုင်ပါတယ်။" });
    fallbackLines.push("\nအခုလက်ရှိ တောင်းထားတဲ့ စာအုပ် မရှိသေးပါဘူးရှင်။");
  } else {
    const sub = `စာအုပ် ${allRequests.length} အုပ် · စာမျက်နှာ ${safePage + 1}/${pageCount}`;
    blocks.push({ type: "paragraph", text: sub });
    fallbackLines.push(sub);
    const listItems = requests.map((row) => ({
      label: `🔔 ${row.query_text}`,
      actionIcon: "❌", actionCallback: `miss:cancel:${row.id}:list${safePage}`,
    }));
    pushRichItems(blocks, listItems);
    fallbackButtons.push(...htmlItemRows(listItems));
  }
  const nav = navButtonsRow({
    prevCallback: safePage > 0 ? `menu:requests:${safePage - 1}` : "",
    nextCallback: safePage < pageCount - 1 ? `menu:requests:${safePage + 1}` : "",
    homeCallback: channelMenuEnabled(env) ? "menu:home" : "",
  });
  pushRichRow(blocks, nav);
  if (nav.length) fallbackButtons.push(nav);
  if (richSearchEnabled(env, "channel_dm")) {
    try {
      return editMessageId
        ? await editRichMessage(env, message.chat.id, editMessageId, { blocks, is_rtl: false })
        : await sendRichMessage(env, message.chat.id, { blocks, is_rtl: false }, cleanup);
    } catch (error) {
      console.error("Rich myrequests failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  const myReqPayload = {
    ...cleanup,
    ...(fallbackButtons.length ? { reply_markup: { inline_keyboard: fallbackButtons } } : {}),
  };
  return editMessageId
    ? editMessage(env, message.chat.id, editMessageId, fallbackLines.join("\n"), myReqPayload)
    : sendMessage(env, message.chat.id, fallbackLines.join("\n"), myReqPayload);
}

function channelMenuEnabled(env) {
  return runtimeSetting(env, "channel_menu", settingDefault(env, "CHANNEL_MENU_ENABLED"));
}

function channelMenuButtons(env) {
  const buttons = [
    { text: "🎲 စာအုပ်အမှတ်မထင် ရွေးပေးပါ", callback_data: "menu:random" },
    { text: "❤️ ကျွန်တော့်စာအုပ်စင်", callback_data: "menu:shelf:0" },
    { text: "🔥 လူကြိုက်များစာအုပ်များ", callback_data: "menu:popular" },
    { text: "🔔 တောင်းထားတဲ့စာအုပ်များ", callback_data: "menu:requests" },
  ];
  if (!env || authorFollowEnabled(env)) {
    buttons.push({ text: "👤 စောင့်ကြည့်ထားတဲ့ စာရေးဆရာများ", callback_data: "menu:authors" });
  }
  buttons.push({ text: "📱 App အသုံးပြုနည်း", callback_data: "menu:apphelp" });
  return buttons;
}

function menuHomeButton() {
  return { text: "🏠 Menu", callback_data: "menu:home" };
}

async function sendChannelMenu(env, message, editMessageId = null) {
  const extra = directMessageExtra(message);
  const blocks = [
    { type: "heading", size: 2, text: "မင်္ဂလာပါရှင် 🙏" },
    { type: "paragraph", text: "စာအုပ်နာမည် ဒါမှမဟုတ် စာရေးသူနာမည် ရိုက်ပို့ပြီး ရှာနိုင်ပါတယ်ရှင်။ ဒါမှမဟုတ် အောက်က ခလုတ်တွေ နှိပ်ပါနော်။" },
    ...channelMenuButtons(env).map((button) => ({ type: "buttons", align: "center", buttons: [button] })),
  ];
  if (richSearchEnabled(env, "channel_dm")) {
    try {
      return editMessageId
        ? await editRichMessage(env, message.chat.id, editMessageId, { blocks, is_rtl: false })
        : await sendRichMessage(env, message.chat.id, { blocks, is_rtl: false }, extra);
    } catch (error) {
      console.error("Rich channel menu failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  const text = "<b>မင်္ဂလာပါရှင် 🙏</b>\n\nစာအုပ်နာမည် ဒါမှမဟုတ် စာရေးသူနာမည် ရိုက်ပို့ပြီး ရှာနိုင်ပါတယ်ရှင်။ ဒါမှမဟုတ် အောက်က ခလုတ်တွေ နှိပ်ပါနော်။";
  const payload = { ...extra, reply_markup: { inline_keyboard: channelMenuButtons(env).map((button) => [button]) } };
  return editMessageId
    ? editMessage(env, message.chat.id, editMessageId, text, payload)
    : sendMessage(env, message.chat.id, text, payload);
}

// English-only search guidance (approved mockup): Rich card, HTML
// fallback when Rich is off/fails. Menu button only in Channel DM and
// only while the channel menu is enabled (its callback refuses otherwise).
async function sendEnglishQueryGuidance(env, message, cleanup = {}) {
  const channelDm = isChannelDirectMessage(message);
  const showMenu = channelDm && channelMenuEnabled(env);
  const blocks = [
    { type: "heading", size: 2, text: ENGLISH_QUERY_GUIDANCE.heading },
    { type: "paragraph", text: ENGLISH_QUERY_GUIDANCE.body },
    { type: "paragraph", text: ENGLISH_QUERY_GUIDANCE.example },
  ];
  if (showMenu) {
    blocks.push({ type: "buttons", align: "center", buttons: [{ text: ENGLISH_QUERY_GUIDANCE.menuButton, callback_data: "menu:home" }] });
  }
  if (richSearchEnabled(env, channelDm ? "channel_dm" : "private")) {
    try {
      return await sendRichMessage(env, message.chat.id, { blocks, is_rtl: false }, cleanup);
    } catch (error) {
      console.error("Rich English-query guidance failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  const text = `<b>${ENGLISH_QUERY_GUIDANCE.heading}</b>\n\n${ENGLISH_QUERY_GUIDANCE.body}\n${ENGLISH_QUERY_GUIDANCE.example}`;
  const payload = {
    ...cleanup,
    ...(showMenu ? { reply_markup: { inline_keyboard: [[{ text: ENGLISH_QUERY_GUIDANCE.menuButton, callback_data: "menu:home" }]] } } : {}),
  };
  return sendMessage(env, message.chat.id, text, payload);
}

// WoW Reader app-usage answer. Intent-matched (appHelp.js) because users
// ask in many phrasings substring FAQ cannot catch. Always on like FAQ;
// only the Channel DM menu button follows the channel_menu toggle.
// Detail buttons edit the same message in place, never a duplicate.
async function sendAppHelp(env, message, view = "main", editMessageId = null, cleanup = {}) {
  const channelDm = isChannelDirectMessage(message);
  const chatType = channelDm ? "channel_dm" : (message.chat?.type || "private");
  const content = appHelpContent(view, { channelDm });
  const extra = { ...directMessageExtra(message), ...cleanup };
  const blocks = [
    { type: "heading", size: 2, text: content.heading },
    ...content.paragraphs.map((text) => ({ type: "paragraph", text })),
    ...content.buttons.map((button) => ({ type: "buttons", align: "center", buttons: [button] })),
  ];
  if (richSearchEnabled(env, chatType)) {
    try {
      return editMessageId
        ? await editRichMessage(env, message.chat.id, editMessageId, { blocks, is_rtl: false })
        : await sendRichMessage(env, message.chat.id, { blocks, is_rtl: false }, extra);
    } catch (error) {
      console.error("Rich app help failed; using HTML fallback", error?.message || "unknown error");
      if (editMessageId) return null;
    }
  }
  const text = `<b>${escapeHtml(content.heading)}</b>\n\n${content.paragraphs.map(escapeHtml).join("\n\n")}`;
  const payload = { ...extra, reply_markup: { inline_keyboard: content.buttons.map((button) => [button]) } };
  return editMessageId
    ? editMessage(env, message.chat.id, editMessageId, text, payload).catch(() => null)
    : sendMessage(env, message.chat.id, text, payload);
}

async function handleAppHelpCallback(env, query, parsed) {
  const message = query.message;
  const answer = (text) => telegram(env, "answerCallbackQuery", {
    callback_query_id: query.id,
    ...(text ? { text } : {}),
  }).catch(() => {});
  await refreshRuntimeSettings(env).catch(() => {});
  const channelDm = isChannelDirectMessage(message);
  const allowedChat = channelDm || ["private", "group", "supergroup"].includes(message.chat?.type);
  if (!allowedChat || !query.from?.id || query.from.is_bot) {
    await answer();
    return null;
  }
  // The menu button lives behind the channel_menu toggle; the typed
  // intent answer and its detail buttons stay available like FAQ.
  if (String(query.data || "") === "menu:apphelp" && !channelMenuEnabled(env)) {
    await answer("ဒီ feature ကို ခဏ ပိတ်ထားပါတယ်ရှင်။");
    return null;
  }
  if (await isBotUserBlocked(env, query.from)) {
    await answer();
    return null;
  }
  await answer();
  return sendAppHelp(env, message, parsed.view, message.message_id).catch(() => null);
}

async function savedBookIds(env, userId, bookIds) {
  const ids = [...new Set((bookIds || []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  if (!userId || !ids.length || !channelMenuEnabled(env)) return new Set();
  try {
    const rows = await env.DB.prepare(
      `SELECT book_id FROM user_book_shelf WHERE user_id=? AND book_id IN (${ids.map(() => "?").join(",")})`
    ).bind(String(userId), ...ids).all();
    return new Set((rows.results || []).map((row) => Number(row.book_id)));
  } catch (error) {
    console.log("Shelf lookup skipped", error?.message || "unknown error");
    return new Set();
  }
}

function shelfToggleButton(book, saved, context = "") {
  if (!book?.id) return null;
  return {
    text: saveToggleLabel(saved),
    callback_data: `shelf:toggle:${book.id}${context ? `:${context}` : ""}`,
  };
}

async function sendRandomBook(env, message, userId, lastBookId = null, editMessageId = null, fixedBookId = null) {
  const extra = directMessageExtra(message);
  const book = fixedBookId
    ? await env.DB.prepare("SELECT id,author,title,category,link FROM books WHERE id=?").bind(fixedBookId).first()
    : await env.DB.prepare(
      `SELECT id,author,title,category,link FROM books
       WHERE TRIM(title)<>'' AND TRIM(link)<>'' AND COALESCE(is_review,0)=0 AND id<>?
       ORDER BY RANDOM() LIMIT 1`
    ).bind(Number(lastBookId) || 0).first();
  if (!book) {
    const blocks = [
      { type: "heading", size: 2, text: "🎲 စာအုပ်အမှတ်မထင်" },
      { type: "paragraph", text: "အခုလက်ရှိ ရွေးပေးစရာ စာအုပ် မရှိသေးပါဘူးရှင်။" },
      { type: "buttons", align: "center", buttons: [{ text: "🏠 Menu ပြန်သွားမယ်", callback_data: "menu:home" }] },
    ];
    if (richSearchEnabled(env, "channel_dm")) {
      try {
        return editMessageId
          ? await editRichMessage(env, message.chat.id, editMessageId, { blocks, is_rtl: false })
          : await sendRichMessage(env, message.chat.id, { blocks, is_rtl: false }, extra);
      } catch (error) {
        console.error("Rich random empty failed; using HTML fallback", error?.message || "unknown error");
      }
    }
    return editMessageId ? editMessage(env, message.chat.id, editMessageId, "🎲 အခုလက်ရှိ ရွေးပေးစရာ စာအုပ် မရှိသေးပါဘူးရှင်။", { reply_markup: { inline_keyboard: [[{ text: "🏠 Menu ပြန်သွားမယ်", callback_data: "menu:home" }]] } }) : sendMessage(env, message.chat.id, "🎲 အခုလက်ရှိ ရွေးပေးစရာ စာအုပ် မရှိသေးပါဘူးရှင်။", extra);
  }
  const saved = (await savedBookIds(env, userId, [book.id])).has(Number(book.id));
  const toggle = shelfToggleButton(book, saved, `r${book.id}`);
  const blocks = [
    { type: "heading", size: 2, text: "🎲 ဒီစာအုပ်လေး ဖတ်ကြည့်ပါရှင်" },
    { type: "paragraph", text: `${book.title}${book.author ? ` — ${book.author}` : ""}${book.category ? `\n🏷️ ${book.category}` : ""}` },
  ];
  if (book.link) blocks.push({ type: "buttons", align: "left", buttons: [{ text: `📖 ${String(book.title).slice(0, 58)}`, url: String(book.link) }] });
  if (toggle) blocks.push({ type: "buttons", align: "center", buttons: [toggle] });
  blocks.push({ type: "buttons", align: "center", buttons: [
    { text: "🎲 နောက်တစ်အုပ်", callback_data: `menu:random:${book.id}` },
    menuHomeButton(),
  ] });
  if (richSearchEnabled(env, "channel_dm")) {
    try {
      return editMessageId
        ? await editRichMessage(env, message.chat.id, editMessageId, { blocks, is_rtl: false })
        : await sendRichMessage(env, message.chat.id, { blocks, is_rtl: false }, extra);
    } catch (error) {
      console.error("Rich random book failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  const buttons = [];
  if (book.link) buttons.push([{ text: `📖 ${String(book.title).slice(0, 58)}`, url: String(book.link) }]);
  if (toggle) buttons.push([toggle]);
  buttons.push([{ text: "🎲 နောက်တစ်အုပ်", callback_data: `menu:random:${book.id}` }, menuHomeButton()]);
  const text = `🎲 <b>ဒီစာအုပ်လေး ဖတ်ကြည့်ပါရှင်</b>\n\n<b>${escapeHtml(book.title)}</b>${book.author ? ` — ${escapeHtml(book.author)}` : ""}${book.category ? `\n🏷️ ${escapeHtml(book.category)}` : ""}`;
  const payload = { ...extra, reply_markup: { inline_keyboard: buttons } };
  return editMessageId
    ? editMessage(env, message.chat.id, editMessageId, text, payload)
    : sendMessage(env, message.chat.id, text, payload);
}


async function sendShelfList(env, message, userId, page = 0, editMessageId = null) {
  const extra = directMessageExtra(message);
  const rows = await env.DB.prepare(
    `SELECT b.id,b.author,b.title,b.category,b.link
     FROM user_book_shelf s JOIN books b ON b.id=s.book_id
     WHERE s.user_id=? AND TRIM(b.title)<>''
     ORDER BY s.created_at DESC, s.book_id DESC`
  ).bind(String(userId)).all();
  const { page: safePage, pageCount, total, items } = shelfPage(rows.results || [], page, 5);
  const start = safePage * 5 + 1;
  const blocks = [{ type: "heading", size: 2, text: `❤️ ကျွန်တော့်စာအုပ်စင် (${total} အုပ်)` }];
  const fallbackLines = [`❤️ <b>ကျွန်တော့်စာအုပ်စင် (${total} အုပ်)</b>`];
  const fallbackButtons = [];
  if (!total) {
    blocks.push({ type: "paragraph", text: "စာအုပ်စင်ထဲမှာ သိမ်းထားတဲ့ စာအုပ် မရှိသေးပါဘူးရှင်။ စာအုပ်ရှာတွေ့တဲ့အခါ “❤️ သိမ်းထားမယ်” ခလုတ်နဲ့ သိမ်းထားနိုင်ပါတယ်။" });
    fallbackLines.push("\nစာအုပ်စင်ထဲမှာ သိမ်းထားတဲ့ စာအုပ် မရှိသေးပါဘူးရှင်။");
    const randomButton = { text: "🎲 စာအုပ်အမှတ်မထင် ရွေးပေးပါ", callback_data: "menu:random" };
    blocks.push({ type: "buttons", align: "center", buttons: [randomButton] });
    fallbackButtons.push([randomButton]);
  } else {
    const sub = `စာမျက်နှာ ${safePage + 1}/${pageCount}`;
    blocks.push({ type: "paragraph", text: sub });
    fallbackLines.push(sub);
    const listItems = items.map((book) => ({
      label: `📖 ${bookListLabel(book)}`, url: book.link || "",
      actionIcon: "🗑️", actionCallback: `shelf:remove:${book.id}:${safePage}`,
    }));
    pushRichItems(blocks, listItems);
    fallbackButtons.push(...htmlItemRows(listItems));
  }
  const nav = navButtonsRow({
    prevCallback: safePage > 0 ? `menu:shelf:${safePage - 1}` : "",
    nextCallback: safePage < pageCount - 1 ? `menu:shelf:${safePage + 1}` : "",
    homeCallback: "menu:home",
  });
  pushRichRow(blocks, nav);
  fallbackButtons.push(nav);
  if (richSearchEnabled(env, "channel_dm")) {
    try {
      return editMessageId
        ? await editRichMessage(env, message.chat.id, editMessageId, { blocks, is_rtl: false })
        : await sendRichMessage(env, message.chat.id, { blocks, is_rtl: false }, extra);
    } catch (error) {
      console.error("Rich shelf list failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  const payload = { ...extra, reply_markup: { inline_keyboard: fallbackButtons } };
  return editMessageId
    ? editMessage(env, message.chat.id, editMessageId, fallbackLines.join("\n"), payload)
    : sendMessage(env, message.chat.id, fallbackLines.join("\n"), payload);
}

function popularTabButtons() {
  return [
    { text: "🔥 ရှာအများဆုံး", callback_data: "menu:popular:s:0" },
    { text: "❤️ လူကြိုက်အများဆုံး", callback_data: "menu:popular:h:0" },
  ];
}


async function sendPopularBooks(env, message, userId, editMessageId = null, page = 0, tab = "search") {
  const extra = directMessageExtra(message);
  const hearts = tab === "hearts";
  let allPopular;
  if (hearts) {
    const rows = await env.DB.prepare(
      `SELECT b.id,b.author,b.title,b.category,b.link,
              COUNT(DISTINCT s.user_id) AS save_users,
              MAX(s.created_at) AS latest_saved_at
       FROM user_book_shelf s JOIN books b ON b.id=s.book_id
       WHERE TRIM(b.title)<>'' AND TRIM(b.link)<>'' AND COALESCE(b.is_review,0)=0
       GROUP BY b.id,b.author,b.title,b.category,b.link
       HAVING COUNT(DISTINCT s.user_id) >= 3
       ORDER BY save_users DESC,latest_saved_at DESC LIMIT 10`
    ).all();
    allPopular = rankHeartBooks(rows.results || []);
  } else {
    // Extra candidates, then merge variants resolving to the same book so
    // one book never appears twice (see popularDedupe.js).
    const rows = await env.DB.prepare(
      `SELECT s.search_key,s.query_text,s.total_searches,s.last_searched_at,
              COUNT(DISTINCT u.user_id) AS unique_users,GROUP_CONCAT(u.user_id) AS user_ids
       FROM popular_searches s
       LEFT JOIN popular_search_users u ON u.scope=s.scope AND u.search_key=s.search_key
       WHERE s.scope='channel_dm'
       GROUP BY s.scope,s.search_key,s.query_text,s.total_searches,s.last_searched_at
       HAVING COUNT(DISTINCT u.user_id) >= 5
       ORDER BY s.total_searches DESC,unique_users DESC,s.last_searched_at DESC LIMIT 50`
    ).all();
    const candidates = [];
    for (const row of rows.results || []) {
      const found = await searchBooks(env, row.query_text);
      candidates.push({ ...row, book: found.find((book) => book.title && book.link) || null });
    }
    allPopular = mergePopularRows(candidates, normalize, 10);
  }
  // 5 per page (top 10 total = 2 pages) so the card stays short.
  const { page: safePage, pageCount, items: popular } = shelfPage(allPopular, page, 5);
  const start = safePage * 5 + 1;
  const heading = hearts ? "❤️ လူကြိုက်အများဆုံး စာအုပ်များ" : "🔥 လူကြိုက်များစာအုပ်များ";
  const blocks = [
    { type: "heading", size: 2, text: heading },
    { type: "buttons", align: "center", buttons: popularTabButtons() },
  ];
  const fallbackLines = [hearts ? "❤️ <b>လူကြိုက်အများဆုံး စာအုပ်များ</b>" : "🔥 <b>လူကြိုက်များစာအုပ်များ</b>"];
  const fallbackButtons = [popularTabButtons()];
  if (!allPopular.length) {
    const emptyText = hearts
      ? "လူ ၃ ယောက်နဲ့အထက် သိမ်းထားတဲ့ စာအုပ် မရှိသေးပါဘူးရှင်။ သိမ်းထားတာ နည်းသေးပါတယ်။"
      : "အနည်းဆုံး လူ ၅ ယောက်က ရှာထားတဲ့ လူကြိုက်များစာအုပ် မရှိသေးပါဘူးရှင်။";
    blocks.push({ type: "paragraph", text: emptyText });
    fallbackLines.push(`\n${emptyText}`);
    const randomButton = { text: "🎲 စာအုပ်အမှတ်မထင် ရွေးပေးပါ", callback_data: "menu:random" };
    blocks.push({ type: "buttons", align: "center", buttons: [randomButton] });
    fallbackButtons.push([randomButton]);
  } else {
    const sub = `စာမျက်နှာ ${safePage + 1}/${pageCount}`;
    let books;
    if (hearts) {
      books = popular;
    } else {
      books = popular.map((row) => row.book || null);
    }
    const saved = await savedBookIds(env, userId, books.map((book) => book?.id));
    blocks.push({ type: "paragraph", text: sub });
    fallbackLines.push(sub);
    const listItems = popular.map((row, index) => {
      const book = books[index];
      return {
        label: `📖 ${book ? bookListLabel(book) : row.query_text}`,
        url: book?.link || "",
        sub: hearts
          ? `❤️ လူ ${Number(row.save_users || 0).toLocaleString()} ယောက် သိမ်းထားပါတယ်`
          : `👥 လူ ${Number(row.unique_users || 0).toLocaleString()} ယောက် · 🔎 ${Number(row.total_searches || 0).toLocaleString()} ကြိမ်`,
        ...(book?.id
          ? shelfItemAction(saved.has(Number(book.id)),
            `shelf:toggle:${book.id}:${hearts ? "h" : "p"}${safePage}`)
          : {}),
      };
    });
    pushRichItems(blocks, listItems);
    fallbackLines.push(...htmlItemSubLines(listItems.map((item) => ({ ...item, sub: escapeHtml(item.sub) }))));
    fallbackButtons.push(...htmlItemRows(listItems));
  }
  const tabKey = hearts ? "h" : "s";
  const nav = navButtonsRow({
    prevCallback: safePage > 0 ? `menu:popular:${tabKey}:${safePage - 1}` : "",
    nextCallback: safePage < pageCount - 1 ? `menu:popular:${tabKey}:${safePage + 1}` : "",
    homeCallback: "menu:home",
  });
  pushRichRow(blocks, nav);
  fallbackButtons.push(nav);
  if (richSearchEnabled(env, "channel_dm")) {
    try {
      return editMessageId
        ? await editRichMessage(env, message.chat.id, editMessageId, { blocks, is_rtl: false })
        : await sendRichMessage(env, message.chat.id, { blocks, is_rtl: false }, extra);
    } catch (error) {
      console.error("Rich popular books failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  const payload = { ...extra, reply_markup: { inline_keyboard: fallbackButtons } };
  return editMessageId
    ? editMessage(env, message.chat.id, editMessageId, fallbackLines.join("\n"), payload)
    : sendMessage(env, message.chat.id, fallbackLines.join("\n"), payload);
}

async function handleShelfMenuCallback(env, query, parsed) {
  const message = query.message;
  const answer = (text) => telegram(env, "answerCallbackQuery", {
    callback_query_id: query.id,
    ...(text ? { text } : {}),
  }).catch(() => {});
  await refreshRuntimeSettings(env).catch(() => {});
  if (!isChannelDirectMessage(message) || !query.from?.id || query.from.is_bot) {
    await answer("ဒီခလုတ်ကို Channel Direct Message မှာပဲ သုံးနိုင်ပါတယ်ရှင်။");
    return null;
  }
  if (await isBotUserBlocked(env, query.from)) {
    await answer();
    return null;
  }
  if (!channelMenuEnabled(env)) {
    await answer("ဒီ feature ကို ခဏ ပိတ်ထားပါတယ်ရှင်။");
    return null;
  }
  const userId = String(query.from.id);
  const editId = message.message_id;
  if (parsed.kind === "home") {
    await answer();
    return sendChannelMenu(env, message, editId).catch(() => null);
  }
  if (parsed.kind === "random") {
    await answer();
    return sendRandomBook(env, message, userId, parsed.lastBookId, editId)
      .catch(() => null);
  }
  if (parsed.kind === "shelf") {
    await answer();
    return sendShelfList(env, message, userId, parsed.page, editId)
      .catch(() => null);
  }
  if (parsed.kind === "popular") {
    await answer();
    return sendPopularBooks(env, message, userId, editId, parsed.page || 0, parsed.tab || "search")
      .catch(() => null);
  }
  if (parsed.kind === "requests") {
    await answer();
    return handleMyRequestsCommand(env, { ...message, from: query.from }, editId, parsed.page || 0).catch(() => null);
  }
  if (parsed.kind === "remove") {
    await env.DB.prepare("DELETE FROM user_book_shelf WHERE user_id=? AND book_id=?")
      .bind(userId, parsed.bookId).run();
    await answer("စင်ကနေ ဖယ်လိုက်ပါပြီရှင်");
    return sendShelfList(env, message, userId, parsed.page, editId)
      .catch(() => null);
  }
  if (parsed.kind === "toggle") {
    const book = await env.DB.prepare("SELECT id,title FROM books WHERE id=?").bind(parsed.bookId).first();
    if (!book || !String(book.title || "").trim()) {
      await answer("ဒီစာအုပ်က catalog ထဲမှာ မရှိတော့ပါဘူးရှင်။");
      return null;
    }
    const existing = await env.DB.prepare(
      "SELECT book_id FROM user_book_shelf WHERE user_id=? AND book_id=?"
    ).bind(userId, parsed.bookId).first();
    if (existing) {
      await env.DB.prepare("DELETE FROM user_book_shelf WHERE user_id=? AND book_id=?")
        .bind(userId, parsed.bookId).run();
      await answer("စင်ကနေ ဖယ်လိုက်ပါပြီရှင်");
    } else {
      const topicId = directMessageExtra(message).direct_messages_topic_id ?? null;
      await env.DB.prepare(
        `INSERT INTO user_book_shelf(user_id,book_id,chat_id,direct_messages_topic_id,created_at)
         VALUES(?,?,?,?,?) ON CONFLICT(user_id,book_id) DO NOTHING`
      ).bind(userId, parsed.bookId, String(message.chat.id), topicId, Math.floor(Date.now() / 1000)).run();
      await answer("❤️ စာအုပ်စင်ထဲ သိမ်းလိုက်ပါပြီရှင်");
    }
    // Re-render in place where the context is known (random / shelf);
    // from search results the toast confirms and the label refreshes on
    // the next search/page render.
    if (parsed.context === "r") {
      return sendRandomBook(env, message, userId, null, editId, parsed.contextValue || parsed.bookId)
        .catch(() => null);
    }
    if (parsed.context === "s") {
      return sendShelfList(env, message, userId, parsed.contextValue || 0, editId).catch(() => null);
    }
    if (parsed.context === "p") {
      return sendPopularBooks(env, message, userId, editId, parsed.contextValue || 0, "search").catch(() => null);
    }
    if (parsed.context === "h") {
      return sendPopularBooks(env, message, userId, editId, parsed.contextValue || 0, "hearts").catch(() => null);
    }
    if (parsed.context === "c") {
      return catalogPage(env, message.chat.id, "books", parsed.contextValue || 0, {}, editId, "channel_dm", userId)
        .catch(() => null);
    }
    if (parsed.context === "q" && parsed.contextToken) {
      const cached = searchSessionCache.get(parsed.contextToken);
      const session = cached ? { query: cached } : await env.DB.prepare(
        "SELECT query FROM search_sessions WHERE token=? AND created_at>=?"
      ).bind(parsed.contextToken, Math.floor(Date.now() / 1000) - 86400).first().catch(() => null);
      if (!session) return null;
      let stored;
      try { stored = JSON.parse(String(session.query || "")); } catch { return null; }
      return sendSearchPage(env, message.chat.id, stored.query, parsed.contextValue || 0,
        directMessageExtra(message), Boolean(stored.exact), parsed.contextToken, editId,
        stored.mention || "", stored.introIndex ?? null,
        Array.isArray(stored.rows) ? stored.rows : null,
        stored.formatRequest || "", "channel_dm", userId).catch(() => null);
    }
    return null;
  }
  await answer();
  return null;
}

async function handleInlineQuery(env, inlineQuery) {
  const inlineQueryId = String(inlineQuery?.id || "");
  if (!inlineQueryId) return;
  const query = String(inlineQuery.query || "").trim();
  if (normalize(query).length < 2) {
    return telegram(env, "answerInlineQuery", {
      inline_query_id: inlineQueryId,
      results: [],
      cache_time: 0,
      is_personal: true,
    });
  }

  try {
    const books = await searchBooks(env, query);
    const results = books.slice(0, BOOK_RESULTS_INLINE_LIMIT).map((book, index) => {
      const title = String(book.title || "စာအုပ်").trim();
      const author = String(book.author || "").trim();
      const result = {
        type: "article",
        id: String(index + 1),
        title: title.slice(0, 128),
        description: author.slice(0, 128) || "စာရေးသူမသိ",
        input_message_content: {
          message_text: `📖 <b>${escapeHtml(title)}</b>\n✍️ ${escapeHtml(author || "စာရေးသူမသိ")}${book.category ? `\n🏷️ ${escapeHtml(book.category)}` : ""}`,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        },
      };
      try {
        const url = new URL(String(book.link || ""));
        if (["http:", "https:"].includes(url.protocol)) {
          result.reply_markup = { inline_keyboard: [[{ text: "📥 စာအုပ်ဖွင့်ရန်", url: url.toString() }]] };
        }
      } catch {}
      return result;
    });
    return telegram(env, "answerInlineQuery", {
      inline_query_id: inlineQueryId,
      results,
      cache_time: results.length ? 30 : 0,
      is_personal: true,
    });
  } catch (error) {
    console.error("Inline search failed", error?.message || "unknown error");
    try {
      return await telegram(env, "answerInlineQuery", {
        inline_query_id: inlineQueryId,
        results: [],
        cache_time: 0,
        is_personal: true,
      });
    } catch (answerError) {
      console.error("Inline answer failed", answerError?.message || "unknown error");
    }
  }
}

async function searchExactBook(env, query) {
  query = capSearchQuery(query);
  const needle = normalize(query);
  if (!isMeaningfulQuery(needle)) return [];
  const categoryNeedle = categorySearchNeedle(query);
  await loadBookSearchEntries(env);
  const aliases = await loadAuthorAliasData(env);
  const queryGroup = aliases.byKey.get(needle)?.group_id || "";
  return bookSearchEntriesCache.filter((entry) => {
    if (entry.isReview) return false;
    const authorGroup = aliases.byKey.get(entry.author)?.group_id || "";
    return entry.author === needle || entry.authorCore === needle || entry.title === needle || entry.category === needle || (categoryNeedle && entry.category === categoryNeedle) || (queryGroup && authorGroup === queryGroup);
  }).map((entry) => entry.row);
}

function shouldUseSmartSearch(text, isGroup, botMentioned, replyTarget) {
  if (isGroup && !botMentioned && replyTarget?.from?.is_bot !== true) return false;
  return /စာအုပ်|စာရေးသူ|စာရေးတဲ့|review|အညွှန်း|epub|pdf|file|ဖိုင်|ရှိ|ရှာ|ဖတ်|ရေးတဲ့|ရေးသော|ဘယ်|လိုချင်|အကြောင်း|ပြောပြ|သမိုင်း|ဘဝ|about|who|what/iu.test(String(text || ""));
}

function shouldOfferGroupFuzzy(text, natural, botMentioned, replyTarget) {
  if (botMentioned || replyTarget?.from?.is_bot === true) return true;
  // A normal group message must not trigger search just because it contains
  // generic words such as "ရှိလား" or "စာအုပ်". Non-mentioned fuzzy search is
  // allowed only when extractNaturalSearchQuery identified a real query.
  return Boolean(natural?.query && natural.query.length >= 2);
}

async function interpretCatalogQuery(env, text) {
  if (!env.AI_API_KEY) return null;
  const endpoint = env.AI_API_URL || "https://api.openai.com/v1/chat/completions";
  const model = env.AI_MODEL || "gpt-4o-mini";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const requestBody = {
      model,
      temperature: 0,
      max_tokens: 180,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "You are a strict Telegram book assistant intent parser. Do not answer the user. Return JSON only with intent (books, reviews, info, none), query, author, title, confidence. Use books for availability/catalog/file searches, reviews for reviews or book recommendations already in the review source, info for questions asking to explain or tell about a book, author, or literature, and none for ordinary chat. Understand Burmese honorifics, polite endings, spacing, ebook/file wording, and phrases such as 'written by'. Remove words like book, ebook, file, review, please search, available, how many, tell me about. Never invent names." },
        { role: "user", content: String(text || "").slice(0, 500) },
      ],
    };
    let response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${env.AI_API_KEY}` },
      body: JSON.stringify(requestBody),
    });
    if (!response.ok) {
      delete requestBody.response_format;
      response = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${env.AI_API_KEY}` },
        body: JSON.stringify(requestBody),
      });
    }
    if (!response.ok) return null;
    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    const parsed = typeof content === "string" ? JSON.parse(content) : content;
    if (!parsed || !["books", "reviews", "info", "none"].includes(parsed.intent)) return null;
    return {
      intent: parsed.intent,
      query: String(parsed.query || "").trim().slice(0, 300),
      author: String(parsed.author || "").trim().slice(0, 150),
      title: String(parsed.title || "").trim().slice(0, 200),
      confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
    };
  } catch (error) {
    console.log("Smart search parser skipped", error?.name === "AbortError" ? "timeout" : (error?.message || "unknown error"));
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function trimSourceText(text, limit = 5000) {
  return String(text || "").replace(/\s+/g, " ").trim().slice(0, limit);
}

async function fetchSourceText(url, limit = 5000) {
  try {
    const response = await fetch(url, { headers: { accept: "text/html,application/json" } });
    if (!response.ok) return "";
    return trimSourceText(await response.text(), limit);
  } catch (error) {
    console.log("Source fetch skipped", error?.message || "unknown error");
    return "";
  }
}

async function gatherBookInfoSources(env, query) {
  const encoded = encodeURIComponent(query);
  const wikiMyUrl = `https://my.wikipedia.org/w/rest.php/v1/search/page?q=${encoded}&limit=3`;
  const wikiEnUrl = `https://en.wikipedia.org/w/rest.php/v1/search/page?q=${encoded}&limit=3`;
  const reviewPromise = localReviewMatches(env, query);
  const [wikiMy, wikiEn, goodreads, saveLibrary, reviews] = await Promise.all([
    fetchSourceText(wikiMyUrl, 4500),
    fetchSourceText(wikiEnUrl, 4500),
    fetchSourceText(`https://www.goodreads.com/search?q=${encoded}`, 5000),
    fetchSourceText("https://savethelibrarymyanmar.org/", 3500),
    reviewPromise,
  ]);
  const sources = [];
  if (wikiMy) sources.push({ name: "မြန်မာ Wikipedia", url: wikiMyUrl, text: wikiMy });
  if (wikiEn) sources.push({ name: "English Wikipedia", url: wikiEnUrl, text: wikiEn });
  if (goodreads) sources.push({ name: "Goodreads", url: `https://www.goodreads.com/search?q=${encoded}`, text: goodreads });
  if (saveLibrary) sources.push({ name: "Save the Library Myanmar", url: "https://savethelibrarymyanmar.org/", text: saveLibrary });
  for (const review of (reviews || []).slice(0, 3)) {
    sources.push({ name: "Whisper Of Words Review", url: review.link || REVIEW_SITE_BASE, text: `${review.title || ""} ${review.author || ""} ${review.body || ""}` });
  }
  return sources;
}

async function answerBookInfo(env, chatId, query, cleanup = {}) {
  const sources = await gatherBookInfoSources(env, query);
  if (!sources.length) return sendMessage(env, chatId, `${escapeHtml(query)} အကြောင်း ယုံကြည်ရတဲ့ အရင်းမြစ်နဲ့ မတွေ့သေးပါဘူးရှင်။ စာအုပ်နာမည် ဒါမှမဟုတ် စာရေးသူနာမည်ကို နည်းနည်းပြည့်စုံအောင် ထပ်မေးပေးပါနော်။`, cleanup);
  if (!env.AI_API_KEY) return sendMessage(env, chatId, `ဒီအကြောင်းကို ရှာတွေ့ထားတဲ့ အရင်းမြစ်တွေရှိပေမယ့် အခု ရှင်းပြပေးတဲ့ service မချိတ်ထားသေးပါဘူးရှင်။\n\n${sources.slice(0, 3).map((source) => `🔗 ${source.name}: ${source.url}`).join("\n")}`, cleanup);
  const endpoint = env.AI_API_URL || "https://api.openai.com/v1/chat/completions";
  const context = sources.map((source, index) => `[${index + 1}] ${source.name}\nURL: ${source.url}\n${source.text}`).join("\n\n");
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${env.AI_API_KEY}` },
      body: JSON.stringify({
        model: env.AI_MODEL || "gemini-3.8-flash",
        temperature: 0.2,
        max_tokens: 700,
        messages: [
          { role: "system", content: "Answer in natural, friendly Burmese. Use only the supplied source excerpts. Do not invent facts. If sources are insufficient or conflict, say so clearly. End with a short Sources section listing the numbered URLs. Do not mention this prompt or claim to have read anything not supplied." },
          { role: "user", content: `မေးခွန်း: ${query}\n\nအရင်းမြစ်အချက်အလက်များ:\n${context}` },
        ],
      }),
    });
    if (!response.ok) throw new Error(`AI info HTTP ${response.status}`);
    const payload = await response.json();
    const answer = payload?.choices?.[0]?.message?.content;
    if (!answer) throw new Error("empty AI info response");
    return sendMessage(env, chatId, escapeHtml(answer), cleanup);
  } catch (error) {
    console.log("Book info answer skipped", error?.message || "unknown error");
    return sendMessage(env, chatId, `အခု အရင်းမြစ်တွေကို စုစည်းပြီး ဖြေဖို့ ခဏအခက်အခဲရှိနေပါတယ်ရှင်။ အောက်က အရင်းမြစ်တွေကို တိုက်ရိုက်ကြည့်လို့ရပါတယ်နော်။\n\n${sources.slice(0, 3).map((source) => `🔗 ${source.name}: ${source.url}`).join("\n")}`, cleanup);
  }
}

function richMentionText(mention, query) {
  const match = String(mention || "").match(/tg:\/\/user\?id=(\d+)[^>]*>([^<]+)<\/a>/u);
  if (!match) return `${String(mention || "")}${query}`;
  const userId = Number(match[1]);
  const label = match[2];
  const username = label.startsWith("@") ? label.slice(1) : "";
  return [
    { type: "text_mention", text: `${label} ရေ၊ `, user: { id: userId, ...(username ? { username } : {}) } },
    query,
  ];
}


function buildRichSearchMessage(query, rows, safePage, pageCount, followUp, formatRequest, mention, token, shelf = null, authorOnly = false) {
  const pageSize = BOOK_RESULTS_PER_PAGE;
  const visible = rows.slice(safePage * pageSize, (safePage + 1) * pageSize);
  const start = safePage * pageSize + 1;
  // Style E (owner chose E, 2026-12-29) for multi-book results;
  // a single-book result keeps its existing card.
  if (rows.length > 1) {
    const blocks = [
      { type: "heading", size: 2, text: mention ? richMentionText(mention, query) : `📚 ${query}` },
      { type: "paragraph", text: `စာအုပ် ${rows.length} အုပ် · စာမျက်နှာ ${safePage + 1}/${pageCount}` },
    ];
    if (shelf?.followButton) {
      blocks.push({ type: "buttons", align: "center", buttons: [shelf.followButton] });
    }
    if (formatRequest === "pdf") blocks.push({ type: "paragraph", text: "PDF မဟုတ်ဘဲ EPUB format နဲ့ပဲ ရှိပါတယ်ရှင်။ အောက်က button ကနေ ဖွင့်ကြည့်လို့ရပါတယ်။" });
    pushRichItems(blocks, visible.map((row) => ({
      label: `📖 ${bookListLabel(row, { authorOnly })}`,
      url: row.link || "",
      ...(shelf && row.id
        ? shelfItemAction(shelf.savedIds.has(Number(row.id)),
          `shelf:toggle:${row.id}${shelf.token ? `:q${shelf.token}.${safePage}` : ""}`)
        : {}),
    })));
    pushRichRow(blocks, navButtonsRow({
      prevCallback: safePage > 0 ? `search:${token}:${safePage - 1}` : "",
      nextCallback: safePage < pageCount - 1 ? `search:${token}:${safePage + 1}` : "",
      homeCallback: shelf ? "menu:home" : "",
    }));
    return { blocks, is_rtl: false };
  }
  const blocks = [
    { type: "heading", size: 2, text: mention ? richMentionText(mention, query) : query },
    { type: "paragraph", text: followUp },
  ];
  if (formatRequest === "pdf") blocks.push({ type: "paragraph", text: "PDF မဟုတ်ဘဲ EPUB format နဲ့ပဲ ရှိပါတယ်ရှင်။ အောက်က button ကနေ ဖွင့်ကြည့်လို့ရပါတယ်။" });
  blocks.push({ type: "paragraph", text: `စာမျက်နှာ ${safePage + 1}/${pageCount}` });
  visible.forEach((row, index) => {
    const number = safePage * pageSize + index + 1;
    const title = String(row.title || "ခေါင်းစဉ်မရှိ");
    const author = String(row.author || "");
    const category = String(row.category || "");
    blocks.push({ type: "paragraph", text: `${number}. ${title}${author ? ` — ${author}` : ""}${category ? `\n🏷️ ${category}` : ""}` });
    if (row.link) blocks.push({ type: "buttons", align: "left", buttons: [{ text: `📖 ${`${number}. ${title}`.slice(0, 58)}`, url: String(row.link) }] });
    if (shelf && row.id) {
      const ctx = shelf.token ? `:q${shelf.token}.${safePage}` : "";
      blocks.push({ type: "buttons", align: "left", buttons: [{ text: saveToggleLabel(shelf.savedIds.has(Number(row.id))), callback_data: `shelf:toggle:${row.id}${ctx}` }] });
    }
  });
  if (shelf?.followButton) {
    blocks.push({ type: "buttons", align: "center", buttons: [shelf.followButton] });
  }
  if (pageCount > 1) {
    const buttons = [];
    if (safePage > 0) buttons.push({ text: "⬅️ နောက်ပြန်", callback_data: `search:${token}:${safePage - 1}` });
    if (safePage < pageCount - 1) buttons.push({ text: "ရှေ့ဆက် ➡️", callback_data: `search:${token}:${safePage + 1}` });
    if (buttons.length) blocks.push({ type: "buttons", align: "center", buttons });
  }
  if (shelf) {
    blocks.push({ type: "buttons", align: "center", buttons: [
      { text: "🎲 နောက်တစ်အုပ်", callback_data: "menu:random" },
      { text: "🏠 Menu", callback_data: "menu:home" },
    ] });
  }
  // Burmese is written left-to-right; enabling RTL makes Telegram align the
  // paragraphs to the right while leaving the rich buttons on the left.
  return { blocks, is_rtl: false };
}


function buildRichCatalogPage(kind, items, safePage, pageCount, pageSize, shelf = null) {
  const visible = items.slice(safePage * pageSize, (safePage + 1) * pageSize);
  const start = safePage * pageSize + 1;
  const blocks = [
    { type: "heading", size: 2, text: kind === "authors" ? `✍️ စာရေးသူစာရင်း (${items.length} ဦး)` : `📚 စာအုပ်စာရင်း (${items.length} အုပ်)` },
    { type: "paragraph", text: `စာမျက်နှာ ${safePage + 1}/${pageCount}` },
  ];
  if (kind === "authors") {
    pushRichItems(blocks, visible.map((row, index) => {
      const followButton = shelf?.followButtons?.get(index);
      const following = String(followButton?.text || "").startsWith("🔕");
      return {
        label: `👤 ${row.author || "စာရေးသူမသိ"} · ${row.count} အုပ်`,
        ...(followButton
          ? { actionIcon: following ? "🔕" : "🔔", actionCallback: followButton.callback_data }
          : {}),
      };
    }));
  } else {
    pushRichItems(blocks, visible.map((row) => ({
      label: `📖 ${bookListLabel(row)}`,
      url: row.link || "",
      ...(shelf && row.id
        ? shelfItemAction(shelf.savedIds.has(Number(row.id)),
          `shelf:toggle:${row.id}:c${safePage}`)
        : {}),
    })));
  }
  pushRichRow(blocks, navButtonsRow({
    prevCallback: safePage > 0 ? `catalog:${kind}:${safePage - 1}${shelf ? ":d" : ""}` : "",
    nextCallback: safePage < pageCount - 1 ? `catalog:${kind}:${safePage + 1}${shelf ? ":d" : ""}` : "",
    homeCallback: shelf ? "menu:home" : "",
  }));
  return { blocks, is_rtl: false };
}

async function sendSearchPage(env, chatId, query, page, cleanup = {}, exact = false, token = "", editMessageId = null, mention = "", introIndex = null, prefetchedRows = null, formatRequest = "", chatType = "private", userId = null) {
  let rows = prefetchedRows || (exact ? await searchExactBook(env, query) : await searchBooks(env, query));
  if (sessionRowsNeedRehydrate(rows)) {
    const entries = await loadBookSearchEntries(env);
    rows = rehydrateSessionRows(rows, new Map(entries.map((entry) => [Number(entry.row.id), entry.row])));
  }
  if (!rows.length) {
    const name = `<b>${escapeHtml(query)}</b>`;
    const fuzzy = await sendFuzzySuggestion(env, chatId, query, cleanup, mention, chatType);
    if (fuzzy) return fuzzy;
    const englishHint = chatType === "channel_dm" ? channelEnglishSearchHint(query, chatType) : "";
    return sendMissingNoResult(env, chatId, query, cleanup, mention, chatType, englishHint);
  }
  const pageSize = BOOK_RESULTS_PER_PAGE;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.max(0, Math.min(Number(page) || 0, pageCount - 1));
  const visible = rows.slice(safePage * pageSize, (safePage + 1) * pageSize);
  const intro = SEARCH_INTROS[(Number.isInteger(introIndex) ? introIndex : 0) % SEARCH_INTROS.length];
  const greeting = mention ? `${mention} ရေ၊ ` : "";
  const queryNorm = normalize(query);
  const authorOnly = rows.length > 0 && rows.every((row) => normalize(row.author) === queryNorm);
  const headline = authorOnly
    ? `📚 ${escapeHtml(query)} ရဲ့ စာအုပ် စုစုပေါင်း (${rows.length}) အုပ် ရှိပါတယ်ရှင်။`
    : `📚 ${escapeHtml(query)} နဲ့ ကိုက်ညီတဲ့ စာအုပ် (${rows.length}) အုပ် တွေ့ပါတယ်ရှင်။`;
  const followUp = authorOnly ? "ဘယ်စာအုပ်လေး လိုချင်လဲ ပြောပါနော်။ အောက်က စာရင်းထဲက ရွေးလို့ရပါတယ်ရှင်။" : intro;
  const shelf = chatType === "channel_dm" && userId && channelMenuEnabled(env)
    ? { savedIds: await savedBookIds(env, userId, visible.map((row) => row.id)), token }
    : null;
  if (shelf) {
    // Author Follow entry point: only when the author is certain — an
    // author search, a single-book result, or results by one author.
    const distinctAuthors = new Set(rows.map((row) => normalize(row.author)).filter(Boolean));
    const representative = (authorOnly || rows.length === 1 || distinctAuthors.size === 1)
      ? rows.find((row) => row.id && String(row.author || "").trim())
      : null;
    if (representative) {
      shelf.followButton = await authorFollowButton(env, userId, representative,
        token ? `q${token}.${safePage}` : "");
    }
  }
  const start = safePage * pageSize + 1;
  const lines = [];
  const buttons = [];
  if (rows.length > 1) {
    // Style E HTML fallback mirrors the Rich card.
    lines.push(`<b>${greeting}📚 ${escapeHtml(query)}</b>`);
    lines.push(`စာအုပ် ${rows.length} အုပ် · စာမျက်နှာ ${safePage + 1}/${pageCount}`);
    if (shelf?.followButton) buttons.push([shelf.followButton]);
    if (formatRequest === "pdf") lines.push(`\n${nextPdfNote(chatId)}`);
    buttons.push(...htmlItemRows(visible.map((row) => ({
      label: `📖 ${bookListLabel(row, { authorOnly })}`,
      url: row.link || "",
      ...(shelf && row.id
        ? shelfItemAction(shelf.savedIds.has(Number(row.id)),
          `shelf:toggle:${row.id}${token ? `:q${token}.${safePage}` : ""}`)
        : {}),
    }))));
    const nav = navButtonsRow({
      prevCallback: safePage > 0 ? `search:${token}:${safePage - 1}` : "",
      nextCallback: safePage < pageCount - 1 ? `search:${token}:${safePage + 1}` : "",
      homeCallback: shelf ? "menu:home" : "",
    });
    if (nav.length) buttons.push(nav);
  } else {
    lines.push(`<b>${greeting}${headline}</b>`, followUp);
    if (formatRequest === "pdf") lines.push(`\n${nextPdfNote(chatId)}`);
    lines.push(`စာမျက်နှာ ${safePage + 1}/${pageCount}`);
    visible.forEach((row, index) => {
      const number = safePage * pageSize + index + 1;
      lines.push(`\n<b>${number}. ${escapeHtml(row.title || "ခေါင်းစဉ်မရှိ")}</b>${row.author ? ` — ${escapeHtml(row.author)}` : ""}${row.category ? `\n🏷️ ${escapeHtml(row.category)}` : ""}`);
      if (row.link) buttons.push([{ text: `📖 ${`${number}. ${row.title || "စာအုပ်"}`.slice(0, 58)}`, url: row.link }]);
      if (shelf && row.id) buttons.push([{ text: saveToggleLabel(shelf.savedIds.has(Number(row.id))), callback_data: `shelf:toggle:${row.id}${token ? `:q${token}.${safePage}` : ""}` }]);
    });
    if (shelf?.followButton) buttons.push([shelf.followButton]);
    if (pageCount > 1) {
      const nav = [];
      if (safePage > 0) nav.push({ text: "⬅️ နောက်ပြန်", callback_data: `search:${token}:${safePage - 1}` });
      if (safePage < pageCount - 1) nav.push({ text: "ရှေ့ဆက် ➡️", callback_data: `search:${token}:${safePage + 1}` });
      buttons.push(nav);
    }
    if (shelf) buttons.push([{ text: "🎲 နောက်တစ်အုပ်", callback_data: "menu:random" }, { text: "🏠 Menu", callback_data: "menu:home" }]);
  }
  const payload = { ...cleanup, reply_markup: { inline_keyboard: buttons } };
  if (richSearchEnabled(env, chatType)) {
    const richMessage = buildRichSearchMessage(query, rows, safePage, pageCount, followUp, formatRequest, mention, token, shelf, authorOnly);
    try {
      return editMessageId
        ? await editRichMessage(env, chatId, editMessageId, richMessage)
        : await sendRichMessage(env, chatId, richMessage, cleanup);
    } catch (error) {
      console.error("Rich search message failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  return editMessageId ? editMessage(env, chatId, editMessageId, lines.join("\n"), payload) : sendMessage(env, chatId, lines.join("\n"), payload);
}

async function sendSearch(env, chatId, query, cleanup = {}, exact = false, speaker = null, prefetchedRows = null, formatRequest = "", editMessageId = null) {
  const token = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  const mention = speaker?.chatType && speaker.chatType !== "private" ? userMention(speaker.user) : "";
  const introIndex = nextSearchIntro(chatId);
  const rows = prefetchedRows || (exact ? await searchExactBook(env, query) : await searchBooks(env, query));
  // Popular search counts only searches that actually found a book, so
  // missing-book searches no longer pollute /top.
  if (rows.length && speaker?.recordPopular !== false) {
    recordPopularSearch(env, { chat: { is_direct_messages: speaker?.chatType === "channel_dm" }, from: speaker?.user }, query)
      .catch((error) => console.error("Popular search record failed", error?.message || "unknown error"));
  }
  // Ids only: a broad search can match most of the catalog, and full
  // rows made the session payload grow with the result count.
  const sessionRows = sessionRowRefs(rows);
  const storedQuery = JSON.stringify({ query, exact, mention, introIndex, formatRequest, rows: sessionRows, chatType: speaker?.chatType || "private" });
  searchSessionCache.set(token, storedQuery);
  if (searchSessionCache.size > 500) searchSessionCache.delete(searchSessionCache.keys().next().value);
  env.DB.prepare("INSERT OR REPLACE INTO search_sessions(token,query,created_at) VALUES(?,?,?)")
    .bind(token, storedQuery, Math.floor(Date.now() / 1000)).run().catch((error) => console.log("Search session persistence skipped", error?.message || "unknown error"));
  return sendSearchPage(env, chatId, query, 0, cleanup, exact, token, editMessageId, mention, introIndex, rows, formatRequest, speaker?.chatType || "private", speaker?.user?.id || null);
}


async function catalogPage(env, chatId, kind, page, cleanup = {}, editMessageId = null, chatType = "private", userId = null) {
  const pageSize = 5;
  let items;
  if (kind === "authors") {
    const rows = await env.DB.prepare("SELECT id,chat_id,author,title,category,link,is_review FROM books WHERE author<>'' ORDER BY author").all();
    const aliases = await loadAuthorAliasData(env);
    const counts = new Map();
    for (const row of rows.results || []) {
      if (isReviewRecord(row)) continue;
      const identity = authorIdentity(row.author, aliases);
      const item = counts.get(identity.key) || { author: identity.display, count: 0, bookId: row.id, bookAuthor: row.author };
      item.count += 1;
      counts.set(identity.key, item);
    }
    items = [...counts.values()];
  } else {
    const rows = await env.DB.prepare("SELECT id,chat_id,title,author,category,link,is_review FROM books WHERE title<>'' ORDER BY title").all();
    items = (rows.results || []).filter((row) => !isReviewRecord(row));
  }
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.max(0, Math.min(Number(page) || 0, pageCount - 1));
  const visible = items.slice(safePage * pageSize, (safePage + 1) * pageSize);
  const start = safePage * pageSize + 1;
  const shelf = chatType === "channel_dm" && userId && channelMenuEnabled(env)
    ? { savedIds: await savedBookIds(env, userId, visible.map((row) => row.id)) }
    : null;
  if (shelf && kind === "authors") {
    shelf.followButtons = new Map();
    for (const [index, row] of visible.entries()) {
      const button = await authorFollowButton(env, userId,
        { id: row.bookId, author: row.bookAuthor || row.author }, `a${safePage}`);
      if (button) shelf.followButtons.set(index, button);
    }
  }
  // Style E HTML fallback mirrors the Rich card.
  const title = kind === "authors" ? `✍️ စာရေးသူစာရင်း (${items.length} ဦး)` : `📚 စာအုပ်စာရင်း (${items.length} အုပ်)`;
  const lines = [`<b>${title}</b>`, `စာမျက်နှာ ${safePage + 1}/${pageCount}`];
  const buttons = [];
  if (kind === "authors") {
    buttons.push(...htmlItemRows(visible.map((row, index) => {
      const followButton = shelf?.followButtons?.get(index);
      const following = String(followButton?.text || "").startsWith("🔕");
      return {
        label: `👤 ${row.author} · ${row.count} အုပ်`,
        ...(followButton
          ? { actionIcon: following ? "🔕" : "🔔", actionCallback: followButton.callback_data }
          : {}),
      };
    })));
  } else {
    buttons.push(...htmlItemRows(visible.map((row) => ({
      label: `📖 ${bookListLabel(row)}`,
      url: row.link || "",
      ...(shelf && row.id
        ? shelfItemAction(shelf.savedIds.has(Number(row.id)),
          `shelf:toggle:${row.id}:c${safePage}`)
        : {}),
    }))));
  }
  const nav = navButtonsRow({
    prevCallback: safePage > 0 ? `catalog:${kind}:${safePage - 1}${shelf ? ":d" : ""}` : "",
    nextCallback: safePage < pageCount - 1 ? `catalog:${kind}:${safePage + 1}${shelf ? ":d" : ""}` : "",
    homeCallback: shelf ? "menu:home" : "",
  });
  if (nav.length) buttons.push(nav);
  const payload = { ...cleanup, ...(buttons.length ? { reply_markup: { inline_keyboard: buttons } } : {}) };
  if (richSearchEnabled(env, chatType)) {
    try {
      const richMessage = buildRichCatalogPage(kind, items, safePage, pageCount, pageSize, shelf);
      return editMessageId
        ? await editRichMessage(env, chatId, editMessageId, richMessage)
        : await sendRichMessage(env, chatId, richMessage, cleanup);
    } catch (error) {
      console.error("Rich catalog page failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  return editMessageId ? editMessage(env, chatId, editMessageId, lines.join("\n"), payload) : sendMessage(env, chatId, lines.join("\n"), payload);
}


async function categoryPage(env, chatId, cleanup = {}, chatType = "private", page = 0, editMessageId = null) {
  const rows = await env.DB.prepare("SELECT chat_id,author,title,category,link,is_review FROM books").all();
  const counts = new Map();
  let total = 0;
  for (const row of rows.results || []) {
    if (isReviewRecord(row)) continue;
    total += 1;
    const display = String(row.category || "").trim() || "အမျိုးအစား မသတ်မှတ်ရသေး";
    const key = normalize(display);
    const item = counts.get(key) || { display, count: 0 };
    item.count += 1;
    counts.set(key, item);
  }
  const items = [...counts.values()].sort((a, b) => b.count - a.count || a.display.localeCompare(b.display));
  const max = Math.max(1, ...items.map((item) => item.count));
  // Channel DM: 5 per page like other lists; elsewhere keep the full list.
  const paged = chatType === "channel_dm"
    ? shelfPage(items, page, 5)
    : { page: 0, pageCount: 1, items };
  const safePage = paged.page;
  const pageCount = paged.pageCount;
  const visibleItems = paged.items;
  const start = safePage * 5 + 1;
  const nav = navButtonsRow({
    prevCallback: safePage > 0 ? `cat:${safePage - 1}${chatType === "channel_dm" ? ":d" : ""}` : "",
    nextCallback: safePage < pageCount - 1 ? `cat:${safePage + 1}${chatType === "channel_dm" ? ":d" : ""}` : "",
    homeCallback: chatType === "channel_dm" && channelMenuEnabled(env) ? "menu:home" : "",
  });
  const labels = visibleItems.map((item) => {
    const bar = "▮".repeat(Math.max(1, Math.round((item.count / max) * 8)));
    return `${item.display} — ${item.count} အုပ် ${bar}`;
  });
  const updated = new Date().toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC");
  const lines = [
    `<b>🏷️ စာအုပ်အမျိုးအစား စာရင်း</b>`,
    `📚 စာအုပ်စုစုပေါင်း — <b>${total}</b> အုပ်`,
    `📂 အမျိုးအစားစုစုပေါင်း — <b>${items.length}</b> မျိုး`,
    `🕒 နောက်ဆုံး update — <code>${updated}</code>`,
    ``,
    `<b>အမျိုးအစားအလိုက် အရေအတွက်</b>`,
    ...(pageCount > 1 ? [`စာမျက်နှာ ${safePage + 1}/${pageCount}`] : []),
    labels.map((label, index) => `${start + index}. ${escapeHtml(label)}`).join("\n"),
    ``,
    `ရှာရန် — <code>/search ရသ</code> သို့မဟုတ် category နာမည်ကို တိုက်ရိုက်ပို့ပါ။`,
  ];
  if (richSearchEnabled(env, chatType)) {
    try {
      const blocks = [
        { type: "heading", size: 2, text: "🏷️ စာအုပ်အမျိုးအစား စာရင်း" },
        { type: "paragraph", text: `စာအုပ်စုစုပေါင်း — ${total} အုပ်\nအမျိုးအစားစုစုပေါင်း — ${items.length} မျိုး` },
      ];
      if (pageCount > 1) blocks.push({ type: "paragraph", text: `စာမျက်နှာ ${safePage + 1}/${pageCount}` });
      blocks.push({ type: "paragraph", text: numberedListText(labels, start) });
      blocks.push({ type: "paragraph", text: "ရှာရန် — /search ရသ သို့မဟုတ် category နာမည်ကို တိုက်ရိုက်ပို့ပါ။" });
      pushRichRow(blocks, nav);
      return editMessageId
        ? await editRichMessage(env, chatId, editMessageId, { blocks, is_rtl: false })
        : await sendRichMessage(env, chatId, { blocks, is_rtl: false }, cleanup);
    } catch (error) {
      console.error("Rich category page failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  const payload = { ...cleanup, ...(nav.length ? { reply_markup: { inline_keyboard: [nav] } } : {}) };
  return editMessageId
    ? editMessage(env, chatId, editMessageId, lines.join("\n"), payload)
    : sendMessage(env, chatId, lines.join("\n"), payload);
}

async function sendReviews(env, chatId, query, reviews, cleanup = {}) {
  if (!reviews.length) return sendMessage(env, chatId, "ဒီစာအုပ်အတွက် review မတွေ့ပါ။", cleanup);
  const lines = [`<b>📖 မူရင်းအညွှန်း (${reviews.length} ခု)</b>`];
  const buttons = [];
  reviews.forEach((review, index) => {
    lines.push(`\n<b>${index + 1}. ${escapeHtml(review.title || query)}</b>`);
    if (review.author) lines.push(`စာရေးသူ: ${escapeHtml(review.author)}`);
    if (review.body) lines.push(`\n${escapeHtml(review.body)}`);
    if (review.link) buttons.push([{ text: `📖 ${String(review.title || query).slice(0, 52)}`, url: review.link }]);
  });
  return sendMessage(env, chatId, lines.join("\n"), { ...cleanup, ...(buttons.length ? { reply_markup: { inline_keyboard: buttons } } : {}) });
}

async function catalogDeleteAllowed(env, message) {
  // Catalog deletion is owner-only; group/bot admins may view but not delete.
  return isAdmin(env, message.from);
}

async function findDeleteBooks(env, query = "") {
  const rows = await env.DB.prepare("SELECT id,author,title,category,link,normalized_title,normalized_author,is_review FROM books ORDER BY id DESC").all();
  const needle = normalize(query);
  const terms = String(query || "").split(/\s+/).map(normalize).filter(Boolean);
  return (rows.results || []).filter((row) => {
    if (isReviewRecord(row)) return false;
    if (!needle) return true;
    const haystack = `${row.normalized_author || normalize(row.author)}${row.normalized_title || normalize(row.title)}`;
    return haystack.includes(needle) || (terms.length > 1 && terms.every((term) => haystack.includes(term)));
  }).slice(0, 10);
}

async function createDeleteSession(env, requesterId, chatId, bookId) {
  const token = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  await env.DB.prepare("INSERT INTO delete_sessions(token,requester_id,chat_id,book_id,created_at) VALUES(?,?,?,?,?)")
    .bind(token, requesterId, chatId, bookId, Math.floor(Date.now() / 1000)).run();
  return token;
}

async function sendDeleteConfirmation(env, message, book, cleanup = {}) {
  const token = await createDeleteSession(env, message.from.id, message.chat.id, book.id);
  return sendMessage(env, message.chat.id,
    `<b>🗑 စာအုပ်ဖျက်ရန် အတည်ပြုပါ</b>\n\n✍️ စာရေးသူ: <b>${escapeHtml(book.author || "မသိရသေးပါ")}</b>\n📖 စာအုပ်: <b>${escapeHtml(book.title || "ခေါင်းစဉ်မရှိ")}</b>\n\nဒီစာအုပ်ကို catalog ထဲက ဖျက်မှာ သေချာပါသလားရှင်? Channel မူရင်း post ကတော့ မပျက်ပါဘူး။`, {
      ...cleanup,
      reply_markup: { inline_keyboard: [[
        { text: "✅ ဖျက်မည်", callback_data: `delete:yes:${token}` },
        { text: "❌ မဖျက်တော့ပါ", callback_data: `delete:no:${token}` },
      ]] },
    });
}

async function sendDeleteCandidates(env, message, books, cleanup = {}) {
  if (!books.length) return sendMessage(env, message.chat.id, "ဒီနာမည်နဲ့ ဖျက်လို့ရမယ့် catalog စာအုပ် မတွေ့ပါဘူးရှင်။ စာရေးသူနဲ့ စာအုပ်နာမည်ကို ပြန်စစ်ပေးပါနော်။", cleanup);
  const buttons = [];
  for (const book of books) {
    const token = await createDeleteSession(env, message.from.id, message.chat.id, book.id);
    buttons.push([{ text: `🗑 ${String(book.title || "စာအုပ်").slice(0, 48)} — ${String(book.author || "").slice(0, 20)}`, callback_data: `delete:pick:${token}` }]);
  }
  return sendMessage(env, message.chat.id, `<b>ဖျက်ချင်တဲ့ စာအုပ်ကို ရွေးပေးပါရှင်။</b>\n\nတွေ့ထားတဲ့ catalog စာအုပ် ${books.length} အုပ်ထဲက ရွေးနိုင်ပါတယ်။ ရွေးပြီးရင်လည်း အတည်ပြုချက် ထပ်တောင်းပါမယ်။`, { ...cleanup, reply_markup: { inline_keyboard: buttons } });
}

function deleteQueryFromReply(message) {
  const text = String(message.reply_to_message?.text || message.reply_to_message?.caption || "");
  const titleLine = text.match(/(?:စာအုပ်နာမည်|စာအုပ်အမည်|title)\s*[:：-]\s*(.+)/i);
  const authorLine = text.match(/(?:စာရေးသူ|author)\s*[:：-]\s*(.+)/i);
  if (titleLine || authorLine) return [authorLine?.[1] || "", titleLine?.[1] || ""].filter(Boolean).join(" ");
  const numbered = text.match(/^\s*1\.\s*(.+?)\s+—\s+(.+?)\s*$/m);
  return numbered ? `${numbered[2]} ${numbered[1]}` : "";
}

async function handleDeleteCommand(env, message, query, reply) {
  if (!(await catalogDeleteAllowed(env, message))) return reply("စာအုပ်ဖျက်တာကို Bot owner ကပဲ သုံးနိုင်ပါတယ်ရှင်။");
  const targetQuery = query || deleteQueryFromReply(message);
  const books = await findDeleteBooks(env, targetQuery);
  if (!targetQuery) return sendDeleteCandidates(env, message, books);
  if (books.length === 1) return sendDeleteConfirmation(env, message, books[0]);
  return sendDeleteCandidates(env, message, books);
}

async function isBotAdmin(env, user) {
  if (await isAdmin(env, user)) return true;
  if (!user?.id) return false;
  const row = await env.DB.prepare("SELECT user_id FROM bot_admins WHERE user_id=?").bind(user.id).first();
  return Boolean(row);
}

// Telegram can send an admin's command on behalf of the group profile
// (`sender_chat`) when Anonymous Admin / Send As Group is enabled. In that
// case the real user's admin identity is not present in `message.from`.
async function isAuthorizedGroupAdmin(env, message) {
  if (!isGroupMessage(message)) return false;
  if (message.sender_chat?.id && String(message.sender_chat.id) === String(message.chat?.id)) return true;
  if (await isBotAdmin(env, message.from)) return true;
  if (!message.from?.id) return false;
  try {
    const status = (await telegram(env, "getChatMember", {
      chat_id: message.chat.id,
      user_id: message.from.id,
    })).result?.status;
    return ["administrator", "creator"].includes(status);
  } catch (error) {
    console.log("Group admin check failed", error?.message || "unknown error");
    return false;
  }
}

async function auditAction(env, message, action, targetId = null, details = "") {
  // Audit logging and log-channel delivery are intentionally disabled to minimize free-tier usage.
  return null;
}

async function groupRules(env, chatId) {
  const row = await env.DB.prepare("SELECT rules FROM guardian_settings WHERE group_chat_id=?").bind(chatId).first();
  return String(row?.rules || "").trim();
}

async function setGroupRules(env, chatId, rules) {
  await env.DB.prepare(
    "INSERT INTO guardian_settings(group_chat_id,rules,updated_at) VALUES(?,?,?) ON CONFLICT(group_chat_id) DO UPDATE SET rules=excluded.rules,updated_at=excluded.updated_at"
  ).bind(chatId, rules, Math.floor(Date.now() / 1000)).run();
}

async function handleGuardianCommand(env, message, command, args, reply) {
  if (!isGroupMessage(message)) return false;
  if (command === "/rules") {
    const rules = await groupRules(env, message.chat.id);
    return Boolean(await reply(rules ? `<b>📜 ${escapeHtml(message.chat.title || "Group")} စည်းကမ်းများ</b>\n\n${escapeHtml(rules)}` : "📜 ဒီ group မှာ စည်းကမ်းစာ မသတ်မှတ်ရသေးပါဘူးရှင်။"));
  }
  if (["/setrules", "/clearrules"].includes(command)) {
    if (!(await isAuthorizedGroupAdmin(env, message))) { await reply("ဒီ command ကို group admin သို့မဟုတ် bot admin ပဲ သုံးနိုင်ပါတယ်။"); return true; }
    if (command === "/clearrules") {
      await setGroupRules(env, message.chat.id, "");
      await auditAction(env, message, "rules_cleared");
      await reply("✅ Group rules ကို ဖျက်ပြီးပါပြီရှင်။");
      return true;
    }
    const rules = args.join(" ").trim() || String(message.reply_to_message?.text || message.reply_to_message?.caption || "").trim();
    if (!rules) { await reply("သုံးပုံ: /setrules စည်းကမ်းစာသား\nသို့မဟုတ် စည်းကမ်းစာကို reply လုပ်ပြီး /setrules ရိုက်ပါ။"); return true; }
    await setGroupRules(env, message.chat.id, rules.slice(0, 3500));
    await auditAction(env, message, "rules_updated", null, rules.slice(0, 500));
    await reply("✅ Group rules ကို သိမ်းပြီးပါပြီရှင်။ /rules နဲ့ ပြန်ကြည့်နိုင်ပါတယ်။");
    return true;
  }
  if (command === "/report") {
    const target = message.reply_to_message;
    if (!target?.from?.id) { await reply("Report လုပ်ချင်တဲ့ message ကို reply လုပ်ပြီး /report [အကြောင်းရင်း] ရိုက်ပါရှင်။"); return true; }
    if (target.from.id === message.from?.id) { await reply("ကိုယ့် message ကို ကိုယ်တိုင် report လုပ်စရာ မလိုပါဘူးရှင်။"); return true; }
    const reason = (args.join(" ").trim() || "အကြောင်းရင်း မဖော်ပြထားပါ").slice(0, 500);
    const targetName = target.from.username ? `@${target.from.username}` : (target.from.first_name || String(target.from.id));
    const reporterId = String(message.from?.id || "");
    const nowSeconds = Math.floor(Date.now() / 1000);
    const throttle = reportThrottleDecision(reportThrottleCache.get(reporterId), nowSeconds);
    if (!throttle.allowed) {
      await reply(`Report ကို ခဏစောင့်ပြီးမှ ထပ်ပို့ပေးပါရှင်။ နောက် ${Math.ceil(throttle.retryAfterSeconds / 60)} မိနစ်ခန့် စောင့်ပေးပါနော်။`);
      return true;
    }
    const ownerId = adminId(env);
    if (!ownerId) { await reply("❌ Report ပို့စရာ owner မသတ်မှတ်ထားလို့ မပို့နိုင်သေးပါရှင်။"); return true; }
    const groupTitle = String(message.chat.title || "Group").slice(0, 120);
    const reporterName = message.from?.username ? `@${message.from.username}` : (message.from?.first_name || reporterId);
    const messageLinkText = messageLink(message.chat.id, target.message_id);
    try {
      await sendMessage(env, ownerId,
        `<b>🚨 Group Report</b>\n\n👥 Group: <b>${escapeHtml(groupTitle)}</b>\n🙋 Report လုပ်သူ: ${escapeHtml(reporterName)} (<code>${escapeHtml(reporterId)}</code>)\n🎯 Report ခံရသူ: ${escapeHtml(targetName)} (<code>${escapeHtml(String(target.from.id))}</code>)\n📝 အကြောင်းရင်း: ${escapeHtml(reason)}${messageLinkText ? `\n🔗 ${escapeHtml(messageLinkText)}` : ""}`);
    } catch (error) {
      console.error("Report delivery failed", error?.message || "unknown error");
      await reply("❌ Report ကို owner ဆီ မပို့နိုင်သေးပါရှင်။ ခဏကြာပြီး ထပ်စမ်းပေးပါနော်။");
      return true;
    }
    reportThrottleCache.set(reporterId, nowSeconds);
    if (reportThrottleCache.size > 1000) reportThrottleCache.delete(reportThrottleCache.keys().next().value);
    await reply("✅ Report ကို Bot owner ဆီ ပို့ပြီးပါပြီရှင်။");
    return true;
  }
  if (command === "/purge") {
    if (!(await isAuthorizedGroupAdmin(env, message))) { await reply("ဒီ command ကို group admin သို့မဟုတ် bot admin ပဲ သုံးနိုင်ပါတယ်။"); return true; }
    const first = message.reply_to_message;
    if (!first?.message_id) { await reply("ဖျက်ချင်တဲ့ ပထမ message ကို reply လုပ်ပြီး /purge ရိုက်ပါရှင်။"); return true; }
    const start = Number(first.message_id);
    const end = Number(message.message_id);
    if (end < start || end - start > 100) { await reply("တစ်ကြိမ်မှာ message 100 ခုအထိပဲ purge လုပ်နိုင်ပါတယ်ရှင်။"); return true; }
    let deleted = 0;
    for (let id = start; id <= end; id += 1) {
      try { await telegram(env, "deleteMessage", { chat_id: message.chat.id, message_id: id }); deleted += 1; } catch {}
    }
    await auditAction(env, message, "purge", null, `${deleted} messages deleted`);
    return true;
  }
  if (command === "/poll") {
    if (!(await isAuthorizedGroupAdmin(env, message))) { await reply("ဒီ command ကို group admin သို့မဟုတ် bot admin ပဲ သုံးနိုင်ပါတယ်။"); return true; }
    const text = args.join(" ").trim();
    let question = "📚 ဒီတစ်ပတ် ဘာဖတ်ကြမလဲရှင်";
    let options = ["မြန်မာစာအုပ်", "အင်္ဂလိပ်စာအုပ်", "ဘာသာပြန်", "ကဗျာ", "သုတ/ရသ"];
    if (text.includes("|")) {
      const parts = text.split("|").map((part) => part.trim()).filter(Boolean);
      question = parts.shift() || question;
      options = parts;
    } else if (text) {
      question = text;
      options = ["ဟုတ်ပါတယ်", "မဟုတ်ပါဘူး"];
    }
    if (question.length > 300 || options.length < 2 || options.length > 10 || options.some((option) => option.length > 100)) {
      await reply("Poll မေးခွန်းက စာလုံး 300 အတွင်း၊ ရွေးချယ်စရာ 2 ခုမှ 10 ခုအတွင်း ဖြစ်ရပါမယ်ရှင်။\nဥပမာ: /poll ဘာဖတ်ကြမလဲ | ဝတ္ထု | ကဗျာ");
      return true;
    }
    try {
      await telegram(env, "sendPoll", { chat_id: message.chat.id, question, options, is_anonymous: false, allows_multiple_answers: true });
      await auditAction(env, message, "poll_created", null, question.slice(0, 300));
    } catch (error) { await reply(`❌ Poll မလုပ်နိုင်ပါဘူးရှင်။ ${escapeHtml(error?.message || "Telegram API error")}`); }
    return true;
  }
  return false;
}

// /mute duration validation lives in yellowFixes.js
// (parseMuteSecondsValidated): 0/negative/garbage rejected, max 30 days.

function spamWordMatch(env, text) {
  const normalizedText = normalizeSpamWord(text);
  if (!normalizedText) return null;
  return configuredSpamWords(env).find((word) => normalizedText.includes(word.normalized)) || null;
}

async function enforceSpamWordPolicy(env, message) {
  if (!isGroupMessage(message) || !message?.from?.id || message.from.is_bot || message.sender_chat?.id) return false;
  if (!runtimeSetting(env, "spam_filter", settingDefault(env, "GROUP_SPAM_FILTER_ENABLED"))) return false;
  if (await isAuthorizedGroupAdmin(env, message)) return false;
  const match = spamWordMatch(env, `${message.text || ""}\n${message.caption || ""}`);
  if (!match) return false;
  try { await telegram(env, "deleteMessage", { chat_id: message.chat.id, message_id: message.message_id }); } catch (error) { console.log("Spam word message delete skipped", error?.message || "unknown error"); }
  const now = Math.floor(Date.now() / 1000);
  // Strikes decay: >30 days since the last violation restarts at 1.
  await env.DB.prepare("INSERT INTO spam_word_violations(group_chat_id,user_id,count,last_violation) VALUES(?,?,1,?) ON CONFLICT(group_chat_id,user_id) DO UPDATE SET count=CASE WHEN last_violation < ? THEN 1 ELSE count+1 END,last_violation=excluded.last_violation")
    .bind(message.chat.id, message.from.id, now, now - SPAM_STRIKE_DECAY_SECONDS).run();
  const violation = await env.DB.prepare("SELECT count FROM spam_word_violations WHERE group_chat_id=? AND user_id=?").bind(message.chat.id, message.from.id).first();
  const count = Number(violation?.count || 1);
  const mention = userMention(message.from);
  const word = escapeHtml(match.display);
  if (count >= 3) {
    try {
      await telegram(env, "banChatMember", { chat_id: message.chat.id, user_id: message.from.id, revoke_messages: true });
      await telegram(env, "unbanChatMember", { chat_id: message.chat.id, user_id: message.from.id, only_if_banned: true });
      await sendMessage(env, message.chat.id, `${mention} စည်းကမ်းမသင့်တော်သော စကားလုံး (<b>${word}</b>) ကို ၃ ကြိမ် အသုံးပြုထားသဖြင့် Group မှ auto kick လုပ်လိုက်ပါပြီ။`);
    } catch (error) { console.log("Spam word auto-kick failed", error?.message || "unknown error"); }
  } else {
    await sendMessage(env, message.chat.id, `${mention} စည်းကမ်းမသင့်တော်သော စကားလုံး (<b>${word}</b>) ပါဝင်သည့် message ဖြစ်သောကြောင့် ဖျက်လိုက်ပါပြီ။ သတိပေးချက်: <b>${count}/3</b>`);
  }
  return true;
}

// Foreign-script spam policy (softened 2026-12-29): first offense in 7 days
// deletes the message and warns; a second offense within 7 days bans.
// Owner can disable via Settings -> Foreign-Script Spam Filter.
async function autoBanForeignScriptMessage(env, message) {
  if (!isGroupMessage(message) || !message?.from?.id || message.from.is_bot) return false;
  if (message.sender_chat?.id) return false;
  if (!runtimeSetting(env, "foreign_script_filter", settingDefault(env, "FOREIGN_SCRIPT_FILTER_ENABLED"))) return false;
  const match = foreignScriptMatch(`${message.text || ""}\n${message.caption || ""}`);
  if (!match) return false;
  // Never punish a group administrator or a configured bot admin.
  if (await isAuthorizedGroupAdmin(env, message)) return false;
  try {
    await telegram(env, "deleteMessage", { chat_id: message.chat.id, message_id: message.message_id });
  } catch (error) {
    console.log("Foreign-script message delete skipped", error?.message || "unknown error");
  }
  const now = Math.floor(Date.now() / 1000);
  let decision = { action: "warn", count: 1, firstViolation: now };
  try {
    const existing = await env.DB.prepare(
      "SELECT count,first_violation,last_message_id FROM foreign_script_violations WHERE group_chat_id=? AND user_id=?"
    ).bind(message.chat.id, message.from.id).first();
    decision = decideForeignScriptAction(existing, now, message.message_id);
    if (decision.action !== "duplicate") {
      await env.DB.prepare(
        `INSERT INTO foreign_script_violations(group_chat_id,user_id,count,first_violation,last_violation,last_message_id)
         VALUES(?,?,?,?,?,?)
         ON CONFLICT(group_chat_id,user_id) DO UPDATE SET count=excluded.count,first_violation=excluded.first_violation,last_violation=excluded.last_violation,last_message_id=excluded.last_message_id`
      ).bind(message.chat.id, message.from.id, decision.count, decision.firstViolation, now, String(message.message_id)).run();
    }
  } catch (error) {
    // Table may not exist briefly before migration 0027; warn-only is safe.
    console.log("Foreign-script violation record skipped", error?.message || "unknown error");
    decision = { action: "warn", count: 1, firstViolation: now };
  }
  if (decision.action === "duplicate") return true;
  const mention = userMention(message.from);
  if (decision.action === "ban") {
    try {
      await telegram(env, "banChatMember", { chat_id: message.chat.id, user_id: message.from.id, revoke_messages: true });
      await auditAction(env, message, "auto_ban_foreign_script", message.from.id, `${match.name}; ${match.count} characters; offense ${decision.count} within 7 days`);
      const displayName = [message.from.first_name, message.from.last_name].filter(Boolean).join(" ") || message.from.username || "User";
      const userLabel = `<a href="tg://user?id=${message.from.id}">${escapeHtml(displayName)}</a>`;
      const accountInfo = `👤 အကောင့်: ${userLabel}\n🆔 ID: <code>${escapeHtml(message.from.id)}</code>\n${message.from.username ? `🔹 Username: <code>@${escapeHtml(message.from.username)}</code>` : "🔹 Username: <i>မရှိပါ</i>"}`;
      await sendMessage(env, message.chat.id, `🚫 <b>Spam Account ဖြစ်ပါတယ်</b>\n${accountInfo}\n\n${escapeHtml(match.name)} စာသားပါ message ကို ၇ ရက်အတွင်း ဒုတိယအကြိမ် ပို့ထားလို့ message ကို ဖျက်ပြီး group မှ ban လုပ်လိုက်ပါတယ်။`);
    } catch (error) {
      console.log("Foreign-script auto-ban failed", error?.message || "unknown error");
    }
  } else {
    try {
      await sendMessage(env, message.chat.id,
        `${mention} ${escapeHtml(match.name)} စာသားများပါတဲ့ message ဖြစ်လို့ ဖျက်လိုက်ပါပြီရှင်။ Group ထဲမှာ မြန်မာ/English လိုပဲ ရေးပေးပါနော်။\n⚠️ သတိပေးချက် <b>၁/၂</b> — ၇ ရက်အတွင်း နောက်တစ်ကြိမ် ထပ်ဖြစ်ရင် group မှ ban လုပ်ပါမယ်။`,
        { __deleteAfterSeconds: resultDeleteSeconds(env) });
    } catch (error) {
      console.log("Foreign-script warning skipped", error?.message || "unknown error");
    }
  }
  return true;
}

async function moderateMember(env, message, command, args) {
  if (!isGroupMessage(message)) { await sendMessage(env, message.chat.id, "ဒီ command ကို group ထဲမှာပဲ သုံးနိုင်ပါတယ်။"); return true; }
  if (!(await isAuthorizedGroupAdmin(env, message))) { await sendMessage(env, message.chat.id, "ဒီ moderation command ကို group admin သို့မဟုတ် bot admin ပဲ သုံးနိုင်ပါတယ်။"); return true; }
  const repliedUser = message.reply_to_message?.from;
  const target = repliedUser?.id ? String(repliedUser.id) : await resolveUserId(env, args[0]);
  if (!target) { await sendMessage(env, message.chat.id, `သုံးပုံ: /${command} <Telegram ID သို့မဟုတ် @username>\nသို့မဟုတ် target user ရဲ့ message ကို reply လုပ်ပြီး /${command} ရိုက်ပါ။`); return true; }
  const durationArg = repliedUser ? args[0] : args[1];
  try {
    if (command === "ban") {
      await telegram(env, "banChatMember", { chat_id: message.chat.id, user_id: target, revoke_messages: true });
    } else if (command === "unban") {
      await telegram(env, "unbanChatMember", { chat_id: message.chat.id, user_id: target, only_if_banned: true });
    } else if (command === "kick" || command === "remove") {
      await telegram(env, "banChatMember", { chat_id: message.chat.id, user_id: target, revoke_messages: true });
      await telegram(env, "unbanChatMember", { chat_id: message.chat.id, user_id: target, only_if_banned: true });
    } else if (command === "mute") {
      const seconds = parseMuteSecondsValidated(durationArg || "1h");
      if (!seconds) { await sendMessage(env, message.chat.id, "သုံးပုံ: /mute 30m သို့မဟုတ် /mute 2h သို့မဟုတ် /mute 1d (အများဆုံး 30d)။ 0m နဲ့ အမြဲ mute လုပ်လို့ မရပါရှင်။"); return true; }
      await telegram(env, "restrictChatMember", { chat_id: message.chat.id, user_id: target, until_date: Math.floor(Date.now() / 1000) + seconds, use_independent_chat_permissions: true, permissions: { can_send_messages: false, can_send_audios: false, can_send_documents: false, can_send_photos: false, can_send_videos: false, can_send_video_notes: false, can_send_voice_notes: false, can_send_polls: false, can_send_other_messages: false, can_add_web_page_previews: false, can_change_info: false, can_invite_users: false, can_pin_messages: false } });
    } else if (command === "unmute") {
      await telegram(env, "restrictChatMember", { chat_id: message.chat.id, user_id: target, use_independent_chat_permissions: true, permissions: { can_send_messages: true, can_send_audios: true, can_send_documents: true, can_send_photos: true, can_send_videos: true, can_send_video_notes: true, can_send_voice_notes: true, can_send_polls: true, can_send_other_messages: true, can_add_web_page_previews: true, can_invite_users: true, can_pin_messages: true } });
    } else return false;
    const targetLabel = repliedUser ? userMention(repliedUser) : `<code>${escapeHtml(target)}</code>`;
    await auditAction(env, message, command, target, durationArg || "");
    await sendMessage(env, message.chat.id, `✅ <b>${escapeHtml(command)}</b> လုပ်ပြီးပါပြီရှင်။\nUser: ${targetLabel}`);
  } catch (error) {
    await sendMessage(env, message.chat.id, `❌ လုပ်မရပါ။ Bot ကို group ထဲမှာ admin ထားပြီး ban/restrict permission ပေးထားရပါမယ်။\n${escapeHtml(error?.message || "Telegram API error")}`);
  }
  return true;
}

async function serviceEvent(env, message) {
  if (!message?.chat || !isGroupMessage(message)) return;
  if (message.new_chat_members?.length) {
    const blockedBot = await enforceAddedBotPolicy(env, message);
    if (blockedBot) return;
  }
  let action = "group_event";
  let details = "";
  if (message.new_chat_members?.length) { action = "member_joined"; details = message.new_chat_members.map((u) => u.username ? `@${u.username}` : String(u.id)).join(", "); }
  else if (message.left_chat_member) { action = "member_left"; details = message.left_chat_member.username ? `@${message.left_chat_member.username}` : String(message.left_chat_member.id); }
  else if (message.pinned_message) { action = "message_pinned"; details = `message_id=${message.pinned_message.message_id}`; }
  else if (message.delete_chat_photo) { action = "chat_photo_deleted"; }
  else if (message.new_chat_title) { action = "group_title_changed"; details = message.new_chat_title; }
  else if (message.new_chat_photo) { action = "group_photo_changed"; }
  else if (message.message_auto_delete_timer_changed) { action = "auto_delete_timer_changed"; details = `seconds=${message.message_auto_delete_timer_changed.message_auto_delete_time || 0}`; }
  else if (message.group_chat_created || message.supergroup_chat_created) { action = "group_created"; }
  else if (message.migrate_to_chat_id) { action = "group_migrated"; details = `to=${message.migrate_to_chat_id}`; }
  else if (message.migrate_from_chat_id) { action = "group_migrated"; details = `from=${message.migrate_from_chat_id}`; }
  else return;
  await auditAction(env, { ...message, from: message.from || message.left_chat_member || null }, action, null, details);
  if (message.new_chat_members?.length) {
    for (const member of message.new_chat_members) await reapplyEarnedMemberTag(env, message.chat.id, member);
  }
  if (message.left_chat_member && !message.left_chat_member.is_bot) {
    await clearAppliedMemberTag(env, message.chat.id, message.left_chat_member.id);
  }
  if (message.new_chat_members?.length) await sendMembershipGreetings(env, message, "welcome");
  if (message.left_chat_member) await sendMembershipGreetings(env, message, "goodbye");
}

async function rememberGroupBot(env, message, bot) {
  await env.DB.prepare(`INSERT INTO group_bots(group_chat_id,bot_id,username,first_name,added_by,added_at,last_seen,status)
    VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(group_chat_id,bot_id) DO UPDATE SET username=excluded.username,first_name=excluded.first_name,added_by=excluded.added_by,last_seen=excluded.last_seen,status='active'`)
    .bind(message.chat.id, bot.id, bot.username || "", bot.first_name || "", message.from?.id ? String(message.from.id) : "", Math.floor(Date.now() / 1000), Math.floor(Date.now() / 1000), "active").run();
}

async function enforceAddedBotPolicy(env, message) {
  const bots = (message.new_chat_members || []).filter((member) => member?.is_bot && member.id);
  if (!bots.length) return false;
  for (const bot of bots) await rememberGroupBot(env, message, bot);
  if (await isAuthorizedGroupAdmin(env, message)) return false;
  const addedBy = message.from?.id;
  if (!addedBy) return false;
  const now = Math.floor(Date.now() / 1000);
  const botNames = [];
  for (const bot of bots) {
    botNames.push(bot.username ? `@${bot.username}` : (bot.first_name || String(bot.id)));
    try {
      await telegram(env, "banChatMember", { chat_id: message.chat.id, user_id: bot.id, revoke_messages: true });
      await env.DB.prepare("UPDATE group_bots SET status='removed',last_seen=? WHERE group_chat_id=? AND bot_id=?").bind(now, message.chat.id, bot.id).run();
    } catch (error) { console.log("Unauthorized bot removal failed", error?.message || "unknown error"); }
  }
  await env.DB.prepare("INSERT INTO bot_add_violations(group_chat_id,user_id,count,last_violation) VALUES(?,?,1,?) ON CONFLICT(group_chat_id,user_id) DO UPDATE SET count=count+1,last_violation=excluded.last_violation")
    .bind(message.chat.id, addedBy, now).run();
  const violation = await env.DB.prepare("SELECT count FROM bot_add_violations WHERE group_chat_id=? AND user_id=?").bind(message.chat.id, addedBy).first();
  const count = Number(violation?.count || 1);
  const mention = userMention(message.from);
  if (count >= 2) {
    try {
      await telegram(env, "banChatMember", { chat_id: message.chat.id, user_id: addedBy, revoke_messages: true });
      await sendMessage(env, message.chat.id, `${mention} ခွင့်မပြုထားတဲ့ bot ကို ${count} ကြိမ် ထည့်ထားသဖြင့် Group မှ ban လုပ်လိုက်ပါပြီ။\nထည့်လာသော bot: ${escapeHtml(botNames.join(", "))}`);
    } catch (error) { console.log("Bot adder ban failed", error?.message || "unknown error"); }
  } else {
    try {
      await telegram(env, "restrictChatMember", { chat_id: message.chat.id, user_id: addedBy, use_independent_chat_permissions: true, permissions: { can_send_messages: true, can_send_audios: true, can_send_documents: true, can_send_photos: true, can_send_videos: true, can_send_video_notes: true, can_send_voice_notes: true, can_send_polls: true, can_send_other_messages: true, can_add_web_page_previews: true, can_change_info: false, can_invite_users: false, can_pin_messages: false } });
    } catch (error) { console.log("Bot adder invite restriction failed", error?.message || "unknown error"); }
    await sendMessage(env, message.chat.id, `${mention} ခွင့်မပြုထားတဲ့ bot (${escapeHtml(botNames.join(", "))}) ကို Group ထဲ ထည့်ထားသောကြောင့် bot ကို ဖယ်ရှားပြီး member ထည့်ခွင့်ကို ပိတ်လိုက်ပါပြီ။\nသတိပေးချက်: <b>${count}/2</b>\nနောက်တစ်ကြိမ် ထပ်မံချိုးဖောက်ပါက Group မှ ban လုပ်ပါမယ်။`);
  }
  return true;
}

async function checkGroupBots(env, message, reply) {
  if (!isGroupMessage(message)) return reply("ဒီ command ကို group ထဲမှာပဲ သုံးနိုင်ပါတယ်။");
  if (!(await isAuthorizedGroupAdmin(env, message))) return reply("ဒီ command ကို group admin သို့မဟုတ် bot admin ပဲ သုံးနိုင်ပါတယ်။");
  const rows = await env.DB.prepare("SELECT bot_id,username,first_name,added_by,status,last_seen FROM group_bots WHERE group_chat_id=? ORDER BY last_seen DESC LIMIT 50").bind(message.chat.id).all();
  const bots = [];
  for (const row of rows.results || []) {
    let status = row.status || "unknown";
    try {
      const current = (await telegram(env, "getChatMember", { chat_id: message.chat.id, user_id: row.bot_id })).result?.status;
      status = current || status;
      await env.DB.prepare("UPDATE group_bots SET status=?,last_seen=? WHERE group_chat_id=? AND bot_id=?").bind(status, Math.floor(Date.now() / 1000), message.chat.id, row.bot_id).run();
    } catch {}
    if (["member", "administrator", "creator"].includes(status)) bots.push({ ...row, status });
  }
  if (!bots.length) return reply("🤖 ဒီ Group ထဲမှာ စစ်ဆေးတွေ့ရှိထားတဲ့ bot မရှိပါ။ Telegram က အရင်ကထည့်ထားပြီး update မရခဲ့တဲ့ bot များကို ဒီ command က မသိနိုင်ပါ။");
  return reply(`<b>🤖 Group ထဲရှိ Bot စာရင်း (${bots.length})</b>\n\n${bots.map((bot, index) => `${index + 1}. ${bot.username ? `@${escapeHtml(bot.username)}` : escapeHtml(bot.first_name || "Bot")}\n🆔 <code>${escapeHtml(bot.bot_id)}</code>\nအခြေအနေ: <b>${escapeHtml(bot.status)}</b>`).join("\n\n")}`);
}

const WELCOME_TEXTS = [
  "🌟 <b>နွေးထွေးစွာ ကြိုဆိုပါတယ်</b>\nဒီ Group လေးမှာ ပျော်ရွှင်စွာ စာဖတ်ပြီး အသိပညာကောင်းများ ရရှိပါစေ 📚",
  "🌸 <b>ကြိုဆိုပါတယ်ရှင်</b>\nစာအုပ်ကောင်းတွေ၊ မိတ်ဆွေကောင်းတွေနဲ့ နွေးထွေးတဲ့နေရာလေး ဖြစ်ပါစေ 💜",
  "📖 <b>Welcome ပါ</b>\nဒီနေ့ကစပြီး စာဖတ်ခြင်းရဲ့ ပျော်ရွှင်မှုတွေကို အတူမျှဝေကြရအောင် ✨",
  "☀️ <b>မင်္ဂလာပါ၊ ကြိုဆိုပါတယ်</b>\nGroup ရဲ့ စာပေခရီးမှာ အမှတ်တရကောင်းတွေ ရရှိပါစေရှင် 🌈",
  "🌿 <b>နွေးနွေးထွေးထွေး ကြိုဆိုပါတယ်</b>\nစိတ်အေးချမ်းပြီး အကျိုးရှိတဲ့ စာဖတ်ချိန်များ ပိုင်ဆိုင်ပါစေ 📚",
  "💐 <b>Welcome to our reading family</b>\nဒီနေရာလေးမှာ စိတ်ချမ်းသာပြီး အမြဲကြိုဆိုခံရပါစေရှင် 😊",
  "✨ <b>မိတ်ဆွေအသစ်ကို ကြိုဆိုပါတယ်</b>\nစာအုပ်တစ်အုပ်က မိတ်ဆွေတစ်ယောက်လိုပါပဲ။ အတူတူ ရှာဖွေဖတ်ကြရအောင် 📖",
  "🌻 <b>Group ထဲကို ဝင်ရောက်လာတဲ့အတွက် ဝမ်းသာပါတယ်</b>\nကောင်းမွန်တဲ့ စာပေခရီးလေး ဖြစ်ပါစေ 💛",
  "📚 <b>စာဖတ်သူမိသားစုထဲ ကြိုဆိုပါတယ်</b>\nအတွေးသစ်၊ အသိသစ်နဲ့ နေ့ရက်ကောင်းများ ရရှိပါစေရှင် 🌼",
  "🎉 <b>Welcome ပါရှင်</b>\nGroup လေးရဲ့ နွေးထွေးမှုနဲ့ စာအုပ်ကောင်းများကို ခံစားနိုင်ပါစေ 💫",
  "🌙 <b>မိတ်ဆွေအသစ်ကို လှိုက်လှဲစွာ ကြိုဆိုပါတယ်</b>\nဖတ်ရှုမှုတိုင်းက ပျော်ရွှင်မှုဖြစ်ပါစေ 📖",
  "💙 <b>ကြိုဆိုပါတယ်</b>\nမေးချင်တာမေး၊ ဖတ်ချင်တာဖတ်၊ မျှဝေချင်တာမျှဝေပြီး အတူတူ တိုးတက်ကြရအောင် 🌱",
  "🌈 <b>Welcome လို့ ပြောလိုက်ပါတယ်</b>\nဒီ Group မှာ ကောင်းမွန်တဲ့ မိတ်ဆွေတွေနဲ့ တွေ့ဆုံနိုင်ပါစေရှင် ✨",
  "🍀 <b>မင်္ဂလာပါ၊ အားလုံးက ကြိုဆိုနေပါတယ်</b>\nစာဖတ်ခြင်းကနေ အားအင်နဲ့ အလင်းရောင် ရရှိပါစေ 📚",
  "🌷 <b>နွေးထွေးစွာ ကြိုဆိုပါတယ်</b>\nဒီနေ့မှစပြီး ကောင်းမွန်တဲ့ စာအုပ်အဖော်တွေ ရရှိပါစေရှင် 💗",
  "🕊️ <b>Welcome ပါ</b>\nစိတ်အေးချမ်းမှုနဲ့ အသိပညာကောင်းတွေ ဒီ Group ထဲမှာ အမြဲရှိပါစေ 📖",
  "⭐ <b>အသစ်ရောက်လာတဲ့ မိတ်ဆွေကို ကြိုဆိုပါတယ်</b>\nစာပေချစ်သူတို့ရဲ့ နေရာလေးမှာ ပျော်ရွှင်ပါစေ 🌟",
  "☕ <b>မင်္ဂလာပါရှင်</b>\nကော်ဖီတစ်ခွက်နဲ့ စာအုပ်ကောင်းတစ်အုပ်လို နွေးထွေးတဲ့ Group ဖြစ်ပါစေ ☕📚",
  "🌺 <b>ဝမ်းမြောက်စွာ ကြိုဆိုပါတယ်</b>\nအတူဖတ်၊ အတူမျှဝေ၊ အတူတိုးတက်ကြရအောင်ရှင် 💐",
  "📚 <b>စာပေမိတ်ဆွေသစ်ကို ကြိုဆိုပါတယ်</b>\nဒီ Group ထဲက နေ့ရက်တိုင်း အဓိပ္ပာယ်ရှိပါစေ ✨",
];

const GOODBYE_TEXTS = [
  "🌙 <b>သွားတော့မယ့် မိတ်ဆွေကို နှုတ်ဆက်ပါတယ်</b>\nရှေ့ဆက်မယ့် ခရီးလမ်းမှာ ကောင်းခြင်းများနဲ့ တွေ့ပါစေရှင် 💜",
  "🌿 <b>Goodbye ပါရှင်</b>\nအတူရှိခဲ့တဲ့အချိန်တွေအတွက် ကျေးဇူးတင်ပါတယ်။ နောက်တစ်ချိန် ပြန်တွေ့ကြပါစေ 📚",
  "🌸 <b>နှုတ်ဆက်ပါတယ်</b>\nဘယ်နေရာရောက်ရောက် စိတ်ချမ်းသာပြီး အောင်မြင်ပါစေရှင် 🌸",
  "✨ <b>သွားတဲ့လမ်းမှာ အဆင်ပြေပါစေ</b>\nဒီ Group က မိတ်ဆွေကောင်းတွေကို မမေ့ပါဘူးနော် 💫",
  "☀️ <b>Goodbye နဲ့ အကောင်းဆုံးဆုတောင်းပေးပါတယ်</b>\nနေ့ရက်တိုင်း လှပပြီး ပျော်ရွှင်ပါစေ 📖",
  "🌈 <b>နှုတ်ဆက်ပါတယ် မိတ်ဆွေ</b>\nဘဝစာမျက်နှာသစ်တိုင်းမှာ ကောင်းသောအရာတွေ ပြည့်ပါစေ 🌈",
  "💐 <b>ခဏတာခွဲခွာရပေမယ့် အမှတ်တရကောင်းတွေ ကျန်ခဲ့ပါတယ်</b>\nကောင်းမွန်တဲ့နေ့ရက်များ ရရှိပါစေရှင် 💐",
  "📚 <b>မိတ်ဆွေကို နွေးထွေးစွာ နှုတ်ဆက်ပါတယ်</b>\nစာအုပ်ကောင်းတွေနဲ့ အမြဲတွေ့ဆုံနိုင်ပါစေ 📖",
  "🕊️ <b>သွားတော့မယ့် မိတ်ဆွေကို ဆုမွန်ကောင်းတောင်းပါတယ်</b>\nစိတ်အေးချမ်းပြီး လမ်းခရီးဖြောင့်ဖြူးပါစေရှင် 🕊️",
  "🌻 <b>Goodbye ပါ</b>\nအတူရှိခဲ့တဲ့အချိန်တွေက အမြဲတမ်း လှပတဲ့အမှတ်တရ ဖြစ်နေပါစေ 🌻",
  "💙 <b>နှုတ်ဆက်ပါတယ်ရှင်</b>\nပြန်ဆုံနိုင်မယ့်နေ့အထိ ကျန်းမာပျော်ရွှင်ပါစေ 💙",
  "⭐ <b>မိတ်ဆွေကို ချစ်ခြင်းနဲ့ နှုတ်ဆက်ပါတယ်</b>\nနောက်ထပ်တွေ့မယ့်နေရာတိုင်းမှာ အောင်မြင်ပါစေ ⭐",
];

async function nextGreeting(env, chatId, kind, pool) {
  const row = await env.DB.prepare("SELECT last_index FROM greeting_state WHERE chat_id=? AND kind=?").bind(chatId, kind).first();
  const next = (Number(row?.last_index ?? -1) + 1) % pool.length;
  await env.DB.prepare("INSERT OR REPLACE INTO greeting_state(chat_id,kind,last_index) VALUES(?,?,?)").bind(chatId, kind, next).run();
  return pool[next];
}

async function sendTemporaryMembershipMessage(env, chatId, text) {
  const sent = await sendMessage(env, chatId, text);
  if (sent.result?.message_id) await deleteAfterDelay(env, chatId, sent.result.message_id, 5000);
}

async function sendMembershipGreetings(env, message, kind) {
  if (!memberGreetingEnabled(env)) return;
  const members = kind === "welcome" ? message.new_chat_members || [] : [message.left_chat_member];
  for (const member of members) {
    if (!member?.id) continue;
    const label = `<a href="tg://user?id=${member.id}">${escapeHtml([member.first_name, member.last_name].filter(Boolean).join(" ") || member.username || "မိတ်ဆွေ")}</a>`;
    const text = await nextGreeting(env, message.chat.id, kind, kind === "welcome" ? WELCOME_TEXTS : GOODBYE_TEXTS);
    await sendTemporaryMembershipMessage(env, message.chat.id, `${label}\n${text}`);
  }
}

async function membershipEvent(env, update, kind = "member_status_changed") {
  const event = update.chat_member || update.my_chat_member;
  if (!event?.chat || !isGroupChat(event.chat)) return;
  await rememberChat(env, event.chat);
  const oldStatus = event.old_chat_member?.status || "unknown";
  const newStatus = event.new_chat_member?.status || "unknown";
  const target = event.new_chat_member?.user;
  const targetId = target?.id || null;
  let action = kind;
  let details = `${oldStatus} → ${newStatus}`;
  if (kind === "bot_status_changed") {
    action = ["left", "kicked"].includes(newStatus) ? "bot_removed" : "bot_status_changed";
    details = `Bot status: ${oldStatus} → ${newStatus}`;
  } else if (newStatus === "administrator") {
    action = "admin_promoted";
    details = `${target?.username ? `@${target.username}` : targetId} promoted to administrator`;
  } else if (oldStatus === "administrator" && newStatus !== "administrator") {
    action = "admin_demoted";
    details = `${target?.username ? `@${target.username}` : targetId} demoted from administrator`;
  } else if (newStatus === "restricted") {
    action = "member_restricted";
    details = `${target?.username ? `@${target.username}` : targetId} restricted`;
  } else if (oldStatus === "restricted" && newStatus === "member") {
    action = "member_unrestricted";
    details = `${target?.username ? `@${target.username}` : targetId} unrestricted`;
  }
  await auditAction(env, { chat: event.chat, from: event.from }, action, targetId, details);
  // Member-tag bookkeeping: Telegram drops the native tag on leave/ban/kick,
  // so clear the applied record then and silently reapply the earned tag when
  // the user is a regular member again. This chat_member path covers manual
  // bans, bot /ban /kick, spam auto-kick, foreign-script auto-ban and the
  // group-bot guardian ban alike. Admins/creators are skipped (custom titles).
  if (kind === "member_status_changed" && target && !target.is_bot) {
    const transition = memberTagTransition(oldStatus, newStatus, { isMember: Boolean(event.new_chat_member?.is_member) });
    if (transition === "clear") await clearAppliedMemberTag(env, event.chat.id, target.id);
    else if (transition === "reapply") await reapplyEarnedMemberTag(env, event.chat.id, target);
    else if (transition === "skip-admin") {
      await env.DB.prepare("UPDATE group_member_activity SET tag_needs_reapply=0 WHERE group_chat_id=? AND user_id=?")
        .bind(String(event.chat.id), String(target.id)).run().catch(() => {});
    }
  }
}

async function deleteAfterDelay(env, chatId, messageId, milliseconds) {
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
  try { await telegram(env, "deleteMessage", { chat_id: chatId, message_id: messageId }); } catch (error) { console.log("Delayed delete skipped", error?.message || "unknown error"); }
}

function telegramPathAllowed(url) {
  const match = String(url || "").match(/(?:https?:\/\/)?(?:www\.)?t\.me\/([^\s/?#]+)/i);
  return Boolean(match && match[1].toLowerCase() === "thebookr");
}

async function linkAllowed(env, url) {
  try {
    const parsed = new URL(String(url).trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "facebook.com" || host.endsWith(".facebook.com") || host === "fb.watch") return true;
    if (host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be") return true;
    if (host === "twitter.com" || host.endsWith(".twitter.com") || host === "x.com" || host.endsWith(".x.com")) return true;
    if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return true;
    if (host === "saroatsin.com" || host.endsWith(".saroatsin.com")) return true;
    if (host === "whispermmepub.github.io" && parsed.pathname.toLowerCase().startsWith("/review/")) return true;
    const allowedDomains = await loadAllowedLinkDomains(env);
    if ([...allowedDomains].some((domain) => host === domain || host.endsWith(`.${domain}`))) return true;
    return telegramPathAllowed(url);
  } catch {
    return false;
  }
}

function forwardedChat(message) {
  return message?.forward_origin?.chat || message?.forward_from_chat || null;
}

async function hasGroupAdminPrivilege(env, message) {
  if (message.sender_chat?.id && String(message.sender_chat.id) === String(message.chat?.id)) return true;
  if (await isBotAdmin(env, message.from)) return true;
  try {
    const status = (await telegram(env, "getChatMember", { chat_id: message.chat.id, user_id: message.from.id })).result?.status;
    return ["administrator", "creator"].includes(status);
  } catch { return false; }
}

async function enforceForwardPolicy(env, message) {
  if (!isGroupMessage(message) || !message.from || await hasGroupAdminPrivilege(env, message)) return false;
  const origin = forwardedChat(message);
  const originUsername = String(origin?.username || "").toLowerCase();
  const isForwarded = Boolean(message.forward_origin || message.forward_from_chat || message.forward_from || message.is_automatic_forward);
  const text = `${message.text || ""}\n${message.caption || ""}`;
  const links = text.match(/https?:\/\/[^\s<>()]+/gi) || [];
  const telegramLinks = links.filter((link) => /(?:https?:\/\/)?(?:www\.)?t\.me\//i.test(link));
  const fromOtherChat = Boolean(origin && originUsername !== "thebookr");
  const hasOtherTelegramLink = telegramLinks.some((link) => !telegramPathAllowed(link));
  const linkResults = await Promise.all(links.map(async (link) => ({ link, allowed: await linkAllowed(env, link) })));
  const hasDisallowedLink = linkResults.some((item) => !item.allowed);
  const hasLinks = links.length > 0;
  const allLinksAllowed = hasLinks && linkResults.every((item) => item.allowed);
  const allowedBookRForward = Boolean(origin && originUsername === "thebookr");
  // TheBookR forwards and messages containing only allowlisted links are allowed.
  // Other forwards are removed.
  if (allLinksAllowed) return false;
  if (!isForwarded && !hasOtherTelegramLink && !hasDisallowedLink) return false;
  if (allowedBookRForward && !hasOtherTelegramLink && !hasDisallowedLink) return false;
  try { await telegram(env, "deleteMessage", { chat_id: message.chat.id, message_id: message.message_id }); } catch (error) { console.log("Policy delete failed", error?.message || "unknown error"); }
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("INSERT INTO forward_violations(group_chat_id,user_id,count,last_violation) VALUES(?,?,1,?) ON CONFLICT(group_chat_id,user_id) DO UPDATE SET count=count+1,last_violation=excluded.last_violation")
    .bind(message.chat.id, message.from.id, now).run();
  const violation = await env.DB.prepare("SELECT count FROM forward_violations WHERE group_chat_id=? AND user_id=?").bind(message.chat.id, message.from.id).first();
  const count = Number(violation?.count || 1);
  const displayName = [message.from.first_name, message.from.last_name].filter(Boolean).join(" ") || message.from.username || "User";
  const userLabel = `<a href="tg://user?id=${message.from.id}">${escapeHtml(displayName)}</a>`;
  const accountInfo = `👤 အကောင့်: ${userLabel}\n🆔 ID: <code>${escapeHtml(message.from.id)}</code>\n${message.from.username ? `🔹 Username: <code>@${escapeHtml(message.from.username)}</code>` : "🔹 Username: <i>မရှိပါ</i>"}`;
  await auditAction(env, message, "unauthorized_forward_deleted", message.from.id, `${count}/4`);
  if (count >= 4) {
    try {
      await telegram(env, "banChatMember", { chat_id: message.chat.id, user_id: message.from.id, revoke_messages: true });
      await auditAction(env, message, "user_banned_after_four_violations", message.from.id, "four-strike forward policy");
      await sendMessage(env, message.chat.id, `🚫 <b>စည်းကမ်းချိုးဖောက်မှု — Ban လုပ်ပြီးပါပြီ</b>\n${accountInfo}\n\nခွင့်မပြုထားတဲ့ forward/link ကို ${count} ကြိမ် ပို့ထားလို့ group မှ ဖယ်ရှားပြီး ban လုပ်ထားပါတယ်။ ပြန်ဝင်လို့မရတော့ပါ။`);
    } catch (error) { console.log("Four-strike removal failed", error?.message || "unknown error"); }
  } else {
    await sendMessage(env, message.chat.id, `⚠️ <b>စည်းကမ်းချိုးဖောက်နေပါတယ်</b>\n${accountInfo}\n\nခွင့်မပြုထားတဲ့ bot/channel forward သို့မဟုတ် link ဖြစ်လို့ message ကို ဖျက်လိုက်ပါတယ်။\nသတိပေးချက်: <b>${count}/4</b>\n4 ကြိမ်ပြည့်ရင် group မှ ဖယ်ရှားပါမယ်။\nခွင့်ပြုထားသော source: https://t.me/TheBookR`);
  }
  return true;
}


const ADMIN_HELP_TEXT = `<b>📚 စာအုပ်ရှာဖွေရေး Bot — အသုံးပြုနည်း</b>

<b>🔎 စာအုပ်ရှာရန်</b>
<code>/search စာအုပ်နာမည် သို့မဟုတ် စာရေးသူ</code>
<code>/find စာအုပ်နာမည် သို့မဟုတ် စာရေးသူ</code>
စာရေးသူ၊ စာအုပ်နာမည်၊ category ကို တိုက်ရိုက်ပို့ပြီးလည်း ရှာနိုင်ပါတယ်။
စာလုံးပေါင်းနည်းနည်းမှားရင် အနီးစပ်ဆုံးစာအုပ်ကို အတည်ပြုရန် ပြပေးပါမယ်။
<code>/authors</code> — စာရေးသူစာရင်း (တစ်မျက်နှာ ၁၀ ယောက်)
<code>/books</code> — စာအုပ်စာရင်း (တစ်မျက်နှာ ၁၀ အုပ်)
<code>/category</code> — စာအုပ်အမျိုးအစားအလိုက် အရေအတွက်
<code>/stats</code> — catalog အခြေအနေ
<code>/top</code> — ဒီနေရာမှာ လူအများဆုံးရှာထားသော စာရေးသူ/စာအုပ်နာမည်များ\nChannel Direct Message မှာ “မင်္ဂလာပါ” လို့ ပို့ရင် Menu ခလုတ်တွေ ပေါ်ပြီး စာအုပ်အမှတ်မထင်၊ ကိုယ့်စာအုပ်စင်၊ လူကြိုက်များစာအုပ်တွေကို ခလုတ်နှိပ်ရုံနဲ့ ကြည့်နိုင်ပါတယ်။ စာအုပ်ရှာတွေ့ရင် “❤️ သိမ်းထားမယ်” ခလုတ်နဲ့ စင်ထဲ သိမ်းထားနိုင်ပါတယ်။\nChannel Direct Message မှာ စာအုပ်မတွေ့ရင် “🔔 ရလာရင် အကြောင်းကြားပါ” ခလုတ်နဲ့ တောင်းထားနိုင်ပြီး channel မှာ တင်လိုက်တဲ့အခါ အဲဒီ Channel Direct Message မှာပဲ အသိပေးပါမယ်။ တောင်းထားတာတွေကို Channel Direct Message Menu &gt; 🔔 တောင်းထားတဲ့စာအုပ်များ ကနေ ကြည့်/ပယ်ဖျက်နိုင်ပါတယ်။
Bot DM catalog search ကို Settings မှာ ဖွင့်/ပိတ်နိုင်ပါတယ်။ ပိတ်ထားလျှင် Channel Direct Message — https://t.me/TheBookR?direct မှာ ရှာပါ။

<b>🤖 AI အမေးအဖြေ</b>
Group မှာ <code>@wowgeminiai_bot မေးခွန်း</code> သို့မဟုတ် message အစမှာ <code>/</code> ခံပြီး မေးမှ AI ဖြေပါမယ်။ Bot ရဲ့အဖြေကို reply လုပ်ပြီး ဆက်မေးနိုင်ပါတယ်။ Member တစ်ယောက်နဲ့တစ်ယောက် reply လုပ်တာကို bot မဝင်ဖြေပါ။
Bot DM နဲ့ Channel Direct Message မှာ စာအုပ်ရှာမေးခွန်းမဟုတ်တဲ့ စာသားမေးခွန်းကို AI ဖြေပါမယ်။
User တစ်ယောက်လျှင် တစ်နေ့ AI မေးခွန်း ၁၅ ကြိမ်။ Bot owner က အကန့်အသတ်မရှိပါ။
Channel Direct Message မှာ စာအုပ်ရှာဖွေမှု တစ်ယောက်လျှင် တစ်နေ့ ၁၀ ကြိမ်။ Bot DM search က အကန့်အသတ်မရှိပါ။
Channel Direct Message နှင့် Bot DM search ကို တစ်ယောက်လျှင် တစ်နေ့ ၁၀ ကြိမ် ကန့်သတ်ရန် <code>/searchquota on</code>၊ ပိတ်ရန် <code>/searchquota off</code>
<code>/premium @username</code> သို့မဟုတ် <code>/premium Telegram_ID</code> — DM နှစ်မျိုးလုံးတွင် search unlimited ပေးရန်
<code>/delpremium @username</code> သို့မဟုတ် <code>/delpremium Telegram_ID</code> — search premium ပြန်ဖြုတ်ရန်
Owner သည် <code>/unlimit @username</code> သို့မဟုတ် <code>/unlimit Telegram_ID</code> ဖြင့် user တချို့ကို unlimited ပြုလုပ်နိုင်ပြီး <code>/limit</code> ဖြင့် ပုံမှန် limit ပြန်ထားနိုင်ပါတယ်။
ပုံ၊ video၊ file၊ voice၊ sticker များကို AI ဆီ မပို့ပါ။

<b>💾 Offline အမေးအဖြေ (FAQ)</b>
AI မလိုဘဲ သတ်မှတ်ထားတဲ့အဖြေကို ချက်ချင်းပြန်စေဖို့ သုံးပါတယ်။ FAQ အဖြေက Group၊ Bot DM၊ Channel DM အားလုံးမှာ အလုပ်လုပ်ပြီး ထည့်/ဖျက်ရန် owner private DM ကို သုံးပါ။
<code>/faqadd မေးခွန်း | ပြန်ဖြေစေချင်တဲ့စာ</code>
ဥပမာ — <code>/faqadd စာအုပ်ဖိုင်ရလား | ရပါတယ်ရှင်။ စာအုပ်နာမည်လေး ပြောပေးပါနော်။</code>
<code>/teach မေးခွန်း | သင်ပေးလိုသောအဖြေ</code> — သင့်အဖြေပုံစံကို အတည်ပြုပြီး သင်ပေးရန်
<code>/teachlist</code> — သင်ပေးထားသော Q&amp;A စာရင်း
<code>/teachdel ID</code> — သင်ပေးထားသော Q&amp;A ဖျက်ရန်
<code>/faqlist</code> — ထည့်ထားတဲ့ FAQ အားလုံးကြည့်ရန်
<code>/faqdel ID</code> — FAQ ဖျက်ရန် (ဥပမာ <code>/faqdel 3</code>)
<code>/faq</code> — <code>/faqadd</code> နဲ့ အတူတူ

<b>📖 EPUB ဖတ်ရန်</b>
Android ဖုန်းမှာ EPUB ကို download လုပ်ပြီး WoW Reader နဲ့ ဖတ်နိုင်ပါတယ်။ Channel Direct Message Menu ထဲက “📱 App အသုံးပြုနည်း” ခလုတ်နှိပ်ရင် ဒါမှမဟုတ် “app ဘယ်လိုသုံးရမလဲ” လို့ မေးရင် အသုံးပြုနည်း အဆင့်ဆင့် ပြပေးပါမယ်။
<a href="https://play.google.com/store/apps/details?id=com.whisper.wowreader">📲 WoW Reader Download</a>

<b>👤 Owner/Admin</b>
<code>/myid</code> — ကိုယ့် Telegram ID ကြည့်ရန်
<code>/id</code> — Member message ကို reply လုပ်ပြီး member ID ကြည့်ရန်
<code>/gpid</code> — ဒီ group ရဲ့ Telegram ID ကြည့်ရန်
<code>/aicheck</code> — Gemini/Groq/ChatGPT status စစ်ရန်
<code>/workerlimit</code> — Cloudflare Worker ယနေ့ request limit/အသုံးပြုမှု စစ်ရန်
<code>/refreshwebhook</code> — webhook refresh လုပ်ရန်
<code>/add ID သို့မဟုတ် @username</code> — bot admin ထည့်ရန်
<code>/add စာရေးသူ - စာအုပ်နာမည် - အမျိုးအစား - စာအုပ်လင့်</code> — စာအုပ်ထည့်ရန်
<code>/admins</code> — bot admin စာရင်း
<code>/usercount</code> / <code>/users</code> — user အရေအတွက်
<code>/block ID သို့မဟုတ် @username</code> — Bot အသုံးပြုခွင့်ပိတ်ရန်
<code>/unblock ID သို့မဟုတ် @username</code> — Bot block ပြန်ဖွင့်ရန်
<code>/blocked</code> — Bot blocklist ကြည့်ရန်
<code>/settings</code> — Bot Settings (Rich ခလုတ်များ)\n<code>/adminhelp</code> — ဒီ admin စာရင်း (owner သာ)\n<code>/missing</code> — မတွေ့သေးလို့ တောင်းထားတဲ့ စာအုပ်စာရင်း စစ်ရန် (Bot owner / group admin သာ၊ group နဲ့ Bot DM မှာ သုံးနိုင်ပါတယ်)\n<code>/connects</code> — Secretary connection စာရင်း
<code>/merge နာမည်၁+နာမည်၂</code> — ကလောင်အမည်များ ချိတ်ရန်
<code>/delete စာအုပ်နာမည်</code> — catalog စာအုပ်ဖျက်ရန်
<code>/linkallow https://example.com</code> — group မှာ link domain ခွင့်ပြုရန်
<code>/linkallows</code> — ခွင့်ပြုထားသော link domain စာရင်းကြည့်ရန်
<code>/linkdel https://example.com</code> — ခွင့်ပြု link domain ဖျက်ရန်

<b>📥 Channel မှ စာအုပ်အသစ်ထည့်ရန်</b>
EPUB file သို့မဟုတ် သတ်မှတ်ထားတဲ့စာသား format ကို ချိတ်ထားတဲ့ channel မှာ တင်လိုက်ရုံနဲ့ catalog ထဲ အလိုအလျောက် ထည့်ပေးပါမယ်။ KFX ဖိုင်ကို မယူပါ။

<b>🛡️ Group စီမံခန့်ခွဲမှု</b>
Admin command များကို target member message ကို reply လုပ်ပြီး သုံးနိုင်ပါတယ်။
<code>/ban</code>, <code>/kick</code>, <code>/mute 1h</code>
သို့မဟုတ် <code>/ban @username</code>, <code>/mute @username 2h</code>
<code>/rules</code> — group စည်းကမ်းကြည့်ရန်
<code>/setrules စည်းကမ်းစာ</code> — စည်းကမ်းသတ်မှတ်ရန်
<code>/clearrules</code> — စည်းကမ်းဖျက်ရန်
<code>/report</code> — message ကို report လုပ်ရန်
<code>/purge</code> — reply လုပ်ထားသော message များဖျက်ရန်
<code>/check bot</code> — ဒီ Group ထဲရှိ bot စာရင်းကို စစ်ရန် (group admin/bot admin)
<code>/ban</code>, <code>/unban</code>, <code>/kick</code>, <code>/remove</code>
<code>/mute</code>, <code>/unmute</code>

<b>🏷️ စာအုပ်အမျိုးအစား</b>
EPUB file caption/filename: <code>စာအုပ်နာမည် - စာရေးသူ - အမျိုးအစား</code>
Channel text: <code>စာရေးသူ - စာအုပ်နာမည် - အမျိုးအစား - စာအုပ်လင့်</code>
အမျိုးအစားနဲ့ရှာရန်: <code>/search ဘာသာပြန်</code>

<b>🔐 Personal Secretary Mode</b>
Telegram Business account နဲ့ ချိတ်ထားတဲ့ customer chat များကို auto reply ပြန်ပေးနိုင်ပါတယ်။ Customer မေးခွန်းကို FAQ၊ စာအုပ်နာမည်/စာရေးသူ အတိအကျကိုက်ရင် catalog ရလဒ်၊ မဟုတ်ရင် AI နဲ့ auto reply ပြန်ပေးပါမယ်။ တစ်နာရီ အကြိမ်ကန့်သတ်ချက်ကို Settings မှာ ပြောင်းနိုင်ပါတယ်။

Group ထဲမှာ ရိုးရိုးစကားဝိုင်းကို bot က မဖြေပါ။ Settings ထဲက “👥 Group ထဲ စာအုပ်ရှာခွင့်” ဖွင့်ထားရင် စာအုပ်နာမည်/စာရေးသူနာမည် အတိအကျ ကိုက်တဲ့အခါ mention မပါလည်း စာအုပ် ပြပေးပါတယ် (ပုံမှန်အားဖြင့် ပိတ်ထားပါတယ်)။ အခြားရှာဖွေမှုနဲ့ AI မေးခွန်းကတော့ bot ကို mention လုပ်တာ၊ bot စာကို reply လုပ်တာ၊ ဒါမှမဟုတ် / နဲ့ စမေးတာမှသာ ဖြေပါတယ်။`;

async function sendAdminHelp(env, message, page = 0, editMessageId = null) {
  const chunks = chunkHelpText(ADMIN_HELP_TEXT, 3200);
  const safePage = Math.max(0, Math.min(Number(page) || 0, chunks.length - 1));
  const nav = [];
  if (safePage > 0) nav.push({ text: "⬅️ နောက်ပြန်", callback_data: `adminhelp:${safePage - 1}` });
  if (safePage < chunks.length - 1) nav.push({ text: "ရှေ့ဆက် ➡️", callback_data: `adminhelp:${safePage + 1}` });
  const text = `${chunks[safePage]}\n\n<i>စာမျက်နှာ ${safePage + 1}/${chunks.length}</i>`;
  const extra = nav.length ? { reply_markup: { inline_keyboard: [nav] } } : {};
  return editMessageId
    ? editMessage(env, message.chat.id, editMessageId, text, extra).catch(() => null)
    : sendMessage(env, message.chat.id, text, extra);
}

async function sendUserHelp(env, message, cleanup = {}) {
  const chatType = searchChatType(message);
  const paragraphs = [
    "စာအုပ်နာမည် ဒါမှမဟုတ် စာရေးသူနာမည်ကို ဒီအတိုင်း ရေးပို့လိုက်ရုံနဲ့ ရှာပေးပါတယ်ရှင်။ စာလုံးပေါင်း နည်းနည်းမှားရင်လည်း အနီးစပ်ဆုံး ပြပေးပါမယ်။",
    "Channel Direct Message မှာ “မင်္ဂလာပါ” လို့ ပို့ရင် Menu ပေါ်လာပြီး 🎲 စာအုပ်အမှတ်မထင်၊ ❤️ ကိုယ့်စာအုပ်စင်၊ 🔥 လူကြိုက်များစာအုပ်များ၊ 🔔 တောင်းထားတဲ့စာအုပ်များ၊ 👤 စောင့်ကြည့်ထားတဲ့ စာရေးဆရာများ၊ 📱 App အသုံးပြုနည်း တို့ကို ခလုတ်နှိပ်ရုံနဲ့ ကြည့်နိုင်ပါတယ်။",
    "စာအုပ်တွေ့ရင် “❤️ သိမ်းထားမယ်” ခလုတ်နဲ့ စင်ထဲ သိမ်းထားနိုင်ပြီး နောက်နေ့ ထပ်မရှာဘဲ စင်က ပြန်ဖွင့်နိုင်ပါတယ်။ မတွေ့တဲ့စာအုပ်ကို “🔔 ရလာရင် အကြောင်းကြားပါ” နဲ့ တောင်းထားနိုင်ပါတယ်။",
    "စာရေးဆရာနာမည် ရှာတွေ့ရင် “🔔 စာအုပ်အသစ် ရရင် အကြောင်းကြားပါ” ခလုတ်နဲ့ စာရေးဆရာကို စောင့်ကြည့်ထားနိုင်ပြီး စာအုပ်အသစ် တင်လိုက်တဲ့အခါ Channel Direct Message မှာ အသိပေးပါမယ်။",
    "EPUB ဖတ်ဖို့ “app ဘယ်လိုသုံးရမလဲ” လို့ မေးလိုက်ရင် အဆင့်ဆင့် ပြပေးပါမယ်။",
  ];
  const buttonRows = [];
  if (chatType === "channel_dm" && channelMenuEnabled(env)) buttonRows.push([menuHomeButton()]);
  buttonRows.push([
    { text: "✍️ စာရေးသူများ", callback_data: "help_authors" },
    { text: "📚 စာအုပ်များ", callback_data: "help_books" },
  ]);
  if (richSearchEnabled(env, chatType)) {
    const blocks = [{ type: "heading", size: 2, text: "📚 အသုံးပြုနည်း" }];
    for (const text of paragraphs) blocks.push({ type: "paragraph", text });
    for (const row of buttonRows) blocks.push({ type: "buttons", align: "center", buttons: row });
    try {
      return await sendRichMessage(env, message.chat.id, { blocks, is_rtl: false }, cleanup);
    } catch (error) {
      console.error("Rich user help failed; using HTML fallback", error?.message || "unknown error");
    }
  }
  return sendMessage(env, message.chat.id,
    `<b>📚 အသုံးပြုနည်း</b>\n\n${paragraphs.map((text) => escapeHtml(text)).join("\n\n")}`,
    { ...cleanup, reply_markup: { inline_keyboard: buttonRows } });
}

async function handleCommand(env, message) {
  const text = String(message.text || "").trim();
  const [rawCommand, ...args] = text.split(/\s+/);
  const command = rawCommand.split("@")[0].toLowerCase();
  const query = args.join(" ").trim();
  const chatId = message.chat.id;
  const cleanup = { ...(isGroupMessage(message) ? { __deleteAfterSeconds: resultDeleteSeconds(env) } : {}), ...directMessageExtra(message) };
  const reply = (text, extra = {}) => sendMessage(env, chatId, text, { ...cleanup, ...extra });
  if (await handleGuardianCommand(env, message, command, args, reply)) return null;
  if (command === "/settings") {
    const allowedChat = message.chat.type === "private" || isGroupMessage(message);
    if (!allowedChat || !(await isBotAdmin(env, message.from))) return reply("ဒီ Settings ကို Bot owner သို့မဟုတ် Bot admin ပဲ အသုံးပြုနိုင်ပါတယ်။");
    return settingsMenu(env, message);
  }
  if (command === "/check" && String(args[0] || "").toLowerCase() === "bot") return checkGroupBots(env, message, reply);
  if (["/on", "/morningon", "/morningoff"].includes(command)) {
    if (message.chat.type !== "private" || !(await isAdmin(env, message.from))) return reply("ဒီ Settings command တွေကို Bot owner က private DM မှာပဲ သုံးနိုင်ပါတယ်။");
    await setRuntimeSetting(env, "morning", command !== "/morningoff", message.from.id);
    return reply(command === "/morningoff" ? "✅ Group Morning Greeting ကို ပိတ်ပြီးပါပြီ။" : "✅ Group Morning Greeting ကို ဖွင့်ပြီးပါပြီ။");
  }
  if (command === "/refreshwebhook") {
    if (message.chat.type !== "private" || !(await isAdmin(env, message.from))) return reply("ဒီ command ကို ပိုင်ရှင်က သီးသန့်စကားဝိုင်းကနေသာ အသုံးပြုနိုင်ပါတယ်။");
    try {
      await ensureWebhook(env);
      return reply("✅ Webhook ကို အသစ်ပြင်ဆင်ပြီးပါပြီ။ အခု inline ရှာဖွေမှုကို သုံးနိုင်ပါပြီ။");
    } catch (error) {
      console.error("Webhook refresh failed", error?.message || "unknown error");
      return reply("Webhook ကို အသစ်ပြင်ဆင်လို့ မရသေးပါ။ ခဏစောင့်ပြီး ပြန်စမ်းပါ။");
    }
  }
  if (["/searchquota", "/searchlimit"].includes(command)) {
    if (message.chat.type !== "private" || !(await isBotAdmin(env, message.from))) return reply("ဒီ command ကို Bot owner သို့မဟုတ် Bot admin က Bot DM မှာပဲ သုံးနိုင်ပါတယ်။");
    const mode = String(args[0] || "").toLowerCase();
    if (!["on", "off"].includes(mode)) return reply("သုံးပုံ: <code>/searchquota on</code> သို့မဟုတ် <code>/searchquota off</code>\n\nဖွင့်ထားလျှင် Bot DM နှင့် Channel Direct Message တွင် user တစ်ယောက်လျှင် တစ်နေ့ ၁၀ ကြိမ် search limit ရှိပါမယ်။");
    const enabled = mode === "on";
    await setRuntimeSetting(env, "search_quota", enabled, message.from.id);
    return reply(enabled
      ? `✅ Search limit ကို ဖွင့်ပြီးပါပြီ။ Bot DM မှာ ပုံမှန် user တစ်ယောက်လျှင် တစ်နေ့ ၁၀ ကြိမ်၊ Channel Direct Message မှာ group member မဟုတ်သူ ${nonMemberDailySearchLimit(env)} ကြိမ်သာ ရှာနိုင်ပါမယ်။ Bookish Discussion Group member များက Channel Direct Message မှာ unlimited ရှာနိုင်ပါမယ်။`
      : "✅ Bot DM နှင့် Channel Direct Message search quota ကို ပိတ်ပြီးပါပြီ။ Search ကို အကန့်အသတ်မရှိ သုံးနိုင်ပါမယ်။");
  }
  if (command === "/aicheck") {
    if (message.chat.type !== "private" || !(await isAdmin(env, message.from))) return reply("ဒီ command ကို owner admin က private DM မှာပဲ သုံးနိုင်ပါတယ်။");
    const gemini = await probeAiProvider(env.AI_API_URL || "https://api.openai.com/v1/chat/completions", env.AI_API_KEY, env.AI_MODEL || "gemini-3.8-flash");
    const openai = await probeAiProvider("https://api.openai.com/v1/chat/completions", env.OPENAI_API_KEY, env.OPENAI_MODEL || "gpt-4o-mini");
    const groq = await probeAiProvider("https://api.groq.com/openai/v1/chat/completions", env.GROQ_API_KEY, env.GROQ_MODEL || "qwen/qwen3.8-27b");
    return reply(`<b>AI provider test</b>\nGemini: <code>${escapeHtml(gemini)}</code>\nGroq/Qwen: <code>${escapeHtml(groq)}</code>\nChatGPT: <code>${escapeHtml(openai)}</code>`);
  }
  if (command === "/workerlimit" || command === "/workerusage") {
    const allowed = message.chat.type === "private"
      ? await isAdmin(env, message.from)
      : await isAuthorizedGroupAdmin(env, message);
    if (!allowed) return reply("ဒီ command ကို bot owner ဒါမှမဟုတ် group owner/admin ပဲ သုံးနိုင်ပါတယ်။");
    try {
      const usage = await workerUsageToday(env);
      const remaining = Math.max(0, usage.limit - usage.requests);
      const percent = usage.limit ? ((usage.requests / usage.limit) * 100).toFixed(2) : "0.00";
      return reply(`<b>☁️ Cloudflare Worker ယနေ့အသုံးပြုမှု</b>\n\n📅 UTC နေ့စွဲ: <code>${usage.updatedAt.slice(0, 10)}</code>\n📨 Requests: <b>${usage.requests.toLocaleString()}</b> / <b>${usage.limit.toLocaleString()}</b>\n📊 အသုံးပြုပြီး: <b>${percent}%</b>\n✅ ကျန်ရှိ: <b>${remaining.toLocaleString()}</b> requests\n⚠️ Errors: <b>${usage.errors.toLocaleString()}</b>\n🔁 Subrequests: <b>${usage.subrequests.toLocaleString()}</b>\n\n<i>Free plan limit က account တစ်ခုလုံးအတွက် UTC သန်းခေါင်တိုင်း reset ဖြစ်ပါတယ်။ Cloudflare metrics update မှာ မိနစ်အနည်းငယ် နောက်ကျနိုင်ပါတယ်။</i>`);
    } catch (error) {
      console.error("Worker usage lookup failed", error?.message || "unknown error");
      return reply("Cloudflare Worker usage ကို အခု မစစ်နိုင်သေးပါ။ Metrics API token/permission ကို စစ်ပေးပါရှင်။");
    }
  }
  if ((command === "/start" || command === "/menu") && isChannelDirectMessage(message) && channelMenuEnabled(env)) {
    return sendChannelMenu(env, message);
  }
  if (command === "/adminhelp") {
    if (!(await isAdmin(env, message.from))) return reply("ဒီ command ကို Bot owner ပဲ သုံးနိုင်ပါတယ်ရှင်။");
    if (message.chat.type !== "private") return reply("Admin စာရင်းကို Bot DM မှာပဲ ကြည့်ပေးပါရှင်။");
    return sendAdminHelp(env, message, 0);
  }
  if (command === "/start" || command === "/help") {
    return sendUserHelp(env, message, cleanup);
  }
  if (["/teach", "/teachlist", "/teachdel"].includes(command)) {
    if (message.chat.type !== "private" || !(await isAdmin(env, message.from))) return reply("ဒီ teaching command တွေကို owner admin က private Bot DM မှာပဲ သုံးနိုင်ပါတယ်။");
    if (command === "/teachlist") {
      const rows = await env.DB.prepare("SELECT id,trigger,answer FROM owner_taught_answers ORDER BY id DESC LIMIT 50").all();
      if (!(rows.results || []).length) return reply("သင်ပေးထားတဲ့ Q&amp;A မရှိသေးပါ။");
      const entries = rows.results.map((row) => `<code>${row.id}</code>. <b>${escapeHtml(row.trigger)}</b>\n${escapeHtml(row.answer)}`);
      const chunks = [];
      let current = "";
      for (const entry of entries) {
        const candidate = current ? `${current}\n\n${entry}` : entry;
        if (candidate.length > 3200 && current) {
          chunks.push(current);
          current = entry;
        } else current = candidate;
      }
      if (current) chunks.push(current);
      for (let index = 0; index < chunks.length; index += 1) {
        await sendMessage(env, chatId, `<b>🧠 သင်ပေးထားသော Q&amp;A (${rows.results.length}) — ${index + 1}/${chunks.length}</b>\n\n${chunks[index]}`, cleanup);
      }
      return null;
    }
    if (command === "/teachdel") {
      const id = Number(args[0]);
      if (!Number.isInteger(id)) return reply("သုံးပုံ: <code>/teachdel 1</code>");
      const result = await env.DB.prepare("DELETE FROM owner_taught_answers WHERE id=?").bind(id).run();
      return reply(Number(result?.meta?.changes || 0) ? `✅ သင်ပေးထားသော Q&amp;A #${id} ကို ဖျက်ပြီးပါပြီ။` : `Q&amp;A #${id} မတွေ့ပါ။`);
    }
    const separator = text.indexOf("|");
    if (separator < 0) return reply("သုံးပုံ: <code>/teach မေးခွန်းအပိုင်း | သင်ပေးလိုသောအဖြေ</code>\nဥပမာ: <code>/teach EPUB ကို ဘာနဲ့ဖတ်ရမလဲ | Android ဖုန်းမှာ EPUB file ကို Download ပြီး WoW Reader နဲ့ဖတ်ပါ။</code>");
    const trigger = text.slice(rawCommand.length, separator).trim().replace(/\s+/gu, " ");
    const answer = text.slice(separator + 1).trim();
    if (trigger.length < 2 || answer.length < 2 || trigger.length > 200 || answer.length > 3500) return reply("မေးခွန်းအပိုင်း ၂–၂၀၀ လုံး၊ အဖြေ ၂–၃၅၀၀ လုံးအတွင်း ထည့်ပေးပါ။");
    await env.DB.prepare("INSERT INTO owner_taught_answers(trigger,answer,created_at) VALUES(?,?,?) ON CONFLICT(trigger) DO UPDATE SET answer=excluded.answer,created_at=excluded.created_at").bind(trigger, answer, Math.floor(Date.now() / 1000)).run();
    return reply(`✅ သင့်အဖြေပုံစံကို သင်ပေးပြီးပါပြီ။\nမေးခွန်း: <b>${escapeHtml(trigger)}</b>\nအခြားသူများ ဆင်တူမေးလျှင် ဒီအဖြေပုံစံကို ပြန်သုံးပါမယ်။`);
  }
  if (["/faqadd", "/faq", "/faqdel", "/faqlist"].includes(command)) {
    if (message.chat.type !== "private" || !(await isAdmin(env, message.from))) return reply("ဒီ command ကို owner admin က private DM မှာပဲ သုံးနိုင်ပါတယ်။");
    if (command === "/faqlist") {
      const rows = await env.DB.prepare("SELECT id,trigger,answer FROM secretary_faq ORDER BY id DESC LIMIT 50").all();
      if (!(rows.results || []).length) return reply("FAQ မထည့်ရသေးပါ။");
      const entries = rows.results.map((row) => `<code>${row.id}</code>. <b>${escapeHtml(row.trigger)}</b>\n${escapeHtml(row.answer)}`);
      const chunks = [];
      let current = "";
      for (const entry of entries) {
        const candidate = current ? `${current}\n\n${entry}` : entry;
        if (candidate.length > 3200 && current) {
          chunks.push(current);
          current = entry;
        } else {
          current = candidate;
        }
      }
      if (current) chunks.push(current);
      for (let index = 0; index < chunks.length; index += 1) {
        await sendMessage(env, chatId, `<b>Secretary FAQ (${rows.results.length}) — ${index + 1}/${chunks.length}</b>\n\n${chunks[index]}`, cleanup);
      }
      return null;
    }
    if (command === "/faqdel") {
      const id = Number(args[0]);
      if (!Number.isInteger(id)) return reply("သုံးပုံ: <code>/faqdel 1</code>");
      await env.DB.prepare("DELETE FROM secretary_faq WHERE id=?").bind(id).run();
      return reply(`✅ FAQ #${id} ကို ဖျက်ပြီးပါပြီ။`);
    }
    const separator = text.indexOf("|");
    if (separator < 0) return reply("သုံးပုံ: <code>/faqadd မေးခွန်းအပိုင်း | ပြန်ဖြေစေချင်တဲ့စာ</code>\nဥပမာ: <code>/faqadd စာအုပ်ဖိုင်ရလား | ရပါတယ်ရှင်။ စာအုပ်နာမည်လေး ပြောပေးပါနော်။</code>");
    const trigger = text.slice(rawCommand.length, separator).trim().replace(/\s+/gu, " ");
    const answer = text.slice(separator + 1).trim();
    if (trigger.length < 2 || answer.length < 2 || trigger.length > 200 || answer.length > 3500) return reply("မေးခွန်းအပိုင်း ၂–၂၀၀ လုံး၊ အဖြေ ၂–၃၅၀၀ လုံးအတွင်း ထည့်ပေးပါ။");
    await env.DB.prepare("INSERT INTO secretary_faq(trigger,answer,created_at) VALUES(?,?,?) ON CONFLICT(trigger) DO UPDATE SET answer=excluded.answer,created_at=excluded.created_at").bind(trigger, answer, Math.floor(Date.now() / 1000)).run();
    return reply(`✅ FAQ သိမ်းပြီးပါပြီ။\nမေးခွန်း: <b>${escapeHtml(trigger)}</b>\nအဖြေ: ${escapeHtml(answer)}`);
  }
  if (["/linkallow", "/linkallows", "/linkdel"].includes(command)) {
    if (message.chat.type !== "private" || !(await isAdmin(env, message.from))) return reply("ဒီ command ကို owner/admin က private DM မှာပဲ သုံးနိုင်ပါတယ်။");
    if (command === "/linkallows") {
      const rows = await env.DB.prepare("SELECT domain,created_at FROM allowed_link_domains ORDER BY domain").all();
      if (!(rows.results || []).length) return reply("ခွင့်ပြုထားတဲ့ link domain မရှိသေးပါ။");
      return reply(`<b>🔗 ခွင့်ပြုထားသော link domain များ</b>\n\n${rows.results.map((row, index) => `${index + 1}. <code>${escapeHtml(row.domain)}</code>`).join("\n")}`);
    }
    const domain = normalizeAllowedLinkDomain(args[0] || query);
    if (!domain || !domain.includes(".")) return reply(`သုံးပုံ: <code>${command} https://example.com</code>`);
    if (command === "/linkdel") {
      await env.DB.prepare("DELETE FROM allowed_link_domains WHERE domain=?").bind(domain).run();
      await loadAllowedLinkDomains(env, true);
      return reply(`✅ ခွင့်ပြု link ထဲက <code>${escapeHtml(domain)}</code> ကို ဖျက်ပြီးပါပြီ။`);
    }
    await env.DB.prepare("INSERT OR IGNORE INTO allowed_link_domains(domain,added_by,created_at) VALUES(?,?,?)").bind(domain, String(message.from?.id || ""), Math.floor(Date.now() / 1000)).run();
    await loadAllowedLinkDomains(env, true);
    return reply(`✅ <code>${escapeHtml(domain)}</code> ကို group link ခွင့်ပြုစာရင်းထဲ ထည့်ပြီးပါပြီ။`);
  }
  if (command === "/add") {
    if (message.chat.type !== "private" || !(await isAdmin(env, message.from))) return reply("ဒီ command ကို owner admin က private DM မှာပဲ သုံးနိုင်ပါတယ်။");
    const addParts = splitMetadataParts(query);
    if (addParts.length >= 4 && /https?:\/\/\S+/iu.test(addParts[3])) {
      const link = cleanMetadataLink(addParts[3]);
      const record = { author: addParts[0], title: addParts[1], category: normalizeBookCategory(addParts[2]), link };
      await saveRecords(env, chatId, message.message_id, [record], query, { notifyMissing: true });
      return reply(`✅ စာအုပ် catalog ထဲ ထည့်ပြီးပါပြီ။\n✍️ ${escapeHtml(record.author)}\n📖 ${escapeHtml(record.title)}\n🏷️ ${escapeHtml(record.category || "အမျိုးအစား မသတ်မှတ်ရသေးပါ")}`);
    }
    const target = await resolveUserId(env, args[0]);
    if (!target) return reply("သုံးပုံ: /add <Telegram ID သို့မဟုတ် @username>\nUsername ကိုရှာရန် အဲဒီ user က bot ကို အရင် message ပို့ထားရပါမယ်။");
    await env.DB.prepare("INSERT OR REPLACE INTO bot_admins(user_id,username,added_by,created_at) VALUES(?,?,?,?)").bind(target, String(args[0] || "").replace(/^@/, ""), message.from.id, Math.floor(Date.now() / 1000)).run();
    return reply(`✅ Bot admin ထည့်ပြီးပါပြီ။\nUser: <code>${escapeHtml(target)}</code>`);
  }
  if (command === "/merge") {
    if (message.chat.type !== "private" || !(await isAdmin(env, message.from))) return reply("ဒီ command ကို owner admin က private DM မှာပဲ သုံးနိုင်ပါတယ်။");
    const names = [...new Map(query.split("+").map((name) => name.trim().replace(/\s+/gu, " ")).filter(Boolean).map((name) => [normalize(name), name])).values()];
    if (names.length < 2 || names.length > 10 || names.some((name) => name.length > 100)) {
      return reply("သုံးပုံ: <code>/merge မင်းကျော်+ကျော်လှိုင်ဦး</code>\nနာမည်အသစ် ထပ်ထည့်ရန်: <code>/merge မင်းကျော်+ကျော်လှိုင်ဦး+ကိုကျော်</code>");
    }
    try {
      const mergedNames = await mergeAuthorAliases(env, names);
      return reply(`✅ <b>ကလောင်အမည်များကို ချိတ်ဆက်ပြီးပါပြီ</b>\nအုပ်စု: <b>${escapeHtml(mergedNames.join("/"))}</b>\nယခု အုပ်စုထဲရှိ မည်သည့်အမည်ဖြင့်မဆို ရှာလျှင် ဆက်စပ်စာအုပ်များကို ပြပေးပါမည်။`);
    } catch (error) {
      console.log("Author alias merge failed", error?.message || "unknown error");
      return reply("ကလောင်အမည်များကို ချိတ်ဆက်ရာတွင် အမှားဖြစ်သွားပါတယ်။ ခဏကြာပြီး ပြန်စမ်းပါ၊ သို့မဟုတ် ပိုင်ရှင်အကောင့်မှ သုံးနေကြောင်း စစ်ဆေးပါ။");
    }
  }
  if (command === "/del" || command === "/delete") return handleDeleteCommand(env, message, query, reply);
  if (command === "/admins") {
    if (message.chat.type !== "private" || !(await isAdmin(env, message.from))) return reply("ဒီ command ကို owner admin က private DM မှာပဲ သုံးနိုင်ပါတယ်။");
    const rows = await env.DB.prepare("SELECT user_id,username FROM bot_admins ORDER BY created_at").all();
    const list = (rows.results || []).map((row, index) => `${index + 1}. <code>${row.user_id}</code>${row.username ? ` @${escapeHtml(row.username)}` : ""}`).join("\n");
    return reply(`<b>Bot Admin များ</b>\nOwner: <code>${escapeHtml(adminId(env))}</code>${list ? `\n${list}` : "\nထပ်ထည့်ထားတဲ့ admin မရှိသေးပါ။"}`);
  }
  if (["/usercount", "/users"].includes(command)) {
    if (message.chat.type !== "private" || !(await isAdmin(env, message.from))) return reply("ဒီ command ကို owner admin က private DM မှာပဲ သုံးနိုင်ပါတယ်။");
    const row = await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN username <> '' THEN 1 ELSE 0 END) AS with_username, MAX(updated_at) AS last_active FROM known_users").first();
    const latest = await env.DB.prepare("SELECT user_id,username,first_name,updated_at FROM known_users ORDER BY updated_at DESC LIMIT 10").all();
    const blocks = [
      { type: "heading", size: 2, text: "👥 Bot အသုံးပြုသူစာရင်း" },
      { type: "paragraph", text: `စုစုပေါင်း message ပို့ဖူးသူ — ${Number(row?.total || 0)} ယောက်\nUsername ရှိသူ — ${Number(row?.with_username || 0)} ယောက်\nနောက်ဆုံး activity — ${String(row?.last_active || "မရှိသေးပါ")}` },
      { type: "paragraph", text: "နောက်ဆုံး activity ရှိသူများ" },
    ];
    for (const [index, user] of (latest.results || []).entries()) {
      const display = user.username ? `@${user.username}` : (user.first_name || "အမည်မသိ");
      blocks.push({ type: "paragraph", text: `${index + 1}. ${display}\nID: ${user.user_id}\n${user.updated_at || ""}` });
    }
    blocks.push({ type: "paragraph", text: "ဒီစာရင်းက bot ကို message ပို့ဖူးသူတွေကိုပဲ တွက်ထားတာဖြစ်ပြီး group member အားလုံးကို မတွက်ထားပါ။" });
    if (richSearchEnabled(env, "private")) {
      try { return await sendRichMessage(env, chatId, { blocks, is_rtl: false }, cleanup); } catch (error) { console.error("Rich users page failed", error?.message || "unknown error"); }
    }
    return reply(`<b>👥 Bot အသုံးပြုသူစာရင်း</b>\n\nစုစုပေါင်း message ပို့ဖူးသူ: <b>${Number(row?.total || 0)}</b> ယောက်\nUsername ရှိသူ: <b>${Number(row?.with_username || 0)}</b> ယောက်\nနောက်ဆုံး activity: <code>${escapeHtml(row?.last_active || "မရှိသေးပါ")}</code>`);
  }
  if (["/premium", "/delpremium"].includes(command)) {
    if (message.chat.type !== "private" || !(await isBotAdmin(env, message.from))) return reply("ဒီ command ကို Bot owner သို့မဟုတ် Bot admin က Bot DM မှာပဲ သုံးနိုင်ပါတယ်။");
    const target = await resolveUserId(env, args[0]);
    if (!target) return reply(`သုံးပုံ: <code>${command} Telegram_ID</code> သို့မဟုတ် <code>${command} @username</code>\nဥပမာ: <code>/premium @username</code>\n\nUsername ကို bot က မသိသေးရင် အဲဒီ user ရဲ့ message ကို reply လုပ်ပြီး command ကို ထပ်သုံးပါ။`);
    if (target === adminId(env)) return reply("Bot owner က Channel Direct Message search ကို အကန့်အသတ်မရှိ သုံးနိုင်ပြီးသားပါ။");
    const known = await env.DB.prepare("SELECT username FROM known_users WHERE user_id=?").bind(target).first();
    if (command === "/premium") {
      await env.DB.prepare("INSERT OR REPLACE INTO channel_search_premium_users(user_id,username,added_by,added_at) VALUES(?,?,?,?)")
        .bind(target, String(known?.username || String(args[0] || "").replace(/^@/, "")), String(message.from.id), Math.floor(Date.now() / 1000)).run();
      return reply(`✅ User <code>${escapeHtml(target)}</code> ကို Channel Direct Message စာအုပ်ရှာဖွေမှု <b>premium / unlimited</b> အဖြစ် သတ်မှတ်ပြီးပါပြီ။`);
    }
    await env.DB.prepare("DELETE FROM channel_search_premium_users WHERE user_id=?").bind(target).run();
    return reply(`✅ User <code>${escapeHtml(target)}</code> ကို Channel Direct Message search premium စာရင်းမှ ဖယ်ပြီးပါပြီ။ ပုံမှန် ၁၀ ကြိမ်/day limit ပြန်သက်ရောက်ပါမယ်။`);
  }
  if (["/unlimit", "/limit"].includes(command)) {
    const ownerOnly = adminId(env) && String(message.from?.id || "") === String(adminId(env));
    if (!ownerOnly || !["private", "group", "supergroup"].includes(message.chat.type)) return reply("ဒီ command ကို Bot owner က private DM သို့မဟုတ် group ထဲမှာပဲ သုံးနိုင်ပါတယ်။");
    let target = await resolveUserId(env, args[0]);
    const repliedUser = message.reply_to_message?.from;
    if (!target && repliedUser?.id) target = String(repliedUser.id);
    if (!target) return reply(`သုံးပုံ: <code>${command} Telegram_ID</code> သို့မဟုတ် <code>${command} @username</code>\nဥပမာ: <code>/unlimit @username</code>\n\nUsername ကို bot က မသိသေးရင် အဲဒီ user ရဲ့ message ကို reply လုပ်ပြီး ဒီ command ကို ထပ်သုံးပါ။`);
    if (target === adminId(env)) return reply("Bot owner ကို quota လွတ်စာရင်းထဲ ထည့်စရာမလိုပါ။ အကန့်အသတ်မရှိပြီးသားပါ။");
    const known = await env.DB.prepare("SELECT username FROM known_users WHERE user_id=?").bind(target).first();
    if (command === "/unlimit") {
      await env.DB.prepare("INSERT OR REPLACE INTO ai_unlimited_users(user_id,username,added_by,added_at) VALUES(?,?,?,?)")
        .bind(target, String(known?.username || String(args[0] || "").replace(/^@/, "")), String(message.from.id), Math.floor(Date.now() / 1000)).run();
      return reply(`✅ User <code>${escapeHtml(target)}</code> ကို AI daily quota အကန့်အသတ်မရှိအဖြစ် သတ်မှတ်ပြီးပါပြီ။\nGroup၊ Bot DM၊ Channel DM အားလုံးမှာ အကျုံးဝင်ပါတယ်။`);
    }
    await env.DB.prepare("DELETE FROM ai_unlimited_users WHERE user_id=?").bind(target).run();
    return reply(`✅ User <code>${escapeHtml(target)}</code> ကို AI unlimited စာရင်းမှ ဖယ်ပြီးပါပြီ။ ပုံမှန် ၁၅ messages/day limit ပြန်သက်ရောက်ပါမယ်။`);
  }
  if (["/block", "/unblock", "/blocked"].includes(command)) {
    if (message.chat.type !== "private" || !(await isAdmin(env, message.from))) return reply("ဒီ command ကို bot owner က private DM မှာပဲ သုံးနိုင်ပါတယ်။");
    if (command === "/blocked") {
      const rows = await env.DB.prepare("SELECT user_id,username,reason,blocked_at FROM blocked_bot_users ORDER BY blocked_at DESC LIMIT 100").all();
      if (!(rows.results || []).length) return reply("Bot အသုံးပြုခွင့်ပိတ်ထားတဲ့ user မရှိသေးပါ။");
      return reply(`<b>🚫 Bot အသုံးပြုခွင့်ပိတ်ထားသူများ</b>\n\n${rows.results.map((row, index) => `${index + 1}. <code>${escapeHtml(row.user_id)}</code>${row.username ? ` @${escapeHtml(row.username)}` : ""}${row.reason ? ` — ${escapeHtml(row.reason)}` : ""}`).join("\n")}`);
    }
    const target = await resolveUserId(env, args[0]);
    if (!target) return reply(`သုံးပုံ: <code>${command} Telegram_ID</code> သို့မဟုတ် <code>${command} @username</code>\nဥပမာ: <code>/block 123456789</code>`);
    if (target === adminId(env)) return reply("Bot owner ကို block လုပ်လို့မရပါ။");
    if (command === "/block") {
      const known = await env.DB.prepare("SELECT username FROM known_users WHERE user_id=?").bind(target).first();
      await env.DB.prepare("INSERT OR REPLACE INTO blocked_bot_users(user_id,username,reason,blocked_by,blocked_at) VALUES(?,?,?,?,?)")
        .bind(target, String(known?.username || String(args[0] || "").replace(/^@/, "")), query.replace(/^\S+\s*/u, "").trim(), String(message.from.id), Math.floor(Date.now() / 1000)).run();
      return reply(`✅ User <code>${escapeHtml(target)}</code> ကို Bot အသုံးပြုခွင့်ပိတ်ပြီးပါပြီ။\nအဲဒီ user ရဲ့ private DM နဲ့ channel DM ကို bot က မဖြေတော့ပါ။`);
    }
    await env.DB.prepare("DELETE FROM blocked_bot_users WHERE user_id=?").bind(target).run();
    return reply(`✅ User <code>${escapeHtml(target)}</code> ကို Bot blocklist ထဲက ပြန်ဖယ်ပြီးပါပြီ။`);
  }
  if (["/ban", "/unban", "/kick", "/mute", "/unmute"].includes(command)
      || (command === "/remove" && removeCommandRoute(message.chat.type) === "moderation")) {
    if (await moderateMember(env, message, command.slice(1), args)) return null;
  }
  if (command === "/top" || command === "/popular") {
    const period = ["week", "month", "all"].includes(String(args[0] || "").toLowerCase()) ? String(args[0]).toLowerCase() : "all";
    return reply(await popularSearchReport(env, message, period));
  }
  if (command === "/missing") return handleMissingListCommand(env, message);
  if (command === "/myrequests") return handleMyRequestsCommand(env, message);
  if (command === "/search" || command === "/find") {
    if (isBotDmMessage(message) && !botDmCatalogSearchEnabled(env)) return reply(botDmSearchRedirectText());
    if (isGroupMessage(message)) {
      return reply("စာအုပ် ရှာဖွေမှုများကို Channel Direct Message - http://t.me/TheBookR?direct နှင့် Bot DM - @wowgeminiai_bot မှာ တိုက်ရိုက် ရှာသုံးနိုင်ပါတယ်။");
    }
    if (!query) return reply("သုံးပုံ: /search စာအုပ်နာမည် သို့မဟုတ် စာရေးသူ");
    if (!allowCatalogSearch(message)) return null;
    if (!await reserveChannelSearchQuota(env, message)) return sendChannelQuotaResponse(env, message, cleanup);
    return sendSearch(env, chatId, query, cleanup, false, { user: message.from, chatType: searchChatType(message) });
  }
  if (command === "/connects") {
    if (message.chat.type !== "private" || !(await isAdmin(env, message.from))) return reply("ဒီ command ကို admin က private DM မှာပဲ သုံးနိုင်ပါတယ်။");
    const groups = await connectedGroups(env);
    if (!groups.length) return reply("Bot သုံးနေတဲ့ group မတွေ့သေးပါ။ Bot က group ထဲမှာ message/update တစ်ခုခု ရရှိပြီးမှ စာရင်းထဲဝင်ပါမယ်။");
    const lines = [`<b>🔗 Bot ချိတ်ထားတဲ့ Group များ (${groups.length})</b>`];
    const buttons = [];
    const blocks = [
      { type: "heading", size: 2, text: `🔗 Bot ချိတ်ထားတဲ့ Group များ (${groups.length})` },
      { type: "paragraph", text: "Bot ရှိနေပြီး လက်ရှိအသုံးပြုနိုင်တဲ့ group များ" },
    ];
    groups.forEach((group, index) => {
      const role = group.status === "administrator" || group.status === "creator" ? "Admin" : "Member";
      lines.push(`${index + 1}. <b>${escapeHtml(group.title)}</b> — ${role}${group.link ? "" : " — link မရနိုင်ပါ"}`);
      blocks.push({ type: "paragraph", text: `${index + 1}. ${group.title}\nအခြေအနေ — ${role}${group.link ? "\nLink ရှိပါသည်" : "\nLink မရနိုင်ပါ"}` });
      if (group.link) buttons.push([{ text: `🔗 ${String(group.title).slice(0, 55)}`, url: group.link }]);
    });
    if (richSearchEnabled(env, "private")) {
      try {
        if (buttons.length) blocks.push({ type: "buttons", align: "left", buttons: buttons.flat().slice(0, 20) });
        return await sendRichMessage(env, chatId, { blocks, is_rtl: false }, cleanup);
      } catch (error) { console.error("Rich connects page failed", error?.message || "unknown error"); }
    }
    return reply(lines.join("\n"), buttons.length ? { reply_markup: { inline_keyboard: buttons } } : {});
  }
  if (command === "/author") return handleCommand(env, { ...message, text: "/authors" });
  if (command === "/myid") {
    return reply(`Your Telegram ID: <code>${escapeHtml(message.from?.id || "မသိပါ")}</code>\nUsername: ${message.from?.username ? `@${escapeHtml(message.from.username)}` : "(မရှိပါ)"}`);
  }
  if (command === "/gpid") {
    if (!isGroupMessage(message)) return reply("/gpid ကို group ထဲမှာပဲ သုံးနိုင်ပါတယ်ရှင်။");
    return reply(`ဒီ Group ရဲ့ Telegram ID: <code>${escapeHtml(message.chat?.id || "မသိပါ")}</code>\nGroup name: ${escapeHtml(message.chat?.title || "မသိပါ")}`);
  }
  if (command === "/id") {
    const target = message.reply_to_message?.from;
    if (!target?.id) return reply("Member ရဲ့ message ကို reply လုပ်ပြီး <code>/id</code> ရိုက်ပါရှင်။");
    return reply(`Member Telegram ID: <code>${escapeHtml(target.id)}</code>\nUsername: ${target.username ? `@${escapeHtml(target.username)}` : "(မရှိပါ)"}\nName: ${escapeHtml([target.first_name, target.last_name].filter(Boolean).join(" ") || "မသိပါ")}`);
  }
  if (command === "/reset") return reply("စကားဝိုင်းမှတ်တမ်း မသိမ်းထားတဲ့ catalog bot ဖြစ်လို့ reset လုပ်စရာ မရှိပါ။");
  if (command === "/allow" || command === "/remove") {
    if (!(await isAdmin(env, message.from))) return reply("ဒီ command ကို admin ပဲ သုံးနိုင်ပါတယ်။");
    const target = await resolveUserId(env, args[0]);
    if (!target) return reply(`သုံးပုံ: ${command} <Telegram ID> သို့မဟုတ် @username\nUser က bot ကို အရင် message ပို့ပြီး /myid နဲ့ ID ကြည့်နိုင်ပါတယ်။`);
    if (command === "/allow") {
      await env.DB.prepare("INSERT OR REPLACE INTO allowed_users(user_id,username,created_at) VALUES(?,?,datetime('now'))").bind(target, String(args[0] || "").replace(/^@/, "")).run();
      return reply(`Allowed user: <code>${escapeHtml(target)}</code>`);
    }
    if (target === adminId(env)) return reply("Admin ကို remove လုပ်လို့မရပါ။");
    await env.DB.prepare("DELETE FROM allowed_users WHERE user_id=?").bind(target).run();
    return reply(`Removed user: <code>${escapeHtml(target)}</code>`);
  }
  if (command === "/authors") {
    return catalogPage(env, chatId, "authors", 0, cleanup, null, searchChatType(message), message.from?.id || null);
  }
  if (command === "/books") {
    return catalogPage(env, chatId, "books", 0, cleanup, null, searchChatType(message), message.from?.id || null);
  }
  if (command === "/category" || command === "/categories") {
    return categoryPage(env, chatId, cleanup, searchChatType(message));
  }
  if (command === "/stats") {
    const rows = await env.DB.prepare("SELECT chat_id,author,title,category,link,is_review FROM books").all();
    const catalogRows = (rows.results || []).filter((row) => !isReviewRecord(row));
    const aliases = await loadAuthorAliasData(env);
    const authors = new Set(catalogRows.map((row) => authorIdentity(row.author, aliases).key).filter((key) => key !== "raw:"));
    return reply(`<b>📊 Catalog စာရင်းအခြေအနေ</b>\n\n📚 စာအုပ်စုစုပေါင်း: <b>${catalogRows.length}</b> အုပ်\n✍️ စာရေးသူစုစုပေါင်း: <b>${authors.size}</b> ဦး`);
  }
  return null;
}

function channelDirectMessageHasMedia(message) {
  return Boolean(
    message?.photo || message?.video || message?.document || message?.animation || message?.audio ||
    message?.voice || message?.video_note || message?.sticker || message?.contact || message?.location ||
    message?.venue || message?.poll || message?.dice
  );
}

function channelDirectMessageLinks(message) {
  const text = `${String(message?.text || "")} ${String(message?.caption || "")}`;
  const links = [...text.matchAll(/https?:\/\/[^\s<>]+/giu)].map((match) => match[0].replace(/[),.!?]+$/gu, ""));
  for (const entity of [...(message?.entities || []), ...(message?.caption_entities || [])]) {
    if (entity?.type === "text_link" && entity.url) links.push(String(entity.url));
  }
  return [...new Set(links)];
}

async function channelDirectMessageAllowedLink(env, url) {
  try {
    const parsed = new URL(String(url).trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "saroatsin.com" || host.endsWith(".saroatsin.com")) return true;
    if (host === "wow-reviews.pages.dev") return true;
    if (host === "whispermmepub.github.io") return true;
    if (host === "t.me" && parsed.pathname.toLowerCase().startsWith("/thebookr")) return true;
    const allowedDomains = await loadAllowedLinkDomains(env);
    return [...allowedDomains].some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

async function protectChannelDirectMessage(env, message) {
  if (!message?.chat?.is_direct_messages || !message?.message_id) return false;
  const forwarded = Boolean(message.forward_origin || message.forward_from || message.forward_from_chat || message.is_automatic_forward);
  const hasMedia = channelDirectMessageHasMedia(message);
  const links = channelDirectMessageLinks(message);
  const disallowedLink = links.length > 0 && (await Promise.all(links.map((link) => channelDirectMessageAllowedLink(env, link)))).some((allowed) => !allowed);
  if (!forwarded && !disallowedLink) return false;
  if (hasMedia && !forwarded && !disallowedLink) return false;
  try {
    await telegram(env, "deleteMessage", { chat_id: message.chat.id, message_id: message.message_id });
    console.log("Channel DM blocked", JSON.stringify({ chatId: message.chat.id, messageId: message.message_id, forwarded, hasMedia, disallowedLink }));
  } catch (error) {
    console.log("Channel DM block delete failed", error?.message || "unknown error");
  }
  return true;
}

const KNOWN_BOT_COMMANDS = new Set([
  "/start", "/help", "/adminhelp", "/rules", "/clearrules", "/report", "/purge", "/poll", "/ban", "/unban", "/kick", "/remove", "/mute", "/unmute",
  "/check",
  "/refreshwebhook", "/searchquota", "/searchlimit", "/aicheck", "/workerlimit", "/workerusage", "/faqadd", "/faq", "/faqdel", "/faqlist", "/teach", "/teachlist", "/teachdel", "/linkallows", "/linkdel",
  "/add", "/merge", "/del", "/delete", "/admins", "/users", "/blocked", "/block", "/unblock", "/search", "/find", "/connects", "/author",
  "/myid", "/gpid", "/id", "/reset", "/allow", "/authors", "/books", "/category", "/categories", "/stats", "/top", "/popular", "/premium", "/delpremium", "/unlimit", "/limit", "/settings", "/on", "/morningon", "/morningoff", "/missing", "/myrequests", "/menu",
]);

function isKnownBotCommand(text) {
  const token = String(text || "").trim().split(/\s+/u)[0].split("@")[0].toLowerCase();
  return KNOWN_BOT_COMMANDS.has(token);
}

async function handleMessage(env, message) {
  try {
    await refreshRuntimeSettings(env);
  } catch (error) {
    console.error("Runtime settings refresh failed; using environment defaults", error?.message || "unknown error");
  }
  if (await protectChannelDirectMessage(env, message)) return;
  const isBotPrivateChat = message?.chat?.type === "private" || message?.chat?.is_direct_messages;
  if (isBotPrivateChat && await isBotUserBlocked(env, message.from)) return;
  const text = String(message.text || "").trim();
  const caption = String(message.caption || "").trim();
  const hasMedia = channelDirectMessageHasMedia(message);
  const isGroup = !message?.chat?.is_direct_messages && ["group", "supergroup"].includes(message.chat?.type);
  const pendingMissingText = message?.from?.id ? channelMissingTextSetup.get(String(message.from.id)) : null;
  if (pendingMissingText && text && pendingMissingText.chatId === String(message.chat?.id)) {
    channelMissingTextSetup.delete(String(message.from.id));
    if (text.toLowerCase() === "/cancel") return sendMessage(env, message.chat.id, "Channel DM မရှိကြောင်းစာသား ပြောင်းတာကို ပယ်ဖျက်လိုက်ပါပြီ။", directMessageExtra(message));
    await setRuntimeSettingValue(env, "channel_missing_reply", text.slice(0, 500), message.from.id);
    return sendMessage(env, message.chat.id, "✅ Channel DM မရှိကြောင်းစာသားကို သိမ်းပြီးပါပြီ။ နောက်ထပ်မတွေ့သော စာအုပ်/စာရေးသူရှာဖွေမှုများမှာ အသစ်သတ်မှတ်ထားသောစာသားကို အသုံးပြုပါမယ်။", { ...directMessageExtra(message), ...(isGroup ? { __deleteAfterSeconds: resultDeleteSeconds(env) } : {}) });
  }
  const pendingSpamWords = message?.from?.id ? spamWordsSetup.get(String(message.from.id)) : null;
  if (pendingSpamWords && text && pendingSpamWords.chatId === String(message.chat?.id)) {
    spamWordsSetup.delete(String(message.from.id));
    if (text.toLowerCase() === "/cancel") return sendMessage(env, message.chat.id, "Spam Words ပြောင်းခြင်းကို ပယ်ဖျက်လိုက်ပါပြီ။", { ...directMessageExtra(message), ...(isGroup ? { __deleteAfterSeconds: resultDeleteSeconds(env) } : {}) });
    const words = text.toLowerCase() === "clear"
      ? []
      : [...configuredSpamWords(env).map((word) => word.display), ...parseSpamWordInput(text)].filter((word, index, all) => all.findIndex((item) => normalizeSpamWord(item) === normalizeSpamWord(word)) === index).slice(0, 200);
    await setRuntimeSettingValue(env, "group_spam_words", words.join(", "), message.from.id);
    return sendMessage(env, message.chat.id, words.length ? `✅ Group Spam Words စုစုပေါင်း ${words.length} ခုကို သိမ်းပြီးပါပြီ။ အသစ်ထည့်လိုက်သော စကားလုံးများနှင့် အဟောင်းများကို အတူတကွ အသုံးပြုပါမယ်။` : "✅ Group Spam Words စာရင်းကို ရှင်းပြီးပါပြီ။", { ...directMessageExtra(message), ...(isGroup ? { __deleteAfterSeconds: resultDeleteSeconds(env) } : {}) });
  }
  if (hasMedia) {
    if (isGroup && caption && await enforceSpamWordPolicy(env, message)) return;
    if (isGroup && caption && await autoBanForeignScriptMessage(env, message)) return;
    let mediaBotMentioned = false;
    if (isGroup && caption && message.entities?.some((entity) => entity.type === "mention")) {
      try {
        const botUsername = (await getBotIdentity(env)).username;
        mediaBotMentioned = Boolean(botUsername && caption.toLowerCase().includes(`@${String(botUsername).toLowerCase()}`));
      } catch (error) { console.log("Media mention check failed", error?.message || "unknown error"); }
    }
    if (isGroup) await recordGroupMemberActivity(env, message);
    const mediaAsked = !isGroup || mediaBotMentioned;
    if (mediaAsked) {
      const mediaReply = "ပုံထဲက စာအုပ်ကို ရှာပေးနိုင်ဖို့ စာရေးသူနာမည် သို့မဟုတ် စာအုပ်နာမည်ကို မြန်မာလို စာသားအဖြစ် ရေးပို့ပြီး ရှာပေးပါရှင်။ English နာမည်ဖြစ်ရင်လည်း မြန်မာလို ပြန်ရေးပြီး ရှာပေးပါနော်။";
      return sendMessage(env, message.chat.id, mediaReply, { ...directMessageExtra(message), ...(isGroup ? { __deleteAfterSeconds: resultDeleteSeconds(env) } : {}) });
    }
    return;
  }
  if (!text) { if (isGroup) await recordGroupMemberActivity(env, message); return; }
  if (isGroup && await enforceSpamWordPolicy(env, message)) return;
  const slashAiQuery = isGroup && text.startsWith("/") && !isKnownBotCommand(text);
  if (message?.chat?.is_direct_messages) {
    console.log("Channel direct message received", JSON.stringify({ chatId: message.chat.id, topicId: message.direct_messages_topic_id ?? message.direct_messages_topic?.topic_id ?? message.message_thread_id, chars: text.length }));
    telegram(env, "sendChatAction", { chat_id: message.chat.id, action: "typing", ...directMessageExtra(message) }).catch((error) => console.log("Channel DM typing skipped", error?.message || "unknown error"));
  }
  if (!message?.chat?.is_direct_messages) await Promise.all([rememberChat(env, message.chat), rememberUser(env, message.from)]);
  if (text.startsWith("/") && !slashAiQuery) return handleCommand(env, message);
  if (isChannelDirectMessage(message) && channelMenuEnabled(env) && isChannelMenuGreeting(text)) {
    return sendChannelMenu(env, message);
  }
  if (isGroup && await autoBanForeignScriptMessage(env, message)) return;
  if (isGroup) await recordGroupMemberActivity(env, message);
  const replyTarget = message.reply_to_message;
  let botMentioned = false;
  let queryText = slashAiQuery ? text.slice(1).trim() : text;
  if (isGroup && message.entities?.some((entity) => entity.type === "mention")) {
    try {
      const botUsername = (await getBotIdentity(env)).username;
      botMentioned = Boolean(botUsername && text.toLowerCase().includes(`@${String(botUsername).toLowerCase()}`));
      if (botMentioned) queryText = text.replace(`@${botUsername}`, "").replace(/\s+/g, " ").trim();
    } catch (error) {
      console.log("Bot mention check failed", error?.message || "unknown error");
    }
  }
  // Group: plain text is ignored unless it is an exact catalog
  // title/author match. Mention, reply-to-bot, or /-prefixed questions are
  // explicitly addressed to the bot and get full search + AI.
  const replyToBot = replyTarget?.from?.is_bot === true;
  if (isGroup && !botMentioned && !replyToBot && !slashAiQuery) {
    // Group plain-text search is intentionally off unless the owner enables
    // Settings > 👥 Group ထဲ စာအုပ်ရှာခွင့် (default OFF).
    if (!runtimeSetting(env, "group_search", settingDefault(env, "GROUP_SEARCH_ENABLED"))) return;
    if (!isMeaningfulQuery(normalize(queryText))) return;
    const exactRows = await searchExactBook(env, queryText).catch(() => []);
    if (!exactRows.length) return;
    const groupCleanup = { __deleteAfterSeconds: resultDeleteSeconds(env) };
    return sendSearch(env, message.chat.id, queryText, groupCleanup, true,
      { user: message.from, chatType: "group", recordPopular: false }, exactRows);
  }
  if (isGroup && (replyToBot || slashAiQuery)) botMentioned = true;
  const cleanup = { ...(isGroupMessage(message) ? { __deleteAfterSeconds: resultDeleteSeconds(env) } : {}), ...directMessageExtra(message) };
  const faqAnswer = await findSecretaryFaq(env, text);
  const groupAiTrigger = Boolean(!isGroup || botMentioned);
  const faqAllowed = Boolean(faqAnswer && (!isGroup || botMentioned));
  if (isGroup && (groupAiTrigger || faqAllowed)) await sendTyping(env, message);
  if (faqAllowed) return sendFaqResponse(env, message, faqAnswer, cleanup);
  // WoW Reader app-usage intent: many phrasings, answered like FAQ (no
  // search quota, no popular recording). An exact catalog title/author
  // match still wins so a real book search is never hijacked.
  if (isAppHelpIntent(queryText, normalizeMyanmarInput) && (!isGroup || botMentioned)) {
    const exactRows = await searchExactBook(env, queryText).catch(() => []);
    if (!exactRows.length) return sendAppHelp(env, message, "main", null, cleanup);
  }
  // English-only search (Channel DM / Bot DM): guidance to search in
  // Myanmar INSTEAD of the no-result card, so users do not walk away
  // remembering only "not found". No quota, no popular recording, no
  // missing-book prompt. FAQ/app-help/greetings already handled above;
  // a genuinely English catalog title/author still wins via exact match.
  if (!isGroup && isEnglishOnlySearchQuery(queryText)) {
    if (isBotDmMessage(message) && !botDmCatalogSearchEnabled(env)) {
      return sendMessage(env, message.chat.id, botDmSearchRedirectText(), cleanup);
    }
    const naturalQuery = extractNaturalSearchQuery(queryText)?.query;
    const exactRows = await searchExactBook(env, queryText).catch(() => []);
    const naturalExactRows = !exactRows.length && naturalQuery && naturalQuery !== queryText
      ? await searchExactBook(env, naturalQuery).catch(() => [])
      : [];
    if (!exactRows.length && !naturalExactRows.length) {
      return sendEnglishQueryGuidance(env, message, cleanup);
    }
  }
  if (isGroup) {
    if (!groupAiTrigger || !queryText) return null;
    if (!runtimeSetting(env, "group_ai", settingDefault(env, "GROUP_AI_ENABLED"))) return null;
    if (!await reserveAiDailyQuota(env, message.from?.id)) {
      return sendMessage(env, message.chat.id, `${userMention(message.from)} တစ်နေ့ AI မေးခွန်း ၁၅ ကြိမ် ပြည့်သွားပါပြီရှင်။ မနက်ဖြန်မှ ပြန်မေးပေးပါနော်။`, cleanup);
    }
    return queueAiReply(async () => {
      const aiAnswer = await aiReplyWithFallback(env, queryText);
      if (!aiAnswer) await refundAiDailyQuota(env, message.from?.id);
      const prefix = userMention(message.from);
      if (aiAnswer) return sendMessage(env, message.chat.id, `${prefix} ${escapeHtml(plainAiText(aiAnswer))}`, cleanup);
      return sendMessage(env, message.chat.id, `${prefix} အခု Free Gemini AI ကို ခဏအသုံးမပြုနိုင်သေးပါရှင်။ ခဏကြာပြီး ထပ်မေးပေးပါနော်။`, cleanup);
    });
  }
  await sendTyping(env, message);
  const natural = extractNaturalSearchQuery(queryText);
  if (natural) {
    if (isBotDmMessage(message) && !botDmCatalogSearchEnabled(env)) return sendMessage(env, message.chat.id, botDmSearchRedirectText(), cleanup);
    if (!allowCatalogSearch(message)) return null;
    if (!await reserveChannelSearchQuota(env, message)) return sendChannelQuotaResponse(env, message, cleanup);
    const naturalRows = await searchBooks(env, natural.query);
    if (naturalRows.length) return sendSearch(env, message.chat.id, natural.query, cleanup, false, { user: message.from, chatType: searchChatType(message) }, naturalRows, natural.requestedFormat);
    return sendSearch(env, message.chat.id, natural.query, cleanup, false, { user: message.from, chatType: searchChatType(message) }, naturalRows, natural.requestedFormat);
  }
  if (!allowCatalogSearch(message)) return null;
  const directAiEnabled = message?.chat?.is_direct_messages
    ? runtimeSetting(env, "channel_ai", settingDefault(env, "CHANNEL_DM_AI_ENABLED"))
    : message?.chat?.type === "private" && runtimeSetting(env, "dm_ai", settingDefault(env, "DM_AI_ENABLED"));
  const looksLikeGeneralQuestion = /[?？]|ဘာလဲ|ဘာတွေလဲ|အကြောင်း|ဘယ်လို|ရှင်းပြ|ပြောပြ|သိချင်|ရမလဲ|မင်္ဂလာ|hello|ဟယ်လို|help/iu.test(queryText);
  const directRows = await searchBooks(env, queryText);
  if (isBotDmMessage(message) && !botDmCatalogSearchEnabled(env) && (directRows.length || !looksLikeGeneralQuestion)) {
    return sendMessage(env, message.chat.id, botDmSearchRedirectText(), cleanup);
  }
  if (directRows.length) {
    if (!await reserveChannelSearchQuota(env, message)) return sendChannelQuotaResponse(env, message, cleanup);
    return sendSearch(env, message.chat.id, queryText, cleanup, false, { user: message.from, chatType: searchChatType(message), recordPopular: !looksLikeGeneralQuestion }, directRows);
  }
  if (!looksLikeGeneralQuestion) {
    if (!await reserveChannelSearchQuota(env, message)) return sendChannelQuotaResponse(env, message, cleanup);
  }
  if (directAiEnabled && looksLikeGeneralQuestion) {
    if (!await reserveAiDailyQuota(env, message.from?.id)) {
      return sendMessage(env, message.chat.id, "ဒီနေ့ AI မေးခွန်း ၁၅ ကြိမ် ပြည့်သွားပါပြီရှင်။ မနက်ဖြန်မှ ပြန်မေးပေးပါနော်။", cleanup);
    }
    return queueAiReply(async () => {
      const aiAnswer = await aiReplyWithFallback(env, queryText);
      if (!aiAnswer) await refundAiDailyQuota(env, message.from?.id);
      if (aiAnswer) return sendMessage(env, message.chat.id, escapeHtml(plainAiText(aiAnswer)), cleanup);
      return sendMessage(env, message.chat.id, "အခု Free Gemini AI ကို ခဏအသုံးမပြုနိုင်သေးပါရှင်။ ခဏကြာပြီး ထပ်မေးပေးပါနော်။", cleanup);
    });
  }
  return sendSearch(env, message.chat.id, queryText, cleanup, false, { user: message.from, chatType: searchChatType(message) }, directRows);
}

const callbackTapWindows = new Map();
const blockedCallbackCache = new Map();

async function handleCallback(env, query) {
  await refreshRuntimeSettings(env).catch(() => {});
  // Tap-flood guard first (no D1 work): 30 taps/rolling minute per user,
  // owner exempt. Normal paging/toggling never reaches this.
  const tapUserId = String(query.from?.id || "");
  const isOwnerTap = Boolean(tapUserId && adminId(env) && tapUserId === String(adminId(env)));
  if (tapUserId && !isOwnerTap) {
    const decision = callbackRateDecision(callbackTapWindows.get(tapUserId), Date.now());
    callbackTapWindows.set(tapUserId, decision.timestamps);
    if (callbackTapWindows.size > 2000) callbackTapWindows.delete(callbackTapWindows.keys().next().value);
    if (!decision.allowed) {
      await telegram(env, "answerCallbackQuery", { callback_query_id: query.id, text: "ခဏလေး စောင့်ပေးပါရှင်၊ နှိပ်တာ မြန်နေပါတယ်။" }).catch(() => {});
      return null;
    }
    // Blocked users get no callback service either (60s in-memory cache so
    // normal taps do not add a D1 read every time).
    const cachedBlocked = blockedCallbackCache.get(tapUserId);
    let blocked;
    if (cachedBlocked && Date.now() - cachedBlocked.at < 60000) blocked = cachedBlocked.blocked;
    else {
      blocked = await isBotUserBlocked(env, query.from).catch(() => false);
      blockedCallbackCache.set(tapUserId, { blocked, at: Date.now() });
      if (blockedCallbackCache.size > 2000) blockedCallbackCache.delete(blockedCallbackCache.keys().next().value);
    }
    if (blocked) {
      await telegram(env, "answerCallbackQuery", { callback_query_id: query.id, text: "ဒီ Bot ကို အသုံးပြုခွင့် ပိတ်ထားပါတယ်ရှင်။" }).catch(() => {});
      return null;
    }
  }
  const adminHelpPage = parseAdminHelpCallback(query.data);
  if (adminHelpPage !== null && query.message) {
    telegram(env, "answerCallbackQuery", { callback_query_id: query.id }).catch(() => {});
    if (!(await isAdmin(env, query.from)) || query.message.chat.type !== "private") return null;
    return sendAdminHelp(env, query.message, adminHelpPage, query.message.message_id);
  }
  const appHelpParsed = parseAppHelpCallback(query.data);
  if (appHelpParsed && query.message) return handleAppHelpCallback(env, query, appHelpParsed);
  const shelfMenuParsed = parseShelfMenuCallback(query.data);
  if (shelfMenuParsed && query.message) return handleShelfMenuCallback(env, query, shelfMenuParsed);
  const authorFollowParsed = parseAuthorFollowCallback(query.data);
  if (authorFollowParsed && query.message) return handleAuthorFollowCallback(env, query, authorFollowParsed);
  if (!/^(miss:|fuzzy:)/.test(String(query.data || ""))) {
    telegram(env, "answerCallbackQuery", { callback_query_id: query.id }).catch(() => {});
  }
  const action = query.data;
  const message = query.message;
  if (!message) return;
  rememberChat(env, message.chat).catch(() => {});
  const settingsAction = parseSettingsCallback(action);
  if (settingsAction) {
    const allowedChat = message.chat.type === "private" || isGroupChat(message.chat);
    if (!allowedChat || !(await isBotAdmin(env, query.from))) {
      return sendMessage(env, message.chat.id, "ဒီ Settings button ကို Bot owner သို့မဟုတ် Bot admin ပဲ အသုံးပြုနိုင်ပါတယ်။");
    }
    if (settingsAction.kind === "home") {
      spamWordsSetup.delete(String(query.from.id));
      channelMissingTextSetup.delete(String(query.from.id));
      return settingsMenu(env, message, true);
    }
    if (settingsAction.kind === "category") {
      spamWordsSetup.delete(String(query.from.id));
      channelMissingTextSetup.delete(String(query.from.id));
      return settingsMenu(env, message, true, settingsAction.category);
    }
    if (settingsAction.kind === "spam_words") {
      spamWordsSetup.set(String(query.from.id), { chatId: String(message.chat.id), createdAt: Date.now() });
      const current = configuredSpamWords(env).map((word) => word.display).join(", ");
      return sendSettingsSurface(env, message, {
        heading: "🚫 Spam စကားလုံးများ",
        paragraphs: [
          `စကားလုံးတွေကို comma (,) ခြားပြီး ပို့ပေးပါ။
လက်ရှိစာရင်း: ${current || "မရှိသေးပါ"}`,
          "ဥပမာ — မသင့်တော်သောစကား, spam word\nစာရင်းဖျက်ရန် clear၊ မပြောင်းတော့ပါက /cancel ပို့ပါ။",
        ],
        buttonRows: [[{ text: "⬅️ Group စီမံမှု ပြန်သွားမယ်", callback_data: "setting:cat:group" }]],
        edit: true,
      });
    }
    if (settingsAction.kind === "channel_missing_text") {
      channelMissingTextSetup.set(String(query.from.id), { chatId: String(message.chat.id), createdAt: Date.now() });
      return sendSettingsSurface(env, message, {
        heading: "✏️ မရှိကြောင်းစာသား",
        paragraphs: [
          "Channel DM မှာ စာအုပ်/စာရေးသူ မရှိကြောင်း ပြချင်တဲ့ စာသားကို ပို့ပေးပါ။",
          "စာအုပ်နာမည်ထည့်လိုပါက {name} ကို အသုံးပြုပါ။\nဥပမာ — {name} သည် Channel တွင် မတင်ရသေးပါ။ မရှိပါ။\nမပြောင်းတော့ပါက /cancel ပို့ပါ။",
        ],
        buttonRows: [[{ text: "⬅️ စာအုပ်ရှာဖွေမှု ပြန်သွားမယ်", callback_data: "setting:cat:search" }]],
        edit: true,
      });
    }
    if (settingsAction.kind === "secretary_limit") {
      if ([10, 30, 60, 0].includes(settingsAction.value)) {
        await setRuntimeSettingValue(env, "secretary_hourly_limit", settingsAction.value, query.from.id);
      }
      return settingsMenu(env, message, true, "ai");
    }
    if (settingsAction.kind === "quota") {
      if ([1, 2, 5, 10, 20].includes(settingsAction.value)) {
        await setRuntimeSettingValue(env, "non_member_search_limit", settingsAction.value, query.from.id);
      }
      return settingsMenu(env, message, true, "search");
    }
    if (settingsAction.kind === "toggle") {
      const definition = BOT_SETTING_DEFS.find(([key]) => key === settingsAction.key);
      if (!definition) return settingsMenu(env, message, true);
      await refreshRuntimeSettings(env);
      const current = runtimeSetting(env, definition[0], settingDefault(env, definition[2]));
      const next = !current;
      await setRuntimeSetting(env, definition[0], next, query.from.id);
      if (definition[0] === "spam_filter" && next) await env.DB.prepare("DELETE FROM spam_word_violations").run();
      return settingsMenu(env, message, true, settingsAction.category);
    }
  }
  if (action === "help_search") return sendMessage(env, message.chat.id, "သုံးပုံ: /search စာအုပ်နာမည် သို့မဟုတ် စာရေးသူ");
  if (action === "help_authors") return handleCommand(env, { chat: message.chat, text: "/authors" });
  if (action === "help_books") return handleCommand(env, { chat: message.chat, text: "/books" });
  if (action === "help_stats") return handleCommand(env, { chat: message.chat, text: "/stats" });
  const catMatch = String(action || "").match(/^cat:(\d+)(:d)?$/);
  if (catMatch) return categoryPage(env, message.chat.id, directMessageExtra(message), resolveListChatType(catMatch[2] ? "channel_dm" : "", searchChatType(message)), Number(catMatch[1]), message.message_id).catch(() => null);
  const missRequestMatch = String(action || "").match(/^miss:req:([a-z0-9]+)$/);
  if (missRequestMatch) return handleMissingRequestCallback(env, query, missRequestMatch[1]);
  const missCancelMatch = String(action || "").match(/^miss:cancel:(\d+)(?::list(\d*))?$/);
  if (missCancelMatch) return handleMissingCancelCallback(env, query, missCancelMatch[1], missCancelMatch[2] !== undefined, missCancelMatch[2] ? Number(missCancelMatch[2]) : 0);
  const missListMatch = String(action || "").match(/^miss:list:(\d+)$/);
  if (missListMatch) {
    if (!(await canUseMissingList(env, message.chat, query.from, message.sender_chat))) {
      return sendMessage(env, message.chat.id, "ဒီစာရင်းကို Bot owner သို့မဟုတ် group admin ကပဲ ကြည့်နိုင်ပါတယ်ရှင်။", missingListCleanup(env, message.chat));
    }
    return sendMissingList(env, message.chat, Number(missListMatch[1]), message.message_id);
  }
  const missDismissMatch = String(action || "").match(/^miss:dismiss:(yes:)?([a-z0-9]+)$/);
  if (missDismissMatch) {
    if (!(await isAdmin(env, query.from))) {
      return sendMessage(env, message.chat.id, "တောင်းဆိုမှု ပယ်ဖျက်တာကို Bot owner ကပဲ လုပ်နိုင်ပါတယ်ရှင်။ စာရင်းကြည့်တာတော့ group admin တွေလည်း ရပါတယ်။", missingListCleanup(env, message.chat));
    }
    const prompt = await env.DB.prepare(
      "SELECT query_key,query_text FROM missing_book_request_prompts WHERE token=?"
    ).bind(missDismissMatch[2]).first();
    if (!prompt?.query_key) {
      return editMessage(env, message.chat.id, message.message_id, "ဒီ button သက်တမ်းကုန်သွားပါပြီရှင်။ စာရင်း ပြန်ဖွင့်ပေးပါနော်။",
        { reply_markup: { inline_keyboard: [[{ text: "📋 စာရင်း ပြန်ဖွင့်မယ်", callback_data: "miss:list:0" }]] } }).catch(() => null);
    }
    const pendingRow = await env.DB.prepare(
      "SELECT COUNT(DISTINCT user_id) AS users, COUNT(*) AS rows FROM missing_book_requests WHERE query_key=? AND status='pending'"
    ).bind(prompt.query_key).first();
    const chatType = isGroupChat(message.chat) ? message.chat.type : "private";
    if (!missDismissMatch[1]) {
      const blocks = [
        { type: "heading", size: 2, text: "🗑️ တောင်းဆိုမှု ပယ်ဖျက်မှာ သေချာလား" },
        { type: "paragraph", text: `“${prompt.query_text}” ကို လူ ${Number(pendingRow?.users || 0)} ယောက် တောင်းထားပါတယ်။ ပယ်ဖျက်လိုက်ရင် ဒီစာအုပ် channel မှာ တင်တဲ့အခါ သူတို့ကို အသိမပေးတော့ပါဘူး။ စာလုံးပေါင်းအမှား စတာတွေအတွက်ပဲ သုံးပေးပါရှင်။` },
        { type: "buttons", align: "center", buttons: [
          { text: "🗑️ ဟုတ်ကဲ့၊ ပယ်ဖျက်မယ်", callback_data: `miss:dismiss:yes:${missDismissMatch[2]}` },
          { text: "↩️ မပယ်ဖျက်တော့ဘူး", callback_data: "miss:list:0" },
        ] },
      ];
      if (richSearchEnabled(env, chatType)) {
        try {
          return await editRichMessage(env, message.chat.id, message.message_id, { blocks, is_rtl: false });
        } catch (error) {
          console.error("Rich dismiss confirmation failed; using HTML fallback", error?.message || "unknown error");
        }
      }
      return editMessage(env, message.chat.id, message.message_id,
        `🗑️ <b>တောင်းဆိုမှု ပယ်ဖျက်မှာ သေချာလား</b>\n\n“${escapeHtml(prompt.query_text)}” ကို လူ ${Number(pendingRow?.users || 0)} ယောက် တောင်းထားပါတယ်။ ပယ်ဖျက်လိုက်ရင် အသိမပေးတော့ပါဘူး။`,
        { reply_markup: { inline_keyboard: [[
          { text: "🗑️ ဟုတ်ကဲ့၊ ပယ်ဖျက်မယ်", callback_data: `miss:dismiss:yes:${missDismissMatch[2]}` },
          { text: "↩️ မပယ်ဖျက်တော့ဘူး", callback_data: "miss:list:0" },
        ]] } }).catch(() => null);
    }
    await env.DB.prepare(
      "UPDATE missing_book_requests SET status='dismissed', dismissed_by=?, dismissed_at=? WHERE query_key=? AND status='pending'"
    ).bind(String(query.from?.id || ""), Math.floor(Date.now() / 1000), prompt.query_key).run();
    await env.DB.prepare("DELETE FROM missing_threshold_alerts WHERE query_key=?")
      .bind(prompt.query_key).run().catch(() => {});
    return sendMissingList(env, message.chat, 0, message.message_id).catch(() => null);
  }
  const secretaryMatch = String(action || "").match(/^secretary:(approve|reject):([a-f0-9]+)$/);
  if (secretaryMatch) return handleSecretaryCallback(env, query, secretaryMatch[2], secretaryMatch[1]);
  const fuzzyMatch = String(action || "").match(/^fuzzy:(yes|no):([a-z0-9]+)(?::(\d+))?$/);
  if (fuzzyMatch) {
    telegram(env, "answerCallbackQuery", { callback_query_id: query.id }).catch(() => {});
    const [, choice, token, indexText] = fuzzyMatch;
    const cached = searchSessionCache.get(token);
    const session = cached ? { query: cached } : await env.DB.prepare("SELECT query FROM search_sessions WHERE token=? AND created_at>? ").bind(token, Math.floor(Date.now() / 1000) - 86400).first();
    if (!session) return editMessage(env, message.chat.id, message.message_id, "ဒီအနီးစပ်ဆုံးရှာဖွေမှု button သက်တမ်းကုန်သွားပါပြီရှင်။ စာအုပ်နာမည်ကို ပြန်ရေးရှာပေးပါနော်။");
    let parsed;
    try { parsed = JSON.parse(String(session.query || "")); } catch { parsed = null; }
    if (!parsed || parsed.kind !== "fuzzy") return editMessage(env, message.chat.id, message.message_id, "ဒီရှာဖွေမှု button သက်တမ်းကုန်သွားပါပြီရှင်။");
    if (choice === "no") {
      const chatType = searchChatType(message);
      if (chatType === "channel_dm" || chatType === "private") {
        const englishHint = chatType === "channel_dm" ? channelEnglishSearchHint(parsed.query, chatType) : "";
        return sendMissingNoResult(env, message.chat.id, parsed.query, directMessageExtra(message), "", chatType, englishHint, message.message_id).catch(() => null);
      }
      return editMessage(env, message.chat.id, message.message_id,
        "ဟုတ်ကဲ့ပါရှင်။ စာအုပ်နာမည်ကို စာလုံးပေါင်းသေချာအောင် ပြန်ရေးပြီး ထပ်ရှာပေးပါနော်။");
    }
    const row = parsed.suggestions?.[Number(indexText)];
    if (!row) return editMessage(env, message.chat.id, message.message_id, "ဒီစာအုပ်ရွေးချယ်မှုကို မတွေ့တော့ပါဘူးရှင်။ ပြန်ရှာပေးပါနော်။");
    return sendSearch(env, message.chat.id, parsed.query, directMessageExtra(message), false, { user: query.from, chatType: searchChatType(message) }, [row], "", message.message_id)
      .catch(() => null);
  }
  const deleteMatch = String(action || "").match(/^delete:(yes|no|pick):([a-z0-9]+)$/);
  if (deleteMatch) {
    const [, choice, token] = deleteMatch;
    const session = await env.DB.prepare("SELECT token,requester_id,chat_id,book_id FROM delete_sessions WHERE token=? AND created_at>? ")
      .bind(token, Math.floor(Date.now() / 1000) - 3600).first();
    if (!session) return sendMessage(env, message.chat.id, "ဒီဖျက်ရန် button သက်တမ်းကုန်သွားပါပြီရှင်။ စာအုပ်ကို ပြန်ရွေးပေးပါနော်။");
    const callbackAdmin = await catalogDeleteAllowed(env, { chat: message.chat, from: query.from });
    if (String(session.chat_id) !== String(message.chat.id) || !callbackAdmin) {
      return sendMessage(env, message.chat.id, "ဒီစာအုပ်ဖျက်ရန် button ကို Bot owner ပဲ ဆက်လုပ်နိုင်ပါတယ်ရှင်။");
    }
    const book = await env.DB.prepare("SELECT id,author,title FROM books WHERE id=?").bind(session.book_id).first();
    if (!book) {
      await env.DB.prepare("DELETE FROM delete_sessions WHERE token=?").bind(token).run();
      return editMessage(env, message.chat.id, message.message_id, "ဒီစာအုပ်က catalog ထဲမှာ မရှိတော့ပါဘူးရှင်။");
    }
    if (choice === "pick") return sendDeleteConfirmation(env, { chat: message.chat, from: query.from }, book);
    await env.DB.prepare("DELETE FROM delete_sessions WHERE token=?").bind(token).run();
    if (choice === "no") return editMessage(env, message.chat.id, message.message_id, "မဖျက်တော့ပါဘူးရှင်။ စာအုပ်က catalog ထဲမှာ ဆက်ရှိနေပါမယ်။");
    await env.DB.prepare("DELETE FROM books WHERE id=?").bind(book.id).run();
    return editMessage(env, message.chat.id, message.message_id, `✅ <b>ဖျက်ပြီးပါပြီရှင်။</b>\n\n✍️ ${escapeHtml(book.author || "") }\n📖 ${escapeHtml(book.title || "") }\n\nChannel မူရင်း post ကတော့ မပျက်ပါဘူး။`);
  }
  const searchMatch = String(action || "").match(/^search:([a-z0-9]+):(\d+)$/);
  if (searchMatch) {
    const cachedQuery = searchSessionCache.get(searchMatch[1]);
    const session = cachedQuery ? { query: cachedQuery } : await env.DB.prepare("SELECT query FROM search_sessions WHERE token=? AND created_at>? ").bind(searchMatch[1], Math.floor(Date.now() / 1000) - 86400).first();
    if (!session) return editMessage(env, message.chat.id, message.message_id, "ဒီရှာဖွေမှု button သက်တမ်းကုန်သွားပါပြီရှင်။ စာအုပ်နာမည် ပြန်ရေးရှာပေးပါနော်။").catch(() => null);
    const stored = String(session.query || "");
    // Named searchQuery, never `query`: a local `query` here shadows the
    // callback_query parameter, so query.from?.id below read the search
    // string instead of the tapping user and page 2+ lost its
    // ❤️/🔔/🏠 Menu buttons (owner live test 2026-12-29).
    let searchQuery;
    let exact;
    let mention = "";
    let introIndex = 0;
    let formatRequest = "";
    let cachedRows = null;
    let storedChatType = "";
    try {
      const parsed = JSON.parse(stored);
      searchQuery = String(parsed.query || "");
      exact = Boolean(parsed.exact);
      mention = String(parsed.mention || "");
      introIndex = Number(parsed.introIndex) || 0;
      formatRequest = String(parsed.formatRequest || "");
      cachedRows = Array.isArray(parsed.rows) ? parsed.rows : null;
      storedChatType = parsed.chatType || "";
    } catch {
      exact = stored.startsWith("__exact__");
      searchQuery = stored.replace(/^__(?:exact|fuzzy)__/, "");
    }
    return sendSearchPage(env, message.chat.id, searchQuery, Number(searchMatch[2]), directMessageExtra(message), exact, searchMatch[1], message.message_id, mention, introIndex, cachedRows, formatRequest, resolveListChatType(storedChatType, searchChatType(message)), query.from?.id || null);
  }
  const catalogMatch = String(action || "").match(/^catalog:(authors|books):(\d+)(:d)?$/);
  if (catalogMatch) return catalogPage(env, message.chat.id, catalogMatch[1], Number(catalogMatch[2]), {}, message.message_id, resolveListChatType(catalogMatch[3] ? "channel_dm" : "", searchChatType(message)), query.from?.id || null);
}

export default {
  async scheduled(controller, env, ctx) {
    const morningRun = controller.cron === "30 0 * * *";
    const usageRun = controller.cron === "30 5 * * *";
    ctx.waitUntil((async () => {
      const job = (name, promise) => (promise ? promise.catch((error) => reportHandlerError(env, `cron:${name}`, error)) : null);
      await refreshRuntimeSettings(env, true).catch((error) => reportHandlerError(env, "cron:refreshSettings", error));
      await Promise.all([
        job("webhookSecretCheck", env.TELEGRAM_SECRET_TOKEN ? null
          : alertOwnerError(env, "webhook-secret-missing", new Error("TELEGRAM_SECRET_TOKEN is not set; webhook updates are being rejected (fail-closed). Set the secret, then POST /setup-webhook-secret."))),
        job("ensureWebhook", ensureWebhook(env)),
        job("cleanupDue", cleanupDue(env)),
        job("morningGreeting", morningRun ? sendMorningGreetings(env) : null),
        job("weeklyPopular", sendWeeklyPopularAnnouncements(env)),
        job("pruneWebhookUpdates", pruneWebhookUpdates(env)),
        job("pruneOldLogs", pruneOldLogs(env)),
        job("githubSync", syncPendingGitHub(env)),
        job("missingSweep", sweepMissingRequests(env)),
        job("missingThresholdSweep", sweepMissingThresholdAlerts(env)),
        job("memberTagSweep", sweepMemberTagReapply(env)),
        job("usageCheck", usageRun ? checkWorkerUsageAlert(env) : null),
      ]);
    })());
  },

  async fetch(request, env, ctx) {
    try {
      const pathname = new URL(request.url).pathname;
      if (pathname === "/health") {
        return new Response(`Worker OK; Telegram API: ${await telegramHealth(env)}; Webhook: ${await webhookHealth(env)}`);
      }
      // One-time/rotation setup: only a caller who already knows the
      // configured secret can ask the Worker to (re)register it with
      // Telegram via setWebhook. Inert while no secret is configured.
      const setupDecision = webhookSetupDecision({
        method: request.method,
        pathname,
        expectedSecret: env.TELEGRAM_SECRET_TOKEN,
        providedSecret: request.headers.get(WEBHOOK_SECRET_HEADER),
      });
      if (setupDecision === "reject") return new Response("Unauthorized", { status: 401 });
      if (setupDecision === "allow") {
        if (env.ENABLE_WEBHOOK !== "true" || !env.TELEGRAM_BOT_TOKEN || !env.WORKER_URL) {
          return new Response("Webhook is not configured", { status: 500 });
        }
        try {
          await ensureWebhook(env);
        } catch (error) {
          console.error("Webhook secret setup failed", error?.message || "unknown error");
          return new Response("Webhook setup failed", { status: 502 });
        }
        return new Response("Webhook secret configured");
      }
      if (request.method === "GET") return new Response("gemini-telegram-webhook is running");
      if (!webhookUpdateAllowed({
        expectedSecret: env.TELEGRAM_SECRET_TOKEN,
        providedSecret: request.headers.get(WEBHOOK_SECRET_HEADER),
      })) return new Response("Unauthorized", { status: 401 });
      const update = await request.json();
      if (!(await claimWebhookUpdate(env, update.update_id))) return new Response("OK");
      if (update.inline_query) {
        ctx.waitUntil(handleInlineQuery(env, update.inline_query).catch((error) => reportHandlerError(env, "update:inline_query", error)));
      } else if (update.business_connection) {
        ctx.waitUntil(handleBusinessConnection(env, update.business_connection).catch((error) => reportHandlerError(env, "update:business_connection", error)));
      } else if (update.business_message || update.edited_business_message) {
        if (update.business_message) {
          const businessMessage = update.business_message;
          const handler = secretaryAutoReply(env, businessMessage);
          ctx.waitUntil(handler.catch((error) => reportHandlerError(env, "update:business_message", error)));
        }
      } else if (update.channel_post || update.edited_channel_post) {
        const channelPost = update.channel_post || update.edited_channel_post;
        ctx.waitUntil(rememberChat(env, channelPost.chat).catch((error) => reportHandlerError(env, "update:remember_chat", error)));
        ctx.waitUntil(importChannelPost(env, channelPost).catch((error) => reportHandlerError(env, "update:channel_post", error)));
      } else if (update.callback_query) {
        ctx.waitUntil(handleCallback(env, update.callback_query).catch((error) => reportHandlerError(env, "update:callback_query", error)));
      } else if (update.chat_member) {
        ctx.waitUntil(membershipEvent(env, update, "member_status_changed").catch((error) => reportHandlerError(env, "update:chat_member", error)));
      } else if (update.my_chat_member) {
        ctx.waitUntil(membershipEvent(env, update, "bot_status_changed").catch((error) => reportHandlerError(env, "update:my_chat_member", error)));
      } else if (update.edited_message) {
        // Edits must not smuggle spam/foreign-script text past moderation.
        // Same message_id dedupes repeat edits of one message.
        ctx.waitUntil((async () => {
          await refreshRuntimeSettings(env).catch(() => {});
          const edited = update.edited_message;
          if (isGroupMessage(edited)) {
            if (await enforceSpamWordPolicy(env, edited)) return;
            if (await autoBanForeignScriptMessage(env, edited)) return;
          }
          await auditAction(env, edited, "message_edited", null, `message_id=${edited.message_id}`);
        })().catch((error) => reportHandlerError(env, "update:edited_message", error)));
      } else if (update.message) {
        const message = update.message;
        ctx.waitUntil((async () => {
          await rememberChat(env, message.chat);
          await enforceForwardPolicy(env, message).then(async (blocked) => {
            if (blocked) return null;
            if (message.text || message.caption || channelDirectMessageHasMedia(message)) {
              if (isGroupMessage(message) && autoDeleteEnabled(env) && String(message.text || "").trim().startsWith("/")) {
                await queueDelete(env, message.chat.id, message.message_id, commandDeleteSeconds(env));
              }
              return handleMessage(env, message);
            }
            return serviceEvent(env, message);
          });
        })().catch((error) => reportHandlerError(env, "update:message", error)));
      }
      return new Response("OK");
    } catch (error) {
      console.error("Fetch handler failed", error?.message || "unknown error");
      ctx.waitUntil(alertOwnerError(env, "fetch", error));
      return new Response("OK");
    }
  },
};
