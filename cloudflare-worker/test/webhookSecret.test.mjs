import assert from "node:assert/strict";
import test from "node:test";
import {
  WEBHOOK_SETUP_PATH,
  webhookSecretMatches,
  webhookSetupDecision,
  webhookUpdateAllowed,
} from "../src/webhookSecret.js";

const SECRET = "test-secret_value-123";

test("secret comparison requires an exact match", () => {
  assert.equal(webhookSecretMatches(SECRET, SECRET), true);
  assert.equal(webhookSecretMatches(SECRET, "wrong"), false);
  assert.equal(webhookSecretMatches(SECRET, `${SECRET}x`), false);
  assert.equal(webhookSecretMatches(SECRET, SECRET.slice(0, -1)), false);
  assert.equal(webhookSecretMatches(SECRET, ""), false);
  assert.equal(webhookSecretMatches(SECRET, null), false);
  assert.equal(webhookSecretMatches("", ""), false);
});

test("setup route is inert until a secret is configured", () => {
  assert.equal(
    webhookSetupDecision({ method: "POST", pathname: WEBHOOK_SETUP_PATH, expectedSecret: "", providedSecret: "" }),
    "reject",
  );
  assert.equal(
    webhookSetupDecision({ method: "POST", pathname: WEBHOOK_SETUP_PATH, expectedSecret: undefined, providedSecret: SECRET }),
    "reject",
  );
});

test("setup route rejects wrong secret and non-POST, allows exact secret", () => {
  assert.equal(
    webhookSetupDecision({ method: "POST", pathname: WEBHOOK_SETUP_PATH, expectedSecret: SECRET, providedSecret: "nope" }),
    "reject",
  );
  assert.equal(
    webhookSetupDecision({ method: "GET", pathname: WEBHOOK_SETUP_PATH, expectedSecret: SECRET, providedSecret: SECRET }),
    "reject",
  );
  assert.equal(
    webhookSetupDecision({ method: "POST", pathname: WEBHOOK_SETUP_PATH, expectedSecret: SECRET, providedSecret: SECRET }),
    "allow",
  );
  assert.equal(
    webhookSetupDecision({ method: "POST", pathname: "/", expectedSecret: SECRET, providedSecret: SECRET }),
    null,
  );
});

test("update guard: fail-closed while unconfigured, exact header afterwards", () => {
  assert.equal(webhookUpdateAllowed({ expectedSecret: "", providedSecret: "" }), false);
  assert.equal(webhookUpdateAllowed({ expectedSecret: undefined, providedSecret: SECRET }), false);
  assert.equal(webhookUpdateAllowed({ expectedSecret: SECRET, providedSecret: SECRET }), true);
  assert.equal(webhookUpdateAllowed({ expectedSecret: SECRET, providedSecret: "" }), false);
  assert.equal(webhookUpdateAllowed({ expectedSecret: SECRET, providedSecret: "spoofed" }), false);
});
