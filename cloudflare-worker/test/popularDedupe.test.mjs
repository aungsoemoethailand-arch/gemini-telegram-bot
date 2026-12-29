import test from "node:test";
import assert from "node:assert/strict";
import { mergePopularRows } from "../src/popularDedupe.js";

// Mirror of index.js normalize() tone-mark stripping for these fixtures.
const norm = (v) => String(v || "").replace(/[့း]/gu, "").replace(/\s+/gu, "");

const book707 = { id: 707, title: "ခန်းဆောင်နီအိပ်မက်", author: "မြသန်းတင့်", link: "https://t.me/x/1" };

test("two spelling variants resolving to same book merge once", () => {
  const rows = [
    { search_key: "မြသန်းတင့်", query_text: "မြသန်းတင့်", total_searches: 72, user_ids: "1,2,3", last_searched_at: 200, book: book707 },
    { search_key: "မင်းလူ", query_text: "မင်းလူ", total_searches: 37, user_ids: "4,5", book: { id: 900, title: "ရယ်မောခြင်းပေါင်းချုပ်", author: "မင်းလူ", link: "l" } },
    { search_key: "မြသန်တင်", query_text: "မြသန်းတင့်", total_searches: 28, user_ids: "3,6,7", last_searched_at: 300, book: book707 },
  ];
  const merged = mergePopularRows(rows, norm);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].book.id, 707);
  assert.equal(merged[0].total_searches, 100); // 72 + 28 summed
  assert.equal(merged[0].unique_users, 5); // union {1,2,3,6,7}, user 3 once
  assert.equal(merged[0].variants, 2);
});

test("title-only and title+author queries merge by book id", () => {
  const rows = [
    { query_text: "ခန်းဆောင်နီအိပ်မက်", total_searches: 10, user_ids: ["a", "b"], book: book707 },
    { query_text: "ခန်းဆောင်နီအိပ်မက် မြသန်းတင့်", total_searches: 8, user_ids: ["b", "c"], book: book707 },
  ];
  const merged = mergePopularRows(rows, norm);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].total_searches, 18);
  assert.equal(merged[0].unique_users, 3);
});

test("no-book variants dedupe by normalized query, others stay separate", () => {
  const rows = [
    { query_text: "ဂျူး", total_searches: 30, user_ids: "1,2", book: null },
    { query_text: "ဂျူ", total_searches: 22, user_ids: "2,3", book: null },
    { query_text: "ခက်ဇော်", total_searches: 27, user_ids: "9", book: null },
  ];
  const merged = mergePopularRows(rows, norm);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].total_searches, 52);
  assert.equal(merged[0].unique_users, 3);
});

test("merged ranking can overtake and page 2 has no duplicates", () => {
  const rows = [];
  for (let i = 0; i < 12; i += 1) {
    rows.push({ query_text: `q${i}`, total_searches: 50 - i, user_ids: `u${i}`, book: { id: 100 + i, title: `t${i}`, link: "l" } });
  }
  // Variant of the last book pushes it to the top after merging.
  rows.push({ query_text: "q11 variant", total_searches: 40, user_ids: "ux", book: { id: 111, title: "t11", link: "l" } });
  const merged = mergePopularRows(rows, norm);
  assert.equal(merged.length, 10);
  assert.equal(merged[0].book.id, 111);
  assert.equal(merged[0].total_searches, 79);
  const ids = merged.map((r) => r.book.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.slice(5).length, 5); // page 2 full, distinct
});
