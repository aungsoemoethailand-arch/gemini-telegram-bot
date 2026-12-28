# Cloudflare Worker Telegram Bot — AI Agent Handoff

ဤဖိုင်သည် နောက်ထပ် AI agent တစ်ခုက လက်ရှိ Telegram book/catalog bot ကို နားလည်ပြီး Cloudflare Worker၊ D1 နှင့် Telegram Bot API ပေါ်တွင် ဆက်လက်ပြင်ဆင်နိုင်ရန် project handoff မှတ်တမ်းဖြစ်သည်။

## Project identity

- **Repository:** `aungsoemoethailand-arch/gemini-telegram-bot`
- **Branch:** `main`
- **Worker project directory:** `/home/ubuntu/gemini-telegram-bot/cloudflare-worker`
- **Main Worker source:** `cloudflare-worker/src/index.js`
- **Worker name:** `gemini-telegram-webhook`
- **Production URL:** `https://gemini-telegram-webhook.aungsoemoe-thailand.workers.dev`
- **Cloudflare D1 database:** `gemini-telegram-catalog`
- **D1 database ID:** `1a7d4522-0704-4d75-978f-6083be245458`
- **Wrangler config:** `cloudflare-worker/wrangler.toml`
- **Node runtime check:** `node --check cloudflare-worker/src/index.js`

The GitHub-connected worktree used for commits and pushes is:

```text
/home/ubuntu/gemini-telegram-bot/github-sync-worktree
```

The source worktree and the GitHub sync worktree must be kept synchronized before committing.

## Current production state

The latest known production changes are:

| Commit | Change |
|---|---|
| `9f70a27` | Popular search threshold lowered from 10 distinct users to 5 |
| `8e096a0` | Added `/top` as the primary popular-search command; `/popular` remains an alias |
| `9f730ca` | Personal Secretary hourly reply limit disabled when configured as `0` |
| `bfcbf80` | Personal Secretary conversation context added |
| `af33aa1` | Member tag level-up notification added |
| `2a930e9` | Group member activity writes batched |
| `0c6f8fd` | Member tags changed to plain text names |
| `98735b2` | Automatic group member activity tags added |

The latest deploy recorded before this handoff was Cloudflare Worker version:

```text
2b6d5373-1df4-4675-af6e-8f13650d1706
```

Do not assume that a source edit is live until `wrangler deploy` succeeds and returns a new version ID.

## How the Worker is configured

The main configuration is in `cloudflare-worker/wrangler.toml`.

Important bindings and variables:

| Name | Purpose | Current value/type |
|---|---|---|
| `DB` | Cloudflare D1 binding | `gemini-telegram-catalog` |
| `WORKER_URL` | Public Worker webhook URL | Production Worker URL |
| `ENABLE_WEBHOOK` | Enables webhook setup | `true` |
| `CF_ACCOUNT_ID` | Cloudflare account used by usage reporting | Configured in `wrangler.toml` |
| `AI_API_URL` | OpenAI-compatible Gemini endpoint | Google Gemini endpoint |
| `AI_MODEL` | Default Gemini model | `gemini-flash-lite-latest` |
| `GROQ_MODEL` | Groq fallback model | `qwen/qwen3.8-27b` |
| `GROUP_AI_ENABLED` | Group AI | `true` |
| `GROUP_AI_MENTION_ONLY` | Group AI replies require bot mention | `true` |
| `DM_AI_ENABLED` | Ordinary private Bot DM AI | `true` |
| `CHANNEL_DM_AI_ENABLED` | Channel Direct Message AI | `true` |
| `ENABLE_RICH_MESSAGES` | Native Rich Message search result | `true` |
| `RICH_MESSAGES_PRIVATE` | Rich results in private chats | `true` |
| `RICH_MESSAGES_GROUP` | Rich results in groups | `true` |
| `RICH_MESSAGES_CHANNEL_DM` | Rich results in Channel DM | `true` |
| `SECRETARY_MODE_ENABLED` | Telegram Business Secretary mode | `true` |
| `SECRETARY_MIN_REPLY_INTERVAL_SECONDS` | Minimum Secretary reply interval | `12` seconds |
| `SECRETARY_MAX_REPLIES_PER_HOUR` | Secretary hourly limit | `0`, meaning unlimited |
| `COMMAND_AUTO_DELETE_SECONDS` | Temporary command reply cleanup | `30` seconds |
| `AUTO_DELETE_MINUTES` | General cleanup duration | `3` minutes |
| `ENABLE_MORNING_GREETING` | Scheduled group greeting | `true` |
| `ENABLE_MEMBER_GREETING` | Join/leave greeting | `false` |

The following are secrets. Their values must never be written into this file, source code, Git history, chat messages, or logs:

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_SECRET_TOKEN` (optional webhook verification secret)
- `AI_API_KEY`
- `OPENAI_API_KEY` (optional fallback)
- `OPENAI_MODEL` (optional)
- `GROQ_API_KEY` and/or `GROQ_API_KEY_1` through `GROQ_API_KEY_10`
- `GROQ_API_KEYS` (optional JSON/list form)
- `CF_ANALYTICS_API_TOKEN` (used for Cloudflare GraphQL usage reporting)
- `GITHUB_SYNC_TOKEN`
- `CLOUDFLARE_API_TOKEN` — နောက် AI agent ၏ execution environment တွင် Cloudflare API access အတွက် အသုံးပြုရမည့် secret name

### Cloudflare API access for the next AI agent

နောက် AI agent သည် ဤ project နှင့်တူညီသော Manus execution environment ထဲတွင် အလုပ်လုပ်ပါက `CLOUDFLARE_API_TOKEN` secret ကို environment ကနေ အသုံးပြုရမည်။ Token တန်ဖိုးကို ဤ handoff ဖိုင်၊ source code၊ GitHub၊ command history သို့ မကူးပါနှင့်။ သီးခြား environment တစ်ခုတွင် အလုပ်လုပ်ပါက ထို environment ၏ secret store ထဲသို့ user က `CLOUDFLARE_API_TOKEN` အမည်ဖြင့် token ကို ကိုယ်တိုင်ထည့်ပေးရမည်။

Token ကို မဖော်ပြဘဲ access စစ်ရန်:

```bash
test -n "$CLOUDFLARE_API_TOKEN" && echo "Cloudflare API token is available" || echo "Cloudflare API token is missing"
npx wrangler whoami
```

Direct Cloudflare REST API လိုအပ်လျှင် `Authorization: Bearer $CLOUDFLARE_API_TOKEN` ကို အသုံးပြုပါ။ Token ကို `echo` မလုပ်ပါနှင့်။ လိုအပ်သော practical permissions များမှာ Worker deploy အတွက် **Account — Workers Scripts: Edit**၊ D1 migration/query အတွက် **Account — D1: Edit** ဖြစ်သည်။ Usage GraphQL စစ်ရန် `CF_ANALYTICS_API_TOKEN` သီးခြား secret တွင် **Account Analytics: Read** လိုအပ်နိုင်သည်။

```bash
curl -fsS "https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/workers/scripts/gemini-telegram-webhook/settings" \
  -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" \
  -H "Content-Type: application/json"
```

The Cloudflare account ID is `dada945cdd3d75b02ec5b1d09b7e0a9d`. Before any write operation, confirm that the token belongs to this account and that the requested change is authorized. Prefer Wrangler for normal deploys and D1 migrations because it uses the project configuration.

## Safe inspection and deployment commands

Run these commands from `/home/ubuntu/gemini-telegram-bot` unless another directory is shown.

```bash
# Inspect Cloudflare authentication without printing secrets
cd /home/ubuntu/gemini-telegram-bot/cloudflare-worker
npx wrangler whoami

# Validate JavaScript and whitespace before a commit
node --check src/index.js
git diff --check

# Inspect Worker and D1 configuration
cat wrangler.toml
npx wrangler deployments list
npx wrangler d1 info gemini-telegram-catalog
npx wrangler d1 migrations list gemini-telegram-catalog

# Deploy the Worker after source/config changes
npx wrangler deploy

# Tail production logs only when needed; stop after diagnosis
npx wrangler tail gemini-telegram-webhook
```

For D1 queries, use read-only SQL first:

```bash
npx wrangler d1 execute gemini-telegram-catalog --remote --command \
  "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
```

Never run destructive SQL, reset migrations, rotate tokens, change webhook ownership, or delete production data without explicit user approval.

## GitHub synchronization workflow

The repository uses a separate GitHub sync worktree. Do not commit only in the source directory and assume GitHub is updated.

```bash
MAIN=/home/ubuntu/gemini-telegram-bot
SYNC=/home/ubuntu/gemini-telegram-bot/github-sync-worktree

# Copy the changed source/config/migration files into the sync worktree
cp "$MAIN/cloudflare-worker/src/index.js" "$SYNC/cloudflare-worker/src/index.js"

# Validate the sync copy
node --check "$SYNC/cloudflare-worker/src/index.js"
git -C "$SYNC" diff --check

# Reconcile remote changes before pushing
git -C "$SYNC" fetch origin main
git -C "$SYNC" rebase origin/main

git -C "$SYNC" add cloudflare-worker/src/index.js cloudflare-worker/wrangler.toml cloudflare-worker/migrations
git -C "$SYNC" commit -m "Describe the change"
git -C "$SYNC" push origin main
```

If the rebase reports conflicts, stop and inspect the conflict. Do not force-push `main`.

## Request flow and source layout

The Worker entry point is the `fetch()` handler near the end of `src/index.js`.

The main execution order is:

1. Refresh runtime settings from D1.
2. Verify Telegram webhook secret when configured.
3. Handle Telegram update types such as messages, callbacks, business connections, and membership events.
4. Protect Channel Direct Messages from forwarded content and disallowed links.
5. Record group member activity without storing message content.
6. Route known slash commands.
7. Route catalog search, AI, Secretary, and moderation flows.
8. Run scheduled cleanup, greetings, and usage checks from the `scheduled()` handler.

Useful source regions:

| Region/function | Purpose |
|---|---|
| `recordPopularSearch` | Records Channel DM search counts |
| `popularSearchReport` | Builds `/top` and `/popular` report |
| `recordGroupMemberActivity` | Counts group messages and updates native tags |
| `secretaryDraft` | Drafts Telegram Business replies for owner approval |
| `allowSecretaryReply` | Enforces 12-second spacing and optional hourly limit |
| `sendBusinessMessage` | Sends through Telegram Business connection |
| `telegram` | Central Telegram Bot API wrapper |
| `protectChannelDirectMessage` | Removes forwarded/disallowed Channel DM content |
| `handleMessage` | Main message router |
| `KNOWN_BOT_COMMANDS` | Commands recognized by parser |
| `fetch` | HTTP and Telegram webhook entry point |

Avoid putting large new logic directly in `handleMessage`. Prefer a small helper function near the related feature and call it from the router.

## Channel DM popular search behavior

The primary command is `/top`. `/popular` remains a backward-compatible alias. Optional periods are `week`, `month`, and `all`.

Search counts are recorded only for Channel Direct Message catalog searches. The report uses distinct Telegram user IDs, not only total search count.

The current inclusion rule is:

```sql
HAVING COUNT(DISTINCT user_id) >= 5
```

This rule exists for both all-time and period reports. The report displays up to 10 results and sorts by total searches, distinct users, and latest search time. If changing the threshold, update both SQL queries and the Burmese no-results message in `popularSearchReport`.

The data is stored in:

- `popular_searches`
- `popular_search_users`
- `popular_search_periods`
- `popular_search_period_users`

## Group member native tags

The feature counts group messages without storing message content. It stores metadata and counters in `group_member_activity`.

Tag thresholds are:

| Message count | Plain-text tag |
|---:|---|
| 10 | `Regular Member` |
| 50 | `Active Member` |
| 200 | `Silver Member` |
| 500 | `Gold Member` |
| 1000 | `Top Fan` |

Important behavior:

- Messages from bots and sender chats are ignored.
- Slash commands are ignored.
- Text, captions, and supported media activity can count.
- Writes are buffered and flushed in batches of 5 or after about 30 seconds.
- A native Telegram member tag is set with `setChatMemberTag`.
- Level-up congratulations are sent and scheduled for deletion after 30 seconds.
- Message text is not inserted into the activity table.
- The runtime setting key is `member_tags`.

If native tags stop updating, inspect Telegram administrator permissions and the error log before changing the counter logic.

## Personal Telegram Business Secretary mode

Secretary mode is for the owner's Telegram Business account. It handles messages from the owner's contacts and replies on the owner's behalf. It is separate from ordinary Bot DM, Channel DM, and group AI behavior.

Conversation context is keyed by `business_connection_id + chat_id`. The context feature keeps recent conversation messages, approximately the last 12 messages or 6 turns, and expires after 24 hours. It is stored in `secretary_conversation_context`.

The Secretary path also uses `business_connections`, `secretary_drafts`, `secretary_rate_limits`, `secretary_faq`, and `owner_taught_answers`.

Current rate behavior:

- Minimum spacing is 12 seconds, with a hard code minimum of 5 seconds.
- `SECRETARY_MAX_REPLIES_PER_HOUR=0` means no hourly cap.
- Do not remove the 12-second spacing without a specific reason because it limits bursts and API usage.
- The AI system prompt uses natural male Burmese style and forbids inventing prices, availability, promises, or personal facts.

When modifying Secretary context, preserve the keying by both connection ID and customer chat ID. Do not combine all customers into one owner-wide conversation.

## AI provider behavior

The code primarily uses OpenAI-compatible chat completion requests. The configured Gemini endpoint is in `AI_API_URL` and uses `AI_API_KEY`. OpenAI and Groq are fallback paths in selected flows.

Important rules:

- Never log API keys or full authorization headers.
- Keep timeouts on external AI calls.
- Return a useful Burmese fallback when a provider fails.
- Do not send media to the text-only Gemini handler unless the code explicitly supports that media type.
- Preserve the separation between group AI, ordinary Bot DM AI, Channel DM AI, and Secretary mode.

## D1 migrations and data safety

Recent feature migrations:

| Migration | Main table/feature |
|---|---|
| `0020_owner_taught_answers.sql` | Owner-taught private answers |
| `0021_spam_word_moderation.sql` | Group spam violation counters |
| `0022_group_bot_guardian.sql` | Group bot tracking and bot-add violations |
| `0023_member_activity_tags.sql` | Group member message counters and native tags |
| `0024_secretary_conversation_context.sql` | Personal Secretary conversation context |

The current migration directory is `cloudflare-worker/migrations`. Apply new migrations with Wrangler's normal migration workflow. Do not edit an already-applied migration. Create the next numbered migration instead.

Use parameter binding for values and never interpolate Telegram user input into SQL. Keep private conversation data limited to what the feature requires. The group member tag system must not start storing message bodies.

## Telegram command and behavior notes

Known commands are listed in `KNOWN_BOT_COMMANDS`. When adding a command:

1. Add its routing branch.
2. Add it to `KNOWN_BOT_COMMANDS`.
3. Add or update help text.
4. Check whether it is allowed in groups, Bot DM, Channel DM, or admin-only contexts.
5. Check cleanup behavior if the response is temporary.
6. Run syntax and diff checks.

The group AI default is mention-only. The saved user preference is to respond in group chats only when configured trigger terms or a bot mention are present, while keeping normal behavior in direct messages.

## Production troubleshooting checklist

When a feature appears to stop responding:

1. Check `npx wrangler deployments list` and confirm the latest deploy.
2. Run `npx wrangler tail gemini-telegram-webhook` while reproducing one test message.
3. Check whether Telegram sent the update to the expected chat type.
4. Check D1 rows and runtime settings with read-only queries.
5. Check API key presence without printing its value.
6. Check Telegram permission errors, especially for native tags, deletion, Business replies, and Channel DM protection.
7. Check rate-limit rows before assuming the AI provider is broken.
8. After a fix, run `node --check`, `git diff --check`, commit, push, deploy, and record the new version ID.

Do not reset the webhook or delete D1 data as a first troubleshooting step.

## Required handoff discipline for future agents

Before editing, read the current source and configuration from disk. Do not rely only on this document because production code may have changed.

Before deploying, verify:

```bash
node --check /home/ubuntu/gemini-telegram-bot/cloudflare-worker/src/index.js
git -C /home/ubuntu/gemini-telegram-bot/github-sync-worktree diff --check
```

After deployment, record the Git commit hash, Cloudflare Worker version ID, any migration applied, and any changed environment variable or runtime setting.

Never include secret values in commit messages, documentation, screenshots, or AI responses.
