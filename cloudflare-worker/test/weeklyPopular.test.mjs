import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  WEEKLY_POPULAR_CHANNEL_DM_URL,
  WEEKLY_POPULAR_FOOTER,
  WEEKLY_POPULAR_FOOTER_RICH_TEXT,
  WEEKLY_POPULAR_HEADING,
  isMondayDate,
  myanmarNumber,
  previousWeekKey,
  selectWeeklyPopularBooks,
  weeklyPopularBlocks,
  weeklyPopularHtml,
  weeklyPopularWindowOpen,
} from "../src/weeklyPopular.js";
import { mergePopularRows } from "../src/popularDedupe.js";
import { categoryForSetting } from "../src/settingsMenu.js";

const book = (id, title = `စာအုပ်${id}`, author = `ဆရာ${id}`) =>
  ({ id, title, author, link: `https://t.me/TheBookR/${id}` });
const row = (id, users, searches = users) =>
  ({ query_text: `q${id}`, total_searches: searches, unique_users: users, book: book(id) });

test("Monday only, from 17:00 Myanmar, late Monday evening still sends", () => {
  // 2027-01-04 is a Monday; 2026-12-30 is a Wednesday.
  assert.equal(isMondayDate("2027-01-04"), true);
  assert.equal(isMondayDate("2026-12-30"), false);
  assert.equal(weeklyPopularWindowOpen({ date: "2027-01-04", hour: 17, minute: 0 }), true);
  assert.equal(weeklyPopularWindowOpen({ date: "2027-01-04", hour: 16, minute: 59 }), false);
  assert.equal(weeklyPopularWindowOpen({ date: "2027-01-04", hour: 7, minute: 0 }), false);
  assert.equal(weeklyPopularWindowOpen({ date: "2027-01-04", hour: 12, minute: 0 }), false);
  assert.equal(weeklyPopularWindowOpen({ date: "2027-01-04", hour: 20, minute: 30 }), true);
  assert.equal(weeklyPopularWindowOpen({ date: "2026-12-30", hour: 17, minute: 0 }), false);
  // Missed Monday evening: Tuesday never sends (that week is skipped).
  assert.equal(weeklyPopularWindowOpen({ date: "2027-01-05", hour: 7, minute: 0 }), false);
  assert.equal(weeklyPopularWindowOpen({ date: "2027-01-05", hour: 17, minute: 0 }), false);
});

test("announced week is the previous Mon-Sun week", () => {
  assert.equal(previousWeekKey("2027-01-04"), "2026-12-28");
  assert.equal(previousWeekKey("2026-12-28"), "2026-12-21");
});

test("top 5 qualifying books, deduped by book, >=5 distinct users", () => {
  const merged = mergePopularRows([
    { query_text: "မြသန်းတင့်", total_searches: 11, user_ids: "1,2,3,4,5,6,7,8,9,10,11", book: book(7) },
    { query_text: "မြသန်တင်", total_searches: 6, user_ids: "1,2,12,13,14,15", book: book(7) },
    row(1, 12), row(2, 9), row(3, 8), row(4, 7), row(5, 6), row(6, 5),
  ], (value) => String(value).replace(/[့း]/g, ""), 10);
  const books = selectWeeklyPopularBooks(merged);
  assert.equal(books.length, 5);
  assert.equal(new Set(books.map((b) => b.id)).size, 5);
  assert.equal(books[0].id, 7); // merged 17 searches ranks first, once
});

test("skip announcement when fewer than 3 books qualify", () => {
  assert.deepEqual(selectWeeklyPopularBooks([row(1, 9), row(2, 8), row(3, 4)]), []);
  assert.deepEqual(selectWeeklyPopularBooks([]), []);
  // Unresolved queries and linkless books never qualify.
  assert.deepEqual(selectWeeklyPopularBooks([
    { query_text: "x", total_searches: 20, unique_users: 15, book: null },
    { query_text: "y", total_searches: 20, unique_users: 15, book: { id: 9, title: "t", link: "" } },
    row(1, 9), row(2, 8),
  ]), []);
  assert.equal(selectWeeklyPopularBooks([row(1, 9), row(2, 8), row(3, 5)]).length, 3);
});

test("mockup wording: heading, numbered read buttons own rows, footer", () => {
  const books = [book(1, "ခန်းဆောင်နီအိပ်မက်", "မြသန်းတင့်"), book(2, "အမှတ်တရ", "ဂျူး"), book(3)];
  const blocks = weeklyPopularBlocks(books);
  assert.deepEqual(blocks[0], { type: "heading", size: 2, text: WEEKLY_POPULAR_HEADING });
  assert.equal(WEEKLY_POPULAR_HEADING, "🔥 ဒီအပတ် လူကြိုက်အများဆုံး စာအုပ်များ");
  assert.equal(blocks.length, 5);
  assert.deepEqual(blocks[1].buttons, [{ text: "📖 ၁။ ခန်းဆောင်နီအိပ်မက် — မြသန်းတင့်", url: "https://t.me/TheBookR/1" }]);
  assert.deepEqual(blocks[2].buttons, [{ text: "📖 ၂။ အမှတ်တရ — ဂျူး", url: "https://t.me/TheBookR/2" }]);
  assert.deepEqual(blocks[4], { type: "paragraph", text: WEEKLY_POPULAR_FOOTER_RICH_TEXT });
  // Footer wording unchanged; "Channel Direct Message" is a link.
  assert.equal(WEEKLY_POPULAR_FOOTER, "စာအုပ်ရှာချင်ရင် Channel Direct Message မှာ နာမည်ရိုက်ရှာပါ");
  assert.equal(WEEKLY_POPULAR_CHANNEL_DM_URL, "http://t.me/TheBookR?direct");
  assert.deepEqual(WEEKLY_POPULAR_FOOTER_RICH_TEXT[1],
    { type: "url", text: "Channel Direct Message", url: "http://t.me/TheBookR?direct" });
  assert.equal(WEEKLY_POPULAR_FOOTER_RICH_TEXT.map(
    (part) => (typeof part === "string" ? part : part.text)).join(""), WEEKLY_POPULAR_FOOTER);
  assert.equal(myanmarNumber(5), "၅");

  const escape = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const html = weeklyPopularHtml([book(1, "a<b", "c&d")], escape);
  assert.match(html, /🔥 ဒီအပတ် လူကြိုက်အများဆုံး စာအုပ်များ/);
  assert.match(html, /၁။ <a href="https:\/\/t\.me\/TheBookR\/1">📖 a&lt;b — c&amp;d<\/a>/);
  assert.match(html, /စာအုပ်ရှာချင်ရင် <a href="http:\/\/t\.me\/TheBookR\?direct">Channel Direct Message<\/a> မှာ နာမည်ရိုက်ရှာပါ/);
});

test("toggle lives in the group settings category, default on", () => {
  assert.equal(categoryForSetting("weekly_popular"), "group");
  const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(source, /\["weekly_popular", "🔥 အပတ်စဉ် လူကြိုက်အများဆုံး ကြေညာချက်", "WEEKLY_POPULAR_ENABLED"\]/);
  // Env key unset -> settingEnvDefault true (default ON); only an
  // explicit false/0 env or the Settings toggle turns it off.
  assert.match(source, /runtimeSetting\(env, "weekly_popular", settingDefault\(env, "WEEKLY_POPULAR_ENABLED"\)\)/);
});

test("wiring: cron job, reservation dedupe, never auto-deleted", () => {
  const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(source, /job\("weeklyPopular", sendWeeklyPopularAnnouncements\(env\)\)/);
  assert.match(source, /INSERT OR IGNORE INTO weekly_popular_announcements\(chat_id,week_key,sent_at\)/);
  assert.match(source, /DELETE FROM weekly_popular_announcements WHERE chat_id=\? AND week_key=\?/);
  assert.match(source, /alertOwnerError\(env, "cron:weeklyPopular", error\)/);
  assert.match(source, /await sleep\(100\);/);
  // The announcement send path must not queue auto-delete.
  const fn = source.slice(source.indexOf("async function sendWeeklyPopularAnnouncements"));
  const body = fn.slice(0, fn.indexOf("\nasync function resolveUserId"));
  assert.doesNotMatch(body, /queueDelete|cleanup_tasks/);
  assert.match(body, /connectedGroups\(env\)/);
  assert.match(body, /richSearchEnabled\(env, "group"\)/);
  // Third cron: 10:30 UTC = 17:00 Myanmar, alongside 07:00 and 12:00.
  const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(wrangler, /crons = \["30 0 \* \* \*", "30 5 \* \* \*", "30 10 \* \* \*"\]/);
  // Morning greeting and usage check stay pinned to their own crons,
  // so the 17:00 run cannot re-send either.
  assert.match(source, /const morningRun = controller\.cron === "30 0 \* \* \*";/);
  assert.match(source, /const usageRun = controller\.cron === "30 5 \* \* \*";/);
});

test("migration creates the reservation table and is idempotent-shaped", () => {
  const sql = readFileSync(new URL("../migrations/0033_weekly_popular_announcements.sql", import.meta.url), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS weekly_popular_announcements/);
  assert.match(sql, /PRIMARY KEY \(chat_id, week_key\)/);
});
