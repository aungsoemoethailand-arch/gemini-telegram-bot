// Full-handler regression test for the page-2 ❤️ bug (owner live test
// 2026-12-29, three rounds): the search pagination callback declared a
// local `let query` that shadowed the callback_query parameter, so
// query.from?.id was undefined, userId was null, and sendSearchPage
// rendered page 2+ with no ❤️ shelf, no 🔔 follow and no 🏠 Menu —
// while page 1 (initial search render) had them all. Unit tests of the
// layout helpers could never catch this; only simulating the real
// callback through worker.fetch does.
import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.js";
import { resolveListChatType } from "../src/listCard.js";

const BOOKS = Array.from({ length: 14 }, (_, i) => ({
  id: 600 - i,
  chat_id: -1002117460323,
  author: "တင်မောင်မြင့်",
  title: `စာအုပ် ${i + 1}`,
  category: "ဘာသာပြန်",
  link: `https://t.me/TheBookR/${3000 + i}?single`,
}));

function makeEnv(sessionJson) {
  const calls = [];
  const stmt = (sql) => ({
    bind: () => stmt(sql),
    first: async () => (sql.includes("search_sessions") ? { query: sessionJson } : null),
    all: async () => ({ results: [] }),
    run: async () => ({ success: true, meta: { changes: 1 } }),
  });
  const env = {
    TELEGRAM_BOT_TOKEN: "test",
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
  return { env, calls };
}

async function tapNext(sessionJson, updateId) {
  const { env, calls } = makeEnv(sessionJson);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ method: String(url).split("/").pop(), body: JSON.parse(opts.body || "{}") });
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 999 } }) };
  };
  try {
    // Realistic Channel DM callback shape: the bot's own message is sent
    // as the channel (sender_chat), chat.type is "channel", and both
    // is_direct_messages and the direct-messages topic are absent.
    const update = {
      update_id: updateId,
      callback_query: {
        id: "cb1",
        from: { id: 2091634589, first_name: "Thurain", username: "thurain8920" },
        data: "search:510faae34061:1",
        message: {
          message_id: 555,
          date: 1798561900,
          sender_chat: { id: -1002117460323, type: "channel", title: "Whisper Of Words - Mm Epub" },
          chat: { id: -1002117460323, type: "channel", title: "Whisper Of Words - Mm Epub" },
          text: "page1",
        },
      },
    };
    const waits = [];
    const ctx = { waitUntil: (p) => waits.push(Promise.resolve(p)) };
    const req = new Request("https://example.workers.dev/", {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "s3cret" },
      body: JSON.stringify(update),
    });
    const res = await worker.fetch(req, env, ctx);
    assert.equal(res.status, 200);
    await Promise.all(waits);
    return calls;
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function page2Buttons(calls) {
  const edit = calls.find((c) => c.method === "editMessageText");
  assert.ok(edit, "page 2 edit must be sent");
  const blocks = edit.body.rich_message?.blocks || [];
  assert.ok(
    blocks.some((b) => b.type === "paragraph" && String(b.text).includes("စာမျက်နှာ 2/3")),
    "must render page 2",
  );
  return blocks.filter((b) => b.type === "buttons").flatMap((b) => b.buttons);
}

test("search page 2 keeps ❤️ shelf, 🔔 follow and 🏠 Menu in Channel DM", async () => {
  const session = JSON.stringify({
    query: "တင်မောင်မြင့်", exact: false, mention: "", introIndex: 0,
    formatRequest: "", rows: BOOKS, chatType: "channel_dm",
  });
  const buttons = page2Buttons(await tapNext(session, 910001));
  const hearts = buttons.filter((b) => b.text === "❤️" || b.text === "💔");
  assert.equal(hearts.length, 5, "one ❤️ per book on page 2");
  assert.ok(hearts.every((b) => /^shelf:toggle:\d+:q510faae34061\.1$/.test(b.callback_data)));
  assert.ok(buttons.some((b) => String(b.callback_data || "").startsWith("author:toggle:")), "🔔 follow present");
  assert.ok(buttons.some((b) => b.callback_data === "menu:home"), "🏠 Menu present");
  assert.ok(buttons.some((b) => b.callback_data === "search:510faae34061:0"), "⬅️ prev present");
  assert.ok(buttons.some((b) => b.callback_data === "search:510faae34061:2"), "နောက် ➡️ present");
});

test("legacy session without stored chatType still keeps page 2 buttons", async () => {
  const session = JSON.stringify({
    query: "တင်မောင်မြင့်", exact: false, mention: "", introIndex: 0,
    formatRequest: "", rows: BOOKS,
  });
  const buttons = page2Buttons(await tapNext(session, 910002));
  assert.equal(buttons.filter((b) => b.text === "❤️" || b.text === "💔").length, 5);
  assert.ok(buttons.some((b) => b.callback_data === "menu:home"));
});

test("resolveListChatType maps legacy channel detection to channel_dm", () => {
  assert.equal(resolveListChatType("", "channel"), "channel_dm");
  assert.equal(resolveListChatType("channel_dm", "channel"), "channel_dm");
  assert.equal(resolveListChatType("", "private"), "private");
  assert.equal(resolveListChatType("", "supergroup"), "supergroup");
  assert.equal(resolveListChatType("private", "channel"), "private");
});
