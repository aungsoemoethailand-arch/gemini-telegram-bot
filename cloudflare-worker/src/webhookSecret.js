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

// Whether an incoming Telegram update may be processed. When no secret is
// configured the guard is off (legacy behaviour); once configured, only an
// exact header match passes.
export function webhookUpdateAllowed({ expectedSecret, providedSecret } = {}) {
  if (!String(expectedSecret || "")) return true;
  return webhookSecretMatches(expectedSecret, providedSecret);
}
