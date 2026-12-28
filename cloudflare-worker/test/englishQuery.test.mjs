import test from "node:test";
import assert from "node:assert/strict";
import { ENGLISH_QUERY_GUIDANCE, isEnglishOnlySearchQuery } from "../src/englishQuery.js";

test("english-only searches get guidance", () => {
  for (const q of ["Harry Potter", "Juu", "Tekkatho Phone Naing", "the godfather book", "Aung San Suu Kyi biography", "book123"]) {
    assert.equal(isEnglishOnlySearchQuery(q), true, q);
  }
});

test("mixed Myanmar+English and Myanmar search normally", () => {
  for (const q of ["ဂျူး", "ဂျူး Harry", "Harry ဂျူး", "တက္ကသိုလ်ဘုန်းနိုင် epub"]) {
    assert.equal(isEnglishOnlySearchQuery(q), false, q);
  }
});

test("greetings, commands, links, numbers keep existing routes", () => {
  for (const q of ["hi", "Hello!", "hey", "menu", "start", "help", "thanks", "/start", "/search harry", "https://t.me/TheBookR", "12345", "!!!", ""]) {
    assert.equal(isEnglishOnlySearchQuery(q), false, q);
  }
});

test("general English questions keep AI route", () => {
  assert.equal(isEnglishOnlySearchQuery("What is Buddhism?"), false);
  assert.equal(isEnglishOnlySearchQuery("How do I read epub?"), false);
  // A title with a question mark is still a search attempt.
  assert.equal(isEnglishOnlySearchQuery("Who moved my cheese?"), false); // question-word start: AI, acceptable
  assert.equal(isEnglishOnlySearchQuery("Harry Potter and the Goblet of Fire?"), true);
});

test("guidance wording is the approved mockup", () => {
  assert.equal(ENGLISH_QUERY_GUIDANCE.heading, "🇲🇲 မြန်မာလို ရှာပေးပါရှင်");
  assert.match(ENGLISH_QUERY_GUIDANCE.body, /မြန်မာစာလုံးနဲ့ ရိုက်ရှာမှ တွေ့ပါမယ်ရှင်/);
  assert.equal(ENGLISH_QUERY_GUIDANCE.example, "ဥပမာ — ဂျူး၊ တက္ကသိုလ်ဘုန်းနိုင်");
  assert.equal(ENGLISH_QUERY_GUIDANCE.menuButton, "🏠 Menu ပြန်သွားမယ်");
  assert.doesNotMatch(JSON.stringify(ENGLISH_QUERY_GUIDANCE), /မရှိပါ|မတွေ့ပါ/);
});
