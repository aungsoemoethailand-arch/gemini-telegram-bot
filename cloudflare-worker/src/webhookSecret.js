// Pure helpers for the Telegram webhook secret guard.
// Kept dependency-free so they can be unit-tested with plain Node.

export const WEBHOOK_SECRET_HEADER = "X-Telegram-Bot-Api-Secret-Token";
export const WEBHOOK_SETUP_PATH = "/setup-webhook-secret";

// Constant-time-ish comparison: always scans the full expected secret so the
// response time does not reveal how many leading characters matched.
export function webhookSecretMatches(expected, provided) {
  const secret = String(expected || "");
  const candidate = String(provided || "");
  if (!secret) return false;
  let diff = secret.length ^ candidate.length;
  for (let index = 0; index < secret.length; index += 1) {
    diff |= secret.charCodeAt(index) ^ (candidate.charCodeAt(index) || 0);
  }
  return diff === 0;
}

// Decide what the setup route may do.
// Returns "allow" only for POST with the exact secret configured and
// presented; "reject" for any other attempt on the setup path (including
// when no secret is configured yet, so the route is inert); null when the
// request is not for the setup path at all.
export function webhookSetupDecision({ method, pathname, expectedSecret, providedSecret } = {}) {
  if (pathname !== WEBHOOK_SETUP_PATH) return null;
  if (String(method || "").toUpperCase() !== "POST") return "reject";
  return webhookSecretMatches(expectedSecret, providedSecret) ? "allow" : "reject";
}

// Whether an incoming Telegram update may be processed. FAIL CLOSED
// (2026-12-29): if the secret is missing/lost, updates are rejected rather
// than silently reopening spoofing; cron alerts the owner. Recovery: set
// the TELEGRAM_SECRET_TOKEN secret again, then POST /setup-webhook-secret
// with the secret in the X-Telegram-Bot-Api-Secret-Token header to
// re-register it with Telegram. /health stays public status-only.
export function webhookUpdateAllowed({ expectedSecret, providedSecret } = {}) {
  if (!String(expectedSecret || "")) return false;
  return webhookSecretMatches(expectedSecret, providedSecret);
}
