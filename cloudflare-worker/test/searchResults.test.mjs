// Search total count (owner item 3, 2026-12-30): results were capped
// at 40, so a broad author/category search claimed "စုစုပေါင်း (40) အုပ်"
// even when more matched. Now every match returns, the heading shows
// the true total, pagination reaches the last page, and the search
// session stores book ids only so its payload stays small.
import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.js";
import {
  rehydrateSessionRows,
  searchTotalText,
  sessionRowRefs,
  sessionRowsNeedRehydrate,
} from "../src/searchResults.js";

test("session refs are ids only and rehydrate from the catalog", () => {
  const rows = [
    { id: 7, chat_id: -1, author: "က", title: "ခ", category: "ရသ", link: "https://t.me/x/1" },
    { id: 8, chat_id: -1, author: "က", title: "ဂ", category: "", link: "https://t.me/x/2" },
  ];
  const refs = sessionRowRefs(rows);
  assert.deepEqual(refs, [{ id: 7 }, { id: 8 }]);
  assert.equal(sessionRowsNeedRehydrate(refs), true);
  const byId = new Map(rows.map((row) => [row.id, row]));
  assert.deepEqual(rehydrateSessionRows(refs, byId), rows);
  // A book deleted after the search drops out instead of breaking pages.
  assert.deepEqual(rehydrateSessionRows([...refs, { id: 999 }], byId), rows);
  // Legacy sessions stored full rows and pass through untouched.
  assert.equal(sessionRowsNeedRehydrate(rows), false);
  assert.deepEqual(rehydrateSessionRows(rows, new Map()), rows);
  // A 716-book result set stays a few KB of session JSON.
  const big = sessionRowRefs(Array.from({ length: 716 }, (_, i) => ({ id: i + 1 })));
  assert.ok(JSON.stringify(big).length < 8192);
});

test("secretary total wording says how many are shown", () => {
  assert.equal(searchTotalText(55, 5), "စာအုပ် 55 အုပ် (5 အုပ် ပြထားပါတယ်)");
  assert.equal(searchTotalText(5, 5), "စာအုပ် 5 အုပ်");
  assert.equal(searchTotalText(3, 3), "စာအုပ် 3 အုပ်");
});

const AUTHOR = "စမ်းသပ်စာရေးဆရာ";
const BOOKS = Array.from({ length: 55 }, (_, i) => ({
  id: 900 - i,
  chat_id: -1002117460323,
  author: AUTHOR,
  title: `စမ်းသပ်စာအုပ် ${i + 1}`,
  category: "ဘာသာပြန်",
  link: `https://t.me/TheBookR/${4000 + i}?single`,
  normalized_title: "",
  normalized_author: "",
  is_review: 0,
}));

function makeEnv(captured) {
  const stmt = (sql) => ({
    bind: (...args) => {
      if (sql.includes("INSERT OR REPLACE INTO search_sessions")) {
        captured.sessionJson = args[1];
      }
      return stmt(sql);
    },
    first: async () => (sql.includes("search_sessions") && captured.sessionJson
      ? { query: captured.sessionJson }
      : null),
    all: async () => ({ results: sql.includes("FROM books") ? BOOKS : [] }),
    run: async () => ({ success: true, meta: { changes: 1 } }),
  });
  return {
    TELEGRAM_BOT_TOKEN: "test-token",
    TELEGRAM_SECRET_TOKEN: "s3cret",
    ENABLE_WEBHOOK: "true",
    WORKER_URL: "https://example.workers.dev",
    ADMIN_TELEGRAM_ID2: "7930855703",
    ENABLE_RICH_MESSAGES: "true",
    RICH_MESSAGES_CHANNEL_DM: "true",
    RICH_MESSAGES_PRIVATE: "true",
    RICH_MESSAGES_GROUP: "true",
    DB: { prepare: (sql) => stmt(sql), batch: async () => [] },
  };
}

async function dispatch(env, update) {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ method: String(url).split("/").pop(), body: JSON.parse(opts.body || "{}") });
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 999 } }) };
  };
  try {
    const waits = [];
    const req = new Request("https://example.workers.dev/", {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "s3cret" },
      body: JSON.stringify(update),
    });
    const res = await worker.fetch(req, env, { waitUntil: (p) => waits.push(Promise.resolve(p)) });
    assert.equal(res.status, 200);
    await Promise.all(waits);
    return calls;
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function richBlocks(calls) {
  const send = calls.find((c) => c.body.rich_message?.blocks);
  assert.ok(send, "a Rich message must be sent");
  return send.body.rich_message.blocks;
}

test("author search over 40 books shows the true total and last page", async () => {
  const captured = {};
  const env = makeEnv(captured);
  const calls = await dispatch(env, {
    update_id: 920001,
    message: {
      message_id: 1,
      date: 1798561900,
      from: { id: 2091634589, first_name: "Thurain", username: "thurain8920" },
      chat: { id: -1002117460323, type: "channel", title: "Whisper Of Words", is_direct_messages: true },
      direct_messages_topic: { topic_id: 42 },
      text: AUTHOR,
    },
  });
  const blocks = richBlocks(calls);
  assert.ok(
    blocks.some((b) => b.type === "paragraph" && String(b.text).includes("စာအုပ် 55 အုပ် · စာမျက်နှာ 1/11")),
    "heading must show the true total 55, not the old cap 40",
  );
  const buttons = blocks.filter((b) => b.type === "buttons").flatMap((b) => b.buttons);
  const next = buttons.find((b) => /^search:[a-z0-9]+:1$/.test(b.callback_data || ""));
  assert.ok(next, "next-page button present");
  const token = next.callback_data.split(":")[1];

  // Session stores all 55 ids, not full rows.
  const stored = JSON.parse(captured.sessionJson);
  assert.equal(stored.rows.length, 55);
  assert.ok(stored.rows.every((row) => Object.keys(row).length === 1 && row.id != null));

  // Last page (11/11) renders the final 5 books with ❤️ buttons.
  const lastCalls = await dispatch(env, {
    update_id: 920002,
    callback_query: {
      id: "cb-last",
      from: { id: 2091634589, first_name: "Thurain", username: "thurain8920" },
      data: `search:${token}:10`,
      message: {
        message_id: 555,
        date: 1798561900,
        sender_chat: { id: -1002117460323, type: "channel", title: "Whisper Of Words" },
        chat: { id: -1002117460323, type: "channel", title: "Whisper Of Words" },
        text: "page1",
      },
    },
  });
  const lastBlocks = richBlocks(lastCalls);
  assert.ok(
    lastBlocks.some((b) => b.type === "paragraph" && String(b.text).includes("စာအုပ် 55 အုပ် · စာမျက်နှာ 11/11")),
    "last page keeps the true total",
  );
  const lastButtons = lastBlocks.filter((b) => b.type === "buttons").flatMap((b) => b.buttons);
  assert.equal(lastButtons.filter((b) => b.text === "❤️" || b.text === "💔").length, 5);
  assert.ok(lastButtons.some((b) => b.callback_data === `search:${token}:9`), "prev present on last page");
  assert.ok(!lastButtons.some((b) => b.callback_data === `search:${token}:11`), "no page beyond the last");
});
