import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { decideForeignScriptAction, foreignScriptMatch, FOREIGN_SCRIPT_WINDOW_SECONDS } from "../src/foreignScript.js";

test("match needs at least 6 chars of one script", () => {
  assert.equal(foreignScriptMatch("မင်္ဂလာပါ hello"), null);
  assert.equal(foreignScriptMatch("你好世界朋"), null); // 5 chars
  assert.equal(foreignScriptMatch("你好世界朋友")?.name, "တရုတ်"); // 6
  assert.equal(foreignScriptMatch("привет мир")?.name, "ရုရှား");
  assert.equal(foreignScriptMatch("مرحبا بالعالم")?.name, "အာရဗီ");
  assert.equal(foreignScriptMatch(""), null);
  assert.equal(foreignScriptMatch(null), null);
});

test("first offense warns, second within 7 days bans", () => {
  const now = 1_700_000_000;
  assert.deepEqual(decideForeignScriptAction(null, now, 10), { action: "warn", count: 1, firstViolation: now });
  const existing = { count: 1, first_violation: now - 3600, last_message_id: "10" };
  assert.equal(decideForeignScriptAction(existing, now, 11).action, "ban");
});

test("offense after 7 days resets to warning", () => {
  const now = 1_700_000_000;
  const existing = { count: 1, first_violation: now - FOREIGN_SCRIPT_WINDOW_SECONDS - 1, last_message_id: "10" };
  const d = decideForeignScriptAction(existing, now, 11);
  assert.equal(d.action, "warn");
  assert.equal(d.count, 1);
  assert.equal(d.firstViolation, now);
});

test("same message edited repeatedly counts once", () => {
  const now = 1_700_000_000;
  const existing = { count: 1, first_violation: now - 60, last_message_id: "42" };
  assert.equal(decideForeignScriptAction(existing, now, 42).action, "duplicate");
  assert.equal(decideForeignScriptAction(existing, now, 43).action, "ban");
});

test("migration 0027 applies and is idempotent-safe on fresh schema", () => {
  const migration = readFileSync(new URL("../migrations/0027_foreign_script_and_search_index.sql", import.meta.url), "utf8");
  const schema = `CREATE TABLE books (id INTEGER PRIMARY KEY, chat_id TEXT, message_id INTEGER, record_no INTEGER, author TEXT, title TEXT, category TEXT, link TEXT, raw_text TEXT, created_at TEXT);
INSERT INTO books VALUES (1,'-100',1,0,'စာရေးသူ','စာအုပ်','','https://t.me/x/1','raw','2026-01-01');`;
  const out = execFileSync("sqlite3", [":memory:"], {
    input: `${schema}\n${migration}\nUPDATE books SET normalized_title='t',normalized_author='a',is_review=0 WHERE id=1;\nSELECT normalized_title||'/'||normalized_author||'/'||is_review FROM books;\nSELECT count(*) FROM foreign_script_violations;`,
    encoding: "utf8",
  });
  assert.match(out, /t\/a\/0/);
  assert.match(out, /\n0/);
});
