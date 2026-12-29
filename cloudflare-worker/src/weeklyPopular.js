// Pure helpers for the weekly popular-books group announcement
// (owner choice 2026-12-30: Group မှာ တနင်္လာနေ့ တင်မယ်, mockup
// widget-4349cefe0a43; time moved to Monday 17:00 Myanmar the same
// day: "ညနေ 5 နာရီမှ").
//
// Every Monday at 17:00 Myanmar time each connected group gets the
// previous week's top 5 popular books. Data is the existing weekly
// popular-search period (popular_search_periods, period_key = that
// week's Monday), merged by resolved book via popularDedupe.js, so the
// announcement can never list one book twice. A book qualifies only
// when at least 5 distinct people searched it that week (same bar as
// the 🔥 popular tab); fewer than 3 qualifying books means no post at
// all rather than a thin/empty announcement.

export const WEEKLY_POPULAR_HEADING = "🔥 ဒီအပတ် လူကြိုက်အများဆုံး စာအုပ်များ";
export const WEEKLY_POPULAR_FOOTER =
  "စာအုပ်ရှာချင်ရင် Channel Direct Message မှာ နာမည်ရိုက်ရှာပါ";
// Owner 2026-12-30: the words "Channel Direct Message" in the footer
// are a tappable link to the Channel DM (same URL as the Bot DM
// redirect). Rich paragraph text is a RichText array with a
// {type:"url",text,url} segment; HTML fallback uses <a href>.
export const WEEKLY_POPULAR_CHANNEL_DM_URL = "http://t.me/TheBookR?direct";
export const WEEKLY_POPULAR_FOOTER_RICH_TEXT = [
  "စာအုပ်ရှာချင်ရင် ",
  { type: "url", text: "Channel Direct Message", url: WEEKLY_POPULAR_CHANNEL_DM_URL },
  " မှာ နာမည်ရိုက်ရှာပါ",
];
export const WEEKLY_POPULAR_MIN_USERS = 5;
export const WEEKLY_POPULAR_MIN_BOOKS = 3;
export const WEEKLY_POPULAR_TOP = 5;

const MYANMAR_DIGITS = ["၀", "၁", "၂", "၃", "၄", "၅", "၆", "၇", "၈", "၉"];
export function myanmarNumber(value) {
  return String(value).replace(/\d/g, (digit) => MYANMAR_DIGITS[Number(digit)]);
}

// Monday check from a Myanmar calendar date (YYYY-MM-DD). The date is
// already Myanmar-local, so weekday math in UTC on that date is exact.
export function isMondayDate(dateText) {
  const date = new Date(`${dateText}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.getUTCDay() === 1;
}

// Announcement window: Monday from 17:00 Myanmar onwards. The 17:00
// Myanmar cron (10:30 UTC) is the normal run; a late run the same
// Monday evening still sends. There is no later cron that day, so if
// the Monday evening run is missed entirely that week is skipped
// rather than posting on the wrong day. Other days never send. The
// per-group reservation row guarantees exactly once per week.
export function weeklyPopularWindowOpen(clock) {
  return isMondayDate(clock?.date) && Number(clock?.hour) >= 17;
}

// period_key of the week being announced: the Monday before this
// Monday (the last full Mon-Sun week of searches).
export function previousWeekKey(mondayDateText) {
  const date = new Date(`${mondayDateText}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 7);
  return date.toISOString().slice(0, 10);
}

// Merged popular rows -> announcement books. Rows without a resolved
// book (title/link) or under the distinct-user bar do not qualify;
// returns [] when fewer than WEEKLY_POPULAR_MIN_BOOKS qualify so the
// caller skips the announcement entirely.
export function selectWeeklyPopularBooks(mergedRows) {
  const books = [];
  const seen = new Set();
  for (const row of mergedRows || []) {
    const book = row?.book;
    if (!book?.id || !String(book.title || "").trim() || !String(book.link || "").trim()) continue;
    if (Number(row.unique_users || 0) < WEEKLY_POPULAR_MIN_USERS) continue;
    if (seen.has(Number(book.id))) continue;
    seen.add(Number(book.id));
    books.push(book);
    if (books.length >= WEEKLY_POPULAR_TOP) break;
  }
  return books.length >= WEEKLY_POPULAR_MIN_BOOKS ? books : [];
}

function bookLabel(book) {
  const title = String(book?.title || "").trim();
  const author = String(book?.author || "").trim();
  return author ? `${title} — ${author}` : title;
}

// Rich blocks exactly as the approved mockup: heading, one numbered
// 📖 read-link button per book on its own row, footer paragraph.
export function weeklyPopularBlocks(books) {
  const blocks = [{ type: "heading", size: 2, text: WEEKLY_POPULAR_HEADING }];
  (books || []).forEach((book, index) => {
    blocks.push({
      type: "buttons",
      align: "center",
      buttons: [{
        text: `📖 ${myanmarNumber(index + 1)}။ ${bookLabel(book)}`,
        url: book.link,
      }],
    });
  });
  blocks.push({ type: "paragraph", text: WEEKLY_POPULAR_FOOTER_RICH_TEXT });
  return blocks;
}

export function weeklyPopularHtml(books, escapeHtml) {
  const lines = [`<b>${escapeHtml(WEEKLY_POPULAR_HEADING)}</b>`, ""];
  (books || []).forEach((book, index) => {
    lines.push(
      `${myanmarNumber(index + 1)}။ <a href="${escapeHtml(book.link)}">📖 ${escapeHtml(bookLabel(book))}</a>`);
  });
  lines.push("", `စာအုပ်ရှာချင်ရင် <a href="${WEEKLY_POPULAR_CHANNEL_DM_URL}">Channel Direct Message</a> မှာ နာမည်ရိုက်ရှာပါ`);
  return lines.join("\n");
}
