import assert from "node:assert/strict";
import test from "node:test";
import {
  isChannelMenuGreeting,
  parseShelfMenuCallback,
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
  assert.deepEqual(parseShelfMenuCallback("menu:popular"), { kind: "popular" });
  assert.deepEqual(parseShelfMenuCallback("menu:requests"), { kind: "requests" });
  assert.deepEqual(parseShelfMenuCallback("menu:random"), { kind: "random", lastBookId: null });
  assert.deepEqual(parseShelfMenuCallback("menu:random:42"), { kind: "random", lastBookId: 42 });
  assert.deepEqual(parseShelfMenuCallback("menu:shelf"), { kind: "shelf", page: 0 });
  assert.deepEqual(parseShelfMenuCallback("menu:shelf:2"), { kind: "shelf", page: 2 });
  assert.deepEqual(parseShelfMenuCallback("shelf:toggle:7"), { kind: "toggle", bookId: 7, context: "", contextValue: null });
  assert.deepEqual(parseShelfMenuCallback("shelf:toggle:7:r7"), { kind: "toggle", bookId: 7, context: "r", contextValue: 7 });
  assert.deepEqual(parseShelfMenuCallback("shelf:toggle:7:s1"), { kind: "toggle", bookId: 7, context: "s", contextValue: 1 });
  assert.deepEqual(parseShelfMenuCallback("shelf:remove:7:1"), { kind: "remove", bookId: 7, page: 1 });
});

test("unknown or malformed callbacks are rejected", () => {
  for (const data of ["", "menu:", "menu:evil", "shelf:toggle:abc", "shelf:toggle:7:x1", "miss:req:abc", "search:tok:1"]) {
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
