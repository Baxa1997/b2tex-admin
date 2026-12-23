/**
 * GET /api/health: whether this server got the settings it needs.
 * Made for the moment after a deployment, when sign-in answers "temporarily
 * unavailable" and the server's log is out of reach. It says which setting is
 * missing or too short and never shows a value. Anyone may open it.
 */
import { mailReady, portalUrl } from "@/server/mail";
import { allow, clientIp, json } from "@/server/http";
import { decodeSession, encodeSession } from "@/server/session";
import { getProject, ucodeConfigured } from "@/server/ucode";

const NEEDED = 32;

/** The state of a secret, by its length only. */
const secretState = (value: string | undefined) => {
  const length = (value ?? "").length;
  if (length === 0) return "missing";
  // A value this short was typed by hand (a placeholder), so its length gives nothing away.
  return length < NEEDED ? `too short: ${length} characters, ${NEEDED} needed` : "ok";
};

/** Signs a session and reads it back, exactly as sign-in does. */
async function sessionState() {
  try {
    const token = await encodeSession({ uid: "health", role: "admin", org: null });
    return (await decodeSession(token))?.uid === "health" ? "ok" : "failed: a signed session could not be read back";
  } catch (e) {
    // The message names the setting and never holds its value.
    return `failed: ${e instanceof Error ? e.message : "unknown error"}`;
  }
}

async function ucodeState() {
  if (!ucodeConfigured()) return "missing: UCODE_API_URL, UCODE_AUTH_URL or UCODE_API_KEY";
  try {
    await getProject();
    return "ok";
  } catch {
    return "failed: ucode did not accept the API key or did not answer";
  }
}

function portalUrlState(req: Request) {
  const url = portalUrl();
  if (!url) return "missing (only needed for links in letters)";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(url).host === host ? "ok" : "differs from the address this page was opened at";
  } catch {
    return "not an address";
  }
}

export async function GET(req: Request) {
  if (!allow(`health:${clientIp(req)}`, 30, 60_000)) return json({ ok: false, error: "rate_limited" }, 429);

  const checks = {
    ucode: await ucodeState(),
    session_secret: secretState(process.env.SESSION_SECRET),
    files_secret: secretState(process.env.FILES_SECRET),
    session_signing: await sessionState(),
  };
  const notes = {
    portal_url: portalUrlState(req),
    mail: mailReady() ? "on" : "off (links are copied and passed on by hand)",
    // Sign-in limits count per visitor address. Without it every visitor shares one counter.
    visitor_address: req.headers.get("x-forwarded-for") ? "passed on by the hosting" : "not passed on by the hosting",
  };
  const ok = Object.values(checks).every((state) => state === "ok");
  return json({ ok, checks, notes }, ok ? 200 : 503);
}
