# WOW Gemini Telegram Bot — လုပ်ဆောင်ချက်နှင့် စီမံထိန်းသိမ်းမှုမှတ်တမ်း

> နောက်ဆုံးပြင်ဆင်ထားသည့်အချိန် — 2026-12-01
>
> ဤဖိုင်တွင် Bot ၏ လက်ရှိလုပ်ဆောင်ပုံ၊ အသုံးပြုနိုင်သော command များ၊ Group/DM/Channel Direct Message စည်းမျဉ်းများ၊ quota/premium စနစ်နှင့် လုံခြုံရေးစည်းမျဉ်းများကို စုစည်းထားသည်။

## 1. အဓိကရည်ရွယ်ချက်

ဤ Bot သည် Myanmar စာအုပ် catalog ကို Telegram မှာ ရှာဖွေရန်၊ Channel မှ စာအုပ်အသစ်များကို catalog ထဲ အလိုအလျောက်သိမ်းရန်၊ Group moderation လုပ်ရန်၊ FAQ အဖြေများပြန်ရန်၊ AI စာသားအမေးအဖြေပြန်ရန်နှင့် Channel Direct Message ရှာဖွေမှုစာရင်းအင်းများကို စောင့်ကြည့်ရန် အသုံးပြုသည်။


## 2. Telegram နေရာအလိုက် လုပ်ဆောင်ပုံ

### 3.1 Bot DM — ပုံမှန် Private Chat

- စာရေးသူ၊ စာအုပ်နာမည်၊ category ဖြင့် catalog ရှာနိုင်သည်။
- `/search` နှင့် `/find` သုံးနိုင်သည်။
- Bot DM search သည် quota စနစ်ဖွင့်ထားလျှင် တစ် user လျှင် တစ်နေ့ ၁၀ ကြိမ် ဖြစ်သည်။
- Bot DM search quota ကို `/searchquota off` ဖြင့် ပိတ်ထားလျှင် unlimited ဖြစ်သည်။
- Bot DM catalog search ကို Settings ထဲရှိ `Bot DM Catalog Search` button ဖြင့် on/off လုပ်နိုင်သည်။ ပိတ်ထားလျှင် Bot DM တွင် ရှာဖွေမှုအစား Channel Direct Message သို့ လမ်းညွှန်သည်။
- General text question များကို AI ဖြေနိုင်သည်။
- AI quota သည် ပုံမှန် user တစ်ယောက်လျှင် တစ်နေ့ ၁၅ messages ဖြစ်သည်။
- Bot owner နှင့် AI unlimited စာရင်းဝင် user များသည် AI အကန့်အသတ်မရှိ သုံးနိုင်သည်။
- FAQ၊ `/faqlist`၊ settings နှင့် owner/admin command များကို private Bot DM မှာ စီမံနိုင်သည်။

### 3.2 Channel Direct Message

- Channel Direct Message တွင် catalog search ပုံမှန်အတိုင်း အလုပ်လုပ်သည်။
- `/search`၊ `/find`၊ စာရေးသူ/စာအုပ်နာမည်/category ကို သဘာဝစာသားဖြင့် ရှာနိုင်သည်။
- Search quota စနစ်ဖွင့်ထားလျှင် user တစ်ယောက်လျှင် တစ်နေ့ ၁၀ ကြိမ် ဖြစ်သည်။
- Channel DM ရှာဖွေမှုများကိုသာ Popular Search statistics ထဲ မှတ်တမ်းတင်သည်။
- Catalog ထဲ မရှိသော author/title ကို မဆိုင်သော fuzzy suggestion မပြဘဲ catalog ထဲ မရှိကြောင်း ရှင်းပြသည်။
- Channel DM သို့ forward/spam message သို့မဟုတ် ခွင့်မပြုထားသော link ဝင်လာလျှင် ကာကွယ်ရေးစည်းမျဉ်းအတိုင်း ဖျက်နိုင်သည်။
- Channel Direct Message မှာ media ဖြင့် စာအုပ်ရှာခိုင်းလျှင် စာရေးသူ သို့မဟုတ် စာအုပ်နာမည်ကို မြန်မာလို စာသားဖြင့် ရေးရှာရန် ပြန်ညွှန်သည်။
- Channel DM users များအတွက် Morning Greeting မပို့ပါ။

### 3.3 Group / Supergroup

- Member တစ်ယောက်နှင့်တစ်ယောက် ပုံမှန်စကားပြောခြင်း၊ reply conversation များကို Bot မဝင်ဖြေပါ။
- Bot ကို explicit mention လုပ်မှ Group AI/FAQ အဖြေပြန်သည်။ ဥပမာ — `@wowgeminiai_bot ebook အကြောင်း`
- Message အစတွင် `/` ခံပြီး မေးလျှင် slash AI query အဖြစ် ဖြေနိုင်သည်။ ဥပမာ — `/မြသန်းတင့်အကြောင်း`
- Group ထဲ `/search` နှင့် `/find` သည် catalog search မလုပ်ပါ။ အောက်ပါလမ်းညွှန်စာကိုသာ ပြန်ပေးသည်။

```text
စာအုပ် ရှာဖွေမှုများကို Channel Direct Message - http://t.me/TheBookR?direct နှင့် Bot DM - @wowgeminiai_bot မှာ တိုက်ရိုက် ရှာသုံးနိုင်ပါတယ်။
```

- Group search redirect message များသည် search quota နှင့် Popular Search statistics ထဲ မပါပါ။
- Group AI သည် text-only ဖြစ်သည်။ ပုံ၊ video၊ file၊ voice၊ sticker များကို AI ဆီ မပို့ပါ။
- Group AI quota သည် user တစ်ယောက်လျှင် တစ်နေ့ ၁၅ messages ဖြစ်သည်။
- AI reply များတွင် မေးသူကို mention ပြန်လုပ်နိုင်သည်။
- Group AI reply များကို queue ဖြင့် စီပြီး message များကို တစ်ပြိုင်နက် nonstop မဖြေစေရန် အနားယူချိန်ထားသည်။
- Group Morning Greeting သည် Myanmar အချိန် မနက် ၇:၀၀ တွင် Group သို့သာ ပို့နိုင်သည်။
- Group command/result auto-delete settings သည် configuration အတိုင်း လုပ်ဆောင်သည်။

## 3. Search စနစ်

### 4.1 Search အမျိုးအစားများ

Catalog search သည် အောက်ပါ metadata များကို အသုံးပြုသည်။

- Author
- Title
- Category
- Author aliases
- Multi-part query
- မြန်မာ Unicode/Zawgyi ပုံစံများ
- Keyboard ordering မတူသော သဝေထိုး/combining mark ပုံစံများ
- Space၊ punctuation နှင့် အနီးစပ်ဆုံး spelling variation များ

ဥပမာ — `ခက်ဇော်` ကို Android/iOS keyboard ပုံစံမတူဘဲ ရေးသော်လည်း normalization ကြောင့် အဓိပ္ပါယ်တူလျှင် ရှာနိုင်ရန် ပြင်ထားသည်။

### 4.2 Search အသုံးပြုနည်း

```text
/search မြသန်းတင့်
/find ဆူဆိုက်ဒိုင်ယာရီ
/search ရသ
/search ဘာသာပြန်
```

Bot DM နှင့် Channel DM တွင် စာအုပ်နာမည်ကို တိုက်ရိုက်ပို့ပြီးလည်း ရှာနိုင်သည်။

သဘာဝစာသားဖြင့်လည်း ရှာနိုင်သည်။

```text
ရသစာအုပ်တွေ ရှိလား
ဘာသာပြန်စာအုပ်တွေ ပေးပါ
Philosophy နဲ့ပတ်သက်တဲ့ စာအုပ်လေးတွေ
တိုးတက်ရေးစာအုပ် ရှိလား
```

### 4.3 Search result

- တစ်ကြိမ်ပြန်လျှင် စာအုပ် ၅ အုပ်အထိသာ ပြသည်။
- Result များလျှင် pagination button အသုံးပြုနိုင်သည်။
- Result တွင် စာအုပ်နာမည်၊ စာရေးသူ၊ category နှင့် ဖတ်ရန် link button ပါနိုင်သည်။
- အနီးစပ်ဆုံးစာလုံးပေါင်း result ဖြစ်လျှင် ရွေးချယ်အတည်ပြုနိုင်သော ပုံစံဖြင့် ပြသည်။
- Channel DM မှာ အတိအကျမရှိသော author/title ကို မသက်ဆိုင်သော nearest result များ မပြပါ။

## 4. Catalog data ထည့်သွင်းခြင်း

### 5.1 Channel မှ EPUB ဖိုင်တင်ခြင်း

EPUB file name သို့မဟုတ် caption မှ metadata ဖတ်သည်။ EPUB အတွက် format သည်—

```text
စာအုပ်နာမည် - စာရေးသူ - စာအုပ်အမျိုးအစား
```

သို့မဟုတ် label ပါသည့် format သုံးနိုင်သည်။

```text
စာအုပ်နာမည်: ဆူဆိုက်ဒိုင်ယာရီ
စာရေးသူ: သက်ပိုင်
စာအုပ်အမျိုးအစား: ဘာသာပြန်
```

`.kfx` ဖိုင်များကို မယူပါ။ EPUB file ကို GitHub သို့ မတင်ပါ။ Metadata နှင့် Telegram post link ကိုသာ D1/GitHub mirror ထဲ သိမ်းသည်။

### 5.2 `/add` command

Bot owner/admin က private Bot DM မှာ—

```text
/add စာရေးသူ - စာအုပ်နာမည် - စာအုပ်အမျိုးအစား - စာအုပ်လင့်
```

သုံးနိုင်သည်။ `/add` ဖြင့်ထည့်သည့် format သည် EPUB format နှင့် မတူဘဲ author ကို အရင်ရေးရသည်။

### 5.3 Channel text post

Channel မှ text အဖြစ်ထည့်လျှင်—

```text
စာရေးသူ - စာအုပ်နာမည် - စာအုပ်အမျိုးအစား - စာအုပ်လင့်
```

ဖြစ်ရသည်။

### 5.4 Catalog management commands

```text
/authors       စာရေးသူစာရင်း
/books         စာအုပ်စာရင်း
/category      category အလိုက် စာအုပ်အရေအတွက်
/categories    /category နှင့် အတူတူ
/stats         catalog အခြေအနေ
/merge A+B     ကလောင်အမည်များ ချိတ်ဆက်ရန်
/delete နာမည်  catalog စာအုပ်ဖျက်ရန်
```

`/delete`/`/del` ဖြင့်ဖျက်ခြင်းသည် catalog record ကိုသာ ဖျက်ပြီး Channel မူရင်း post ကို မဖျက်ပါ။

## 5. Search quota နှင့် Premium

### 6.1 ပုံမှန် quota

Search quota ကို ဖွင့်ထားလျှင် Bot DM နှင့် Channel Direct Message နှစ်ခုလုံးတွင်—

- User တစ်ယောက်လျှင် တစ်နေ့ ၁၀ ကြိမ်
- Myanmar Standard Time (UTC+06:30) ည ၁၂ နာရီတွင် reset
- ၁၀ ကြိမ်ကျော်လျှင် နောက်နေ့မှ ပြန်ရှာရန် message ပြန်ပေး

AI quota သည် သီးခြားဖြစ်ပြီး ပုံမှန် user တစ်ယောက်လျှင် တစ်နေ့ ၁၅ messages ဖြစ်သည်။ Search quota နှင့် AI quota မရောပါ။

### 6.2 Quota ဖွင့်/ပိတ်

Bot owner သို့မဟုတ် Bot admin က **Bot DM** မှာ သုံးရန်—

```text
/searchquota on
/searchquota off
```

Alias—

```text
/searchlimit on
/searchlimit off
```

- `on` — Bot DM နှင့် Channel DM search ကို တစ်နေ့ ၁၀ ကြိမ် ကန့်သတ်သည်။
- `off` — Bot DM နှင့် Channel DM search ကို unlimited ပြုလုပ်သည်။

### 6.3 Premium user

Premium user သည် quota ဖွင့်ထားသော်လည်း search unlimited ဖြစ်သည်။ Bot owner သို့မဟုတ် Bot admin က Bot DM မှာ—

```text
/premium @telegramusername
/premium 123456789
```

Premium ပြန်ဖြုတ်ရန်—

```text
/delpremium @telegramusername
/delpremium 123456789
```

`@username` ဖြင့်ရှာရန် user က Bot ကို အရင် message ပို့ဖူးရမည်။ မသိသေးလျှင် Telegram ID သုံးရန် သို့မဟုတ် အဲဒီ user message ကို reply လုပ်ပြီး command သုံးရန် လိုသည်။

## 6. Popular Search statistics

Popular Search သည် **Channel Direct Message search များကိုသာ** မှတ်တမ်းတင်သည်။ Bot DM နှင့် Group search များ မရောပါ။

```text
/popular
/popular week
/popular month
/popular all
```

- အနည်းဆုံး မတူညီသော user ၁၀ ယောက်က ရှာထားသော query များကိုသာ ပြသည်။
- Total၊ current week၊ current month အလိုက် စစ်နိုင်သည်။
- Weekly period သည် Myanmar time နှင့် Monday week start ကို သုံးသည်။
- Monthly period သည် Myanmar calendar month အလိုက် စုသည်။
- D1 migration `0017_popular_search_stats.sql` နှင့် `0018_popular_search_periods.sql` ကို အသုံးပြုသည်။

## 7. AI စနစ်

### 8.1 Group AI

- Bot mention သို့မဟုတ် slash query ဖြစ်မှ ဖြေသည်။
- Member-to-member conversation နှင့် anonymous admin conversation များကို မဝင်ဖြေပါ။
- Text-only mode ဖြစ်သည်။
- အဖြေကို မြန်မာလို၊ အတိုချုံးသော်လည်း မပြတ်တောက်ဘဲ ရှင်းပြရန် prompt ထည့်ထားသည်။
- Group AI quota — user တစ်ယောက်လျှင် တစ်နေ့ ၁၅ messages။

### 8.2 Bot DM / Channel DM AI

- Catalog search မဟုတ်သော general text question များကို AI ဖြေနိုင်သည်။
- ပုံ၊ video၊ file၊ voice၊ sticker များကို AI ဆီ မပို့ပါ။
- AI provider configuration သည် Cloudflare Worker secrets နှင့် environment variables ပေါ် မူတည်သည်။
- Gemini ကို အဓိက provider အဖြစ် အသုံးပြုထားပြီး fallback code တွင် Groq/Qwen နှင့် အခြား provider များ ပါဝင်နိုင်သည်။

### 8.3 AI unlimited

Bot owner သည် အမြဲ unlimited ဖြစ်သည်။ Owner က private Bot DM သို့မဟုတ် ခွင့်ပြုထားသော command flow မှာ—

```text
/unlimit @username
/unlimit Telegram_ID
/limit @username
/limit Telegram_ID
```

သုံးနိုင်သည်။ ဤ command သည် AI quota အတွက်ဖြစ်ပြီး search premium နှင့် မတူပါ။ Search unlimited အတွက် `/premium` ကို သုံးရသည်။

## 8. FAQ / Offline အမေးအဖြေ

FAQ သည် AI မခေါ်ဘဲ D1 ထဲက သတ်မှတ်ထားသောအဖြေကို ချက်ချင်းပြန်ပေးသည်။ Group၊ Bot DM နှင့် Channel DM အားလုံးမှာ FAQ match ဖြစ်လျှင် အလုပ်လုပ်သည်။

Owner/admin က private Bot DM မှာ—

```text
/faqadd မေးခွန်း | ပြန်ဖြေစေချင်တဲ့စာ
/faqlist
/faqdel ID
/faq မေးခွန်း
```

`/faqlist` သည် FAQ အများကြီးရှိလျှင် Telegram message limit မကျော်အောင် အပိုင်းခွဲပို့သည်။ FAQ answer ထဲ link ပါလျှင် HTML escaping နှင့် link/button ပြသမှုကို အသုံးပြုနိုင်သည်။

Owner သည် ကိုယ်တိုင်အတည်ပြုထားသော ကိုယ်ပိုင်အဖြေပုံစံများကို သီးခြား teaching Q&A အဖြစ် သိမ်းနိုင်သည်။

```text
/teach မေးခွန်း | သင်ပေးလိုသောအဖြေ
/teachlist
/teachdel ID
```

`/teach` ဖြင့်သိမ်းထားသောအဖြေကို Bot သည် အခြား user များ၏ အဓိပ္ပါယ်တူ၊ စာလုံးပေါင်း/ရေးသားပုံ အနည်းငယ်ကွဲသော မေးခွန်းများတွင် ပြန်အသုံးပြုနိုင်သည်။ ဆင်တူမှုမသေချာလျှင် မမှားစေရန် teaching answer ကို မခေါ်ဘဲ ပုံမှန် FAQ/catalog/AI flow ကို ဆက်လုပ်သည်။ Teaching command များသည် Bot owner/admin ၏ private Bot DM မှာသာ သုံးနိုင်သည်။ Private DM စကားဝိုင်းတစ်ခုလုံးကို အလိုအလျောက်မသင်ယူဘဲ owner က `/teach` ဖြင့် အတည်ပြုသင်ပေးထားသော မေးခွန်း–အဖြေများကိုသာ ပြန်သုံးသည်။

## 9. Owner/Admin commands

### Bot identity နှင့် စာရင်း

```text
/start
/help
/myid
/gpid
/id
/admins
/users
/usercount
/connects
```

- `/myid` — ကိုယ့် Telegram ID
- `/gpid` — Group ID
- `/id` — Member message ကို reply လုပ်ပြီး member ID ကြည့်ရန်
- `/admins` — Bot admin list
- `/users` — Bot ကို message ပို့ဖူးသူ စာရင်းအကျဉ်း
- `/connects` — ချိတ်ထားသော group စာရင်း

### Bot access control

```text
/block Telegram_ID_or_@username
/unblock Telegram_ID_or_@username
/blocked
```

Bot DM နှင့် Channel DM တွင် user အသုံးပြုခွင့်ကို ပိတ်/ဖွင့်နိုင်သည်။

### Settings

```text
/settings
/on
/morningon
/morningoff
```

`/settings` သည် feature settings များကို button ဖြင့် ပြောင်းနိုင်သည်။ Morning Greeting၊ Group AI၊ DM AI၊ Channel AI၊ Rich Message၊ Secretary Mode နှင့် Auto Delete ကဲ့သို့ feature များ ပါဝင်နိုင်သည်။

### Worker monitoring

```text
/workerlimit
/workerusage
/aicheck
/refreshwebhook
```

- `/workerlimit`/`/workerusage` — Cloudflare Worker ယနေ့ requests၊ errors၊ subrequests နှင့် remaining limit
- `/aicheck` — AI provider status
- `/refreshwebhook` — Telegram webhook ပြန်တပ်ရန်

## 10. Group moderation

Bot ကို Group မှာ admin permission လုံလောက်စွာ ပေးထားရန် လိုသည်။

```text
/ban @username
/ban Telegram_ID
/kick @username
/mute @username 1h
/unmute @username
/unban @username
/warn
/unwarn
/report
/purge
/rules
/setrules စည်းကမ်းစာ
/clearrules
```

Target member message ကို reply လုပ်ပြီး command သုံးလျှင် ပိုတိကျသည်။

### Guardian / spam policy

- ရုရှား၊ တရုတ်၊ အာရဗီ စသည့် ခွင့်မပြုထားသော foreign-script/spam pattern များကို စစ်နိုင်သည်။
- Bot/Channel မှ forward လာသော spam သို့မဟုတ် မခွင့်ပြုထားသော link များကို ဖျက်နိုင်သည်။
- ချိုးဖောက်သူ၏ account၊ ID၊ username နှင့် စည်းကမ်းချိုးဖောက်ကြောင်း group ထဲ ပြသနိုင်သည်။
- Warning ၄ ကြိမ်ပြည့်လျှင် group မှ remove နှင့် ban ကို တွဲလုပ်နိုင်သည်။
- Group admin နှင့် authorized admin များကို auto-ban မလုပ်ရန် ကာကွယ်ထားသည်။

### Allowed link domains

Owner/admin က private Bot DM မှာ—

```text
/linkallow https://example.com
/linkallows
/linkdel https://example.com
```

သုံးနိုင်သည်။ Allow list ထဲရှိ domain/link များကို group/channel protection တွင် မဖျက်ရ။

## 11. Rich Messages နှင့် link buttons

Rich Message feature သည် settings နှင့် environment flag အပေါ် မူတည်သည်။ Search results၊ category၊ authors၊ books၊ stats၊ users၊ connects နှင့် FAQ answer များတွင် structured blocks၊ heading၊ paragraph၊ list နှင့် link buttons အသုံးပြုနိုင်သည်။

Search result link များကို button အဖြစ် ပြရန် ရည်ရွယ်ထားသည်။ Plain fallback mode လည်း ရှိသည်။ Streaming text/draft system ကို လက်ရှိ production behavior တွင် မူလအတိုင်း မမှီခိုဘဲ plain reply/fast response ကို ဦးစားပေးထားသည်။

## 12. Secretary Mode

Telegram Business connection ရှိလျှင် Secretary Mode သည် personal/business customer chat အတွက် draft reply ပြုလုပ်နိုင်သည်။

- Business connection နှင့် customer chat context ကို အသုံးပြုသည်။
- အဖြေကို owner က approve/send သို့မဟုတ် reject လုပ်နိုင်သော flow ရှိသည်။
- Rate limit နှင့် minimum reply interval ထည့်ထားသည်။
- Secretary Mode ဝင်လာသောစာတိုင်းကို AI က အရင်ဖတ်ရှု၊ ရည်ရွယ်ချက်နားလည်၊ ဆင်ခြင်ပြီး ပြန်ဖြေသည်။ ဤ mode တွင် catalog/book search မလုပ်ရ။
- Personal account security အတွက် Telegram Business API permission နှင့် token/connection ကို မျှဝေခြင်း မပြုရ။
- Personal DM သို့ customer စာလာပို့သည့် Secretary Mode အဖြေများသည် ယောက်ျားလေးစကားပြောဟန် (`ခင်ဗျာ`၊ `ပါဗျာ`) ကို အသုံးပြုရမည်။ မိန်းကလေးဟန် `ရှင်` ကို မသုံးရ။

## 13. Morning Greeting

- Group-only ဖြစ်သည်။
- Myanmar time မနက် ၇:၀၀ အတွက် cron schedule အသုံးပြုသည်။
- Greeting စာသားများကို မတူအောင် စာရင်းထဲမှ လှည့်သုံးသည်။
- Channel Direct Message user များသို့ Morning Greeting မပို့ပါ။
- Bot DM မှ `/morningon` နှင့် `/morningoff` အသုံးပြုနိုင်သည်။

## 14. Security စည်းမျဉ်း

Bot token၊ AI API key နှင့် အခြား login credential များကို chat၊ log၊ screenshot သို့မဟုတ် အများမြင်နိုင်သောနေရာတွင် မဖော်ပြရ။

Credential တစ်ခုခု ပေါက်ကြားလျှင် ချက်ချင်း revoke/rotate လုပ်ရသည်။ Bot token သို့မဟုတ် account access မပေါက်ကြားသရွေ့ Bot အသုံးပြုနိုင်သော feature များကြောင့် Channel ကို တိုက်ရိုက် hack မလုပ်နိုင်ပါ။

## 15. အရေးကြီးသော ခွဲခြားချက်များ

- **AI unlimited** — `/unlimit` ဖြင့် AI quota သီးသန့် unlimited
- **Search premium** — `/premium` ဖြင့် Bot DM/Channel DM catalog search သီးသန့် unlimited
- **Search quota toggle** — `/searchquota on/off` ဖြင့် ပုံမှန် search quota ကို စနစ်တစ်ခုလုံးအတွက် ဖွင့်/ပိတ်
- **Group `/search`/`/find`** — catalog search မလုပ်ဘဲ DM လမ်းညွှန်စာသာ ပြန်သည်
- **Popular Search** — Channel Direct Message searches သာ ပါဝင်သည်
- **Morning Greeting** — Group-only ဖြစ်ပြီး Channel DM သို့ မပို့ပါ
- **Security** — token၊ API key နှင့် login credential များကို မဖော်ပြရ

## 16. မပြောင်းလဲဘဲ ထိန်းသိမ်းရမည့် user requirements

1. Group member-to-member စကားဝိုင်းကို Bot မဝင်ဖြေပါ။
2. Group AI သည် explicit mention သို့မဟုတ် slash query မှသာ အလုပ်လုပ်ပါ။
3. Group `/search` နှင့် `/find` သည် DM/Channel DM သို့ လမ်းညွှန်ပေးရမည်။
4. Bot DM နှင့် Channel DM တွင် catalog search ပုံမှန်အလုပ်လုပ်ရမည်။
5. Channel DM unknown search သည် မရှိကြောင်းပြောပြီး မသက်ဆိုင်သော fuzzy suggestions မပြရ။
6. Popular statistics သည် Channel DM searches သာ ဖြစ်ရမည်။
7. Popular item သည် မတူညီသော user အနည်းဆုံး ၁၀ ယောက် ရှာထားမှသာ ပြရမည်။
8. FAQ list သည် Telegram message limit မကျော်ရ။
9. AI ပုံမှန် user quota သည် တစ်နေ့ ၁၅ messages ဖြစ်ရမည်။
10. Search quota ကို လက်ရှိ `/searchquota on/off` setting အတိုင်း Bot DM နှင့် Channel DM တွင် အသုံးပြုရမည်။
11. EPUB ဖိုင်များကို အများပြည်သူမြင်နိုင်သောနေရာသို့ မတင်ရ။
