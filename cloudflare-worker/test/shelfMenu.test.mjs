import assert from "node:assert/strict";
import test from "node:test";
import {
  directMessagesTopicId,
  isChannelDirectMessage,
  isChannelMenuGreeting,
  parseShelfMenuCallback,
  rankHeartBooks,
  saveToggleLabel,
  shelfPage,
} from "../src/shelfMenu.js";

test("greetings and menu words open the menu", () => {
  for (const text of ["မင်္ဂလာပါ", "မင်္ဂလာပါရှင်။", "hi", "Hello!", "menu", "မီနူး", "start", "/start", "/menu", "/start@wowgeminiai_bot"]) {
    assert.equal(isChannelMenuGreeting(text), true, text);
  }
});

test("real searches and questions are never intercepted", () => {
  for (const text of [
    "မောင်းမတထောင်",
    "မင်္ဂလာပါ စာအုပ်ရှိလား",
    "hello ဒီစာအုပ်အကြောင်း ပြောပြ",
    "menu စာအုပ်",
    "/search မောင်းမတထောင်",
    "",
    "ဒီစာရေးသူရဲ့ စာအုပ်တွေ ရှိလား ပြောပြပေးပါရှင် ကျေးဇူးပါ",
  ]) {
    assert.equal(isChannelMenuGreeting(text), false, text);
  }
});

test("callback parsing covers menu, random, shelf, toggle, remove", () => {
  assert.deepEqual(parseShelfMenuCallback("menu:home"), { kind: "home" });
  assert.deepEqual(parseShelfMenuCallback("menu:popular"), { kind: "popular", tab: "search", page: 0 });
  assert.deepEqual(parseShelfMenuCallback("menu:popular:1"), { kind: "popular", tab: "search", page: 1 });
  assert.deepEqual(parseShelfMenuCallback("menu:popular:s:1"), { kind: "popular", tab: "search", page: 1 });
  assert.deepEqual(parseShelfMenuCallback("menu:popular:h"), { kind: "popular", tab: "hearts", page: 0 });
  assert.deepEqual(parseShelfMenuCallback("menu:popular:h:0"), { kind: "popular", tab: "hearts", page: 0 });
  assert.deepEqual(parseShelfMenuCallback("menu:popular:h:1"), { kind: "popular", tab: "hearts", page: 1 });
  assert.deepEqual(parseShelfMenuCallback("menu:requests"), { kind: "requests", page: 0 });
  assert.deepEqual(parseShelfMenuCallback("menu:requests:2"), { kind: "requests", page: 2 });
  assert.deepEqual(parseShelfMenuCallback("menu:random"), { kind: "random", lastBookId: null });
  assert.deepEqual(parseShelfMenuCallback("menu:random:42"), { kind: "random", lastBookId: 42 });
  assert.deepEqual(parseShelfMenuCallback("menu:shelf"), { kind: "shelf", page: 0 });
  assert.deepEqual(parseShelfMenuCallback("menu:shelf:2"), { kind: "shelf", page: 2 });
  assert.deepEqual(parseShelfMenuCallback("shelf:toggle:7"), { kind: "toggle", bookId: 7, context: "", contextValue: null });
  assert.deepEqual(parseShelfMenuCallback("shelf:toggle:7:r7"), { kind: "toggle", bookId: 7, context: "r", contextValue: 7 });
  assert.deepEqual(parseShelfMenuCallback("shelf:toggle:7:s1"), { kind: "toggle", bookId: 7, context: "s", contextValue: 1 });
  assert.deepEqual(parseShelfMenuCallback("shelf:remove:7:1"), { kind: "remove", bookId: 7, page: 1 });
  // In-place re-render contexts: popular / catalog page / search session page.
  assert.deepEqual(parseShelfMenuCallback("shelf:toggle:7:p"), { kind: "toggle", bookId: 7, context: "p", contextValue: null });
  assert.deepEqual(parseShelfMenuCallback("shelf:toggle:7:p1"), { kind: "toggle", bookId: 7, context: "p", contextValue: 1 });
  assert.deepEqual(parseShelfMenuCallback("shelf:toggle:7:h0"), { kind: "toggle", bookId: 7, context: "h", contextValue: 0 });
  assert.deepEqual(parseShelfMenuCallback("shelf:toggle:7:h1"), { kind: "toggle", bookId: 7, context: "h", contextValue: 1 });
  assert.deepEqual(parseShelfMenuCallback("shelf:toggle:7:c2"), { kind: "toggle", bookId: 7, context: "c", contextValue: 2 });
  assert.deepEqual(parseShelfMenuCallback("shelf:toggle:7:qabc123.1"), { kind: "toggle", bookId: 7, context: "q", contextValue: 1, contextToken: "abc123" });
});

test("unknown or malformed callbacks are rejected", () => {
  for (const data of ["", "menu:", "menu:evil", "menu:popular:x:1", "shelf:toggle:abc", "shelf:toggle:7:x1", "miss:req:abc", "search:tok:1"]) {
    assert.equal(parseShelfMenuCallback(data), null, data);
  }
});

test("shelf paging clamps and slices 5 per page", () => {
  const items = Array.from({ length: 12 }, (_, i) => i + 1);
  assert.deepEqual(shelfPage(items, 0).items, [1, 2, 3, 4, 5]);
  assert.deepEqual(shelfPage(items, 2).items, [11, 12]);
  assert.equal(shelfPage(items, 99).page, 2);
  assert.equal(shelfPage(items, -3).page, 0);
  assert.equal(shelfPage([], 0).pageCount, 1);
  assert.equal(shelfPage(items, 1).total, 12);
});

test("save toggle label reflects saved state", () => {
  assert.equal(saveToggleLabel(false), "❤️ သိမ်းထားမယ်");
  assert.equal(saveToggleLabel(true), "💔 စင်ကနေ ဖယ်မယ်");
});

test("Channel DM detection accepts bot callback message shapes", () => {
  // Incoming user message in Channel DM.
  assert.equal(isChannelDirectMessage({
    chat: { id: -1001, type: "channel", is_direct_messages: true },
    direct_messages_topic_id: 55,
  }), true);
  // Live bug shape: bot's own menu/search message sent as the channel, so
  // sender_chat is present on callback_query.message. Must be accepted;
  // the tapping user is query.from, checked separately.
  assert.equal(isChannelDirectMessage({
    chat: { id: -1001, type: "channel", is_direct_messages: true },
    sender_chat: { id: -1001, type: "channel" },
    direct_messages_topic_id: 55,
  }), true);
  // Topic-only shape: is_direct_messages omitted on the callback message.
  assert.equal(isChannelDirectMessage({
    chat: { id: -1001, type: "channel" },
    sender_chat: { id: -1001, type: "channel" },
    direct_messages_topic: { topic_id: 55 },
  }), true);
  assert.equal(directMessagesTopicId({ direct_messages_topic: { topic_id: 55 } }), 55);
});

test("Channel DM detection refuses group, Bot DM and channel posts", () => {
  assert.equal(isChannelDirectMessage({ chat: { id: -1002, type: "supergroup" } }), false);
  // Forum group thread id alone is not a direct-messages topic.
  assert.equal(isChannelDirectMessage({
    chat: { id: -1002, type: "supergroup" },
    message_thread_id: 9,
    sender_chat: { id: -1002, type: "supergroup" },
  }), false);
  assert.equal(isChannelDirectMessage({ chat: { id: 123, type: "private" } }), false);
  // Plain channel post: sender_chat is the channel but no DM flag/topic.
  assert.equal(isChannelDirectMessage({
    chat: { id: -1001, type: "channel" },
    sender_chat: { id: -1001, type: "channel" },
  }), false);
  assert.equal(isChannelDirectMessage(null), false);
  assert.equal(isChannelDirectMessage({}), false);
});

test("popular top-10 paginates 5 per page", () => {
  const items = Array.from({ length: 10 }, (_, i) => i + 1);
  assert.deepEqual(shelfPage(items, 0).items, [1, 2, 3, 4, 5]);
  assert.deepEqual(shelfPage(items, 1).items, [6, 7, 8, 9, 10]);
  assert.equal(shelfPage(items, 1).pageCount, 2);
  assert.equal(shelfPage(items, 5).page, 1);
});

test("hearts ranking needs 3+ savers, orders by savers then latest save", () => {
  const rows = [
    { id: 1, save_users: 2, latest_saved_at: 999 },
    { id: 2, save_users: 5, latest_saved_at: 100 },
    { id: 3, save_users: 5, latest_saved_at: 200 },
    { id: 4, save_users: 3, latest_saved_at: 300 },
    { id: 5, save_users: 9, latest_saved_at: 50 },
  ];
  assert.deepEqual(rankHeartBooks(rows).map((r) => r.id), [5, 3, 2, 4]);
  assert.deepEqual(rankHeartBooks(rows, 2).map((r) => r.id), [5, 3]);
  assert.deepEqual(rankHeartBooks([]), []);
  assert.deepEqual(rankHeartBooks(null), []);
});
