import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { decideMemberTagAction, memberActivityTag, memberTagTransition } from "../src/memberTags.js";

test("tag thresholds unchanged", () => {
  assert.equal(memberActivityTag(0), "");
  assert.equal(memberActivityTag(9), "");
  assert.equal(memberActivityTag(10), "Regular Member");
  assert.equal(memberActivityTag(49), "Regular Member");
  assert.equal(memberActivityTag(50), "Active Member");
  assert.equal(memberActivityTag(200), "Silver Member");
  assert.equal(memberActivityTag(500), "Gold Member");
  assert.equal(memberActivityTag(1000), "Top Fan");
});

test("leave/ban/kick clears the applied-tag record", () => {
  assert.equal(memberTagTransition("member", "kicked"), "clear");
  assert.equal(memberTagTransition("member", "left"), "clear");
  assert.equal(memberTagTransition("restricted", "kicked"), "clear");
  assert.equal(memberTagTransition("administrator", "left"), "clear");
});

test("rejoin and unrestrict reapply silently; admins are skipped", () => {
  assert.equal(memberTagTransition("kicked", "member"), "reapply");
  assert.equal(memberTagTransition("left", "member"), "reapply");
  assert.equal(memberTagTransition("restricted", "member"), "reapply");
  assert.equal(memberTagTransition("administrator", "member"), "reapply"); // demotion
  assert.equal(memberTagTransition("left", "restricted", { isMember: true }), "reapply");
  assert.equal(memberTagTransition("left", "restricted", { isMember: false }), null);
  assert.equal(memberTagTransition("member", "administrator"), "skip-admin");
  assert.equal(memberTagTransition("member", "creator"), "skip-admin");
  assert.equal(memberTagTransition("member", "restricted"), null); // mute keeps tag
  assert.equal(memberTagTransition("member", "member"), null);
});

test("heal flag reapplies the earned tag silently, even when it matches current_tag", () => {
  // The reported bug: rejoined member, stored tag still "Active Member".
  const action = decideMemberTagAction({ count: 80, currentTag: "Active Member", needsReapply: true });
  assert.deepEqual(action, { earnedTag: "Active Member", shouldApply: true, congratulate: false });
  // Cleared-on-leave row healing on next message.
  const cleared = decideMemberTagAction({ count: 80, currentTag: "", needsReapply: true });
  assert.deepEqual(cleared, { earnedTag: "Active Member", shouldApply: true, congratulate: false });
});

test("genuine level-up applies and congratulates exactly once", () => {
  const up = decideMemberTagAction({ count: 50, currentTag: "Regular Member", needsReapply: false });
  assert.deepEqual(up, { earnedTag: "Active Member", shouldApply: true, congratulate: true });
  // After applying, current_tag is updated and the flag is clear: no repeat.
  const after = decideMemberTagAction({ count: 51, currentTag: "Active Member", needsReapply: false });
  assert.deepEqual(after, { earnedTag: "Active Member", shouldApply: false, congratulate: false });
  // First tag ever.
  const first = decideMemberTagAction({ count: 10, currentTag: "", needsReapply: false });
  assert.deepEqual(first, { earnedTag: "Regular Member", shouldApply: true, congratulate: true });
  // Below threshold: nothing.
  assert.equal(decideMemberTagAction({ count: 3, currentTag: "", needsReapply: true }).shouldApply, false);
});

test("migration 0026 flags existing tagged rows once and deletes nothing", () => {
  const sql = readFileSync(new URL("../migrations/0026_member_tag_reapply.sql", import.meta.url), "utf8");
  assert.match(sql, /ADD COLUMN tag_needs_reapply INTEGER NOT NULL DEFAULT 0/);
  assert.match(sql, /UPDATE group_member_activity SET tag_needs_reapply = 1 WHERE current_tag <> ''/);
  assert.doesNotMatch(sql, /DROP|DELETE FROM/i);
});
