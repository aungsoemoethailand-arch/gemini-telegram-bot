import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  isBroadcastGroupChat,
  isChannelDirectMessagesChat,
  storedChatType,
} from "../src/connectedChats.js";

test("channel DM chat (supergroup + is_direct_messages) is not a broadcast group", () => {
  const channelDm = { id: -2072117460323, type: "supergroup", is_direct_messages: true };
  assert.equal(isChannelDirectMessagesChat(channelDm), true);
  assert.equal(isBroadcastGroupChat(channelDm), false);
  assert.equal(storedChatType(channelDm), "channel_dm");
});

test("real groups and supergroups stay broadcast groups", () => {
  assert.equal(isBroadcastGroupChat({ type: "group" }), true);
  assert.equal(isBroadcastGroupChat({ type: "supergroup" }), true);
  assert.equal(storedChatType({ type: "supergroup" }), "supergroup");
  assert.equal(storedChatType({ type: "group" }), "group");
});

test("channel, private and missing chats are never broadcast groups", () => {
  assert.equal(isBroadcastGroupChat({ type: "channel" }), false);
  assert.equal(isBroadcastGroupChat({ type: "private" }), false);
  assert.equal(isBroadcastGroupChat(null), false);
  assert.equal(isBroadcastGroupChat(undefined), false);
  assert.equal(storedChatType({ type: "channel" }), "channel");
});

test("wiring: rememberChat stores channel_dm, connectedGroups live-filters", () => {
  const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(source, /storedChatType\(chat\)/);
  assert.match(source, /if \(!isBroadcastGroupChat\(chat\)\) continue;/);
  // Broadcast callers all go through connectedGroups.
  assert.match(source, /async function sendMorningGreetings[\s\S]*?connectedGroups\(env\)/);
  assert.match(source, /async function sendWeeklyPopularAnnouncements[\s\S]*?connectedGroups\(env\)/);
});

test("migration relabels the stored Channel DM row, idempotent-shaped", () => {
  const sql = readFileSync(
    new URL("../migrations/0034_connected_chats_channel_dm.sql", import.meta.url), "utf8");
  assert.match(sql, /UPDATE connected_chats SET chat_type='channel_dm'/);
  assert.match(sql, /chat_id=-2072117460323/);
  assert.match(sql, /chat_type IN \('group','supergroup'\)/);
});
