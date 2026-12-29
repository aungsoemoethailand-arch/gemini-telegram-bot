// Connected-chat classification.
//
// A channel direct-messages chat arrives with chat.type "supergroup"
// plus is_direct_messages=true, so storing chat.type alone put the
// TheBookR Channel DM chat into connected_chats as a "supergroup" and
// broadcast lists (weekly popular, morning greeting, /connects) tried
// to post to it, failing with "channel direct messages topic must be
// specified". The is_direct_messages flag is the reliable signal;
// chat ids are not (no documented pattern distinguishes them).

export function isChannelDirectMessagesChat(chat) {
  return Boolean(chat?.is_direct_messages);
}

// Chat type to persist in connected_chats. Channel DM chats are stored
// as "channel_dm" so every WHERE chat_type IN ('group','supergroup')
// query excludes them; other chats keep their Telegram type.
export function storedChatType(chat) {
  if (isChannelDirectMessagesChat(chat)) return "channel_dm";
  return chat?.type || "";
}

// A chat a group broadcast may post to: a real group/supergroup, never
// a channel direct-messages chat (even if a stale DB row or the live
// getChat result still calls it a supergroup).
export function isBroadcastGroupChat(chat) {
  return !isChannelDirectMessagesChat(chat)
    && ["group", "supergroup"].includes(chat?.type);
}
