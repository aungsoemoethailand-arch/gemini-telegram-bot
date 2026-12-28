import assert from "node:assert/strict";
import test from "node:test";
import { appHelpContent, isAppHelpIntent, parseAppHelpCallback } from "../src/appHelp.js";

test("app-usage intent catches the phrasings users actually send", () => {
  const positives = [
    "app သုံးနည်း",
    "ဖတ်နည်း",
    "ဘယ်လိုသုံးရမလဲ",
    "WoW Reader",
    "WoW Reader App ဘယ်လိုသုံးရမလဲ",
    "WoW Reader App",
    "app ဘယ်လိုသုံးရမလဲ",
    "အသုံးပြုနည်း",
    "သုံးနည်း",
    "epub ဘယ်လိုဖွင့်ရမလဲ",
    "စာအုပ်ဘယ်လိုထည့်ရမလဲ",
    "အသံနားထောင်နည်း",
    "reader app download",
    "အက်ပ် ဘယ်လိုသုံးရမလဲ",
    "စာအုပ်ဖတ်နည်း",
    "how to use wow reader",
    "wowreader ဘယ်လိုဖတ်ရမလဲ",
    "app download ဘယ်လိုလုပ်ရမလဲ",
  ];
  for (const text of positives) {
    assert.equal(isAppHelpIntent(text), true, text);
  }
});

test("app-usage intent does not hijack book searches", () => {
  const negatives = [
    "ဖတ်ရန်",
    "မောင်းမတထောင်",
    "ဆန်းလွင်",
    "App ပါတဲ့စာအုပ်",
    "ချစ်ခြင်းမေတ္တာအကြောင်း",
    "ဒီစာအုပ်က ဖတ်လို့ကောင်းတယ်",
    "စာအုပ်ရှာချင်တယ်",
    "",
    "ဒါက အရမ်းရှည်တဲ့ စာအုပ်နာမည်တစ်ခုဖြစ်ပြီး app ဆိုတဲ့ စကားလုံးလည်း ပါဝင်နေတဲ့ ခေါင်းစဉ်အရှည်ကြီး တစ်ခုဖြစ်ပါတယ် ထပ်ဖြည့်ထားတဲ့ စာသားတွေလည်း အများကြီး ပါပါတယ်",
  ];
  for (const text of negatives) {
    assert.equal(isAppHelpIntent(text), false, text);
  }
});

test("app help callbacks parse and content keeps approved wording/buttons", () => {
  assert.deepEqual(parseAppHelpCallback("menu:apphelp"), { kind: "apphelp", view: "main" });
  assert.deepEqual(parseAppHelpCallback("apphelp:add"), { kind: "apphelp", view: "add" });
  assert.deepEqual(parseAppHelpCallback("apphelp:listen"), { kind: "apphelp", view: "listen" });
  assert.equal(parseAppHelpCallback("menu:home"), null);

  const main = appHelpContent("main", { channelDm: true });
  assert.equal(main.heading, "📱 WoW Reader အသုံးပြုနည်း");
  assert.equal(main.paragraphs.length, 4);
  assert.deepEqual(main.buttons.map((button) => button.text), [
    "📲 WoW Reader Download",
    "📚 စာအုပ်ထည့်နည်း အသေးစိတ်",
    "🎧 အသံနားထောင်နည်း",
    "🏠 Menu ပြန်သွားမယ်",
  ]);
  assert.match(main.buttons[0].url, /play\.google\.com.*com\.whisper\.wowreader/);

  const botDm = appHelpContent("main", { channelDm: false });
  assert.equal(botDm.buttons.some((button) => button.callback_data === "menu:home"), false);

  for (const view of ["add", "listen"]) {
    const detail = appHelpContent(view, { channelDm: true });
    assert.equal(detail.buttons.some((button) => button.callback_data === "apphelp:main"), true, view);
    assert.equal(detail.buttons.some((button) => /play\.google\.com/.test(button.url || "")), true, view);
  }
});
