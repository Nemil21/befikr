// Optional family sign-in through Neon Auth (Managed Better Auth). With
// NEON_AUTH_BASE_URL set, the family logs in with email and password on /login
// and the dashboard, reports and settings need that session; without it, this
// is off and Befikr opens as before. Her screen never needs a login.
//
// The browser never talks to Neon directly: Befikr's server calls Neon Auth's
// email endpoints and keeps the session in its own first-party cookie, which
// it checks with Neon (get-session) and remembers for a minute.

const BASE = (process.env.NEON_AUTH_BASE_URL || "").replace(/\/+$/, "");
export const authEnabled = Boolean(BASE);
const NEON_COOKIE = "__Secure-neon-auth.session_token";
export const COOKIE = "befikr_session";
const checked = new Map(); // session token -> { user, until }

// Neon Auth only accepts requests from trusted origins; localhost is trusted
// by default, and a deployment's own origin is added with `neon neon-auth domain add`.
const origin = () => process.env.BEFIKR_PUBLIC_URL?.replace(/\/+$/, "") || `http://localhost:${process.env.PORT || 3000}`;

async function call(path, { body, token } = {}) {
  const headers = { origin: origin(), accept: "application/json" };
  if (body) headers["content-type"] = "application/json";
  if (token) headers.cookie = `${NEON_COOKIE}=${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => null);
  const set = res.headers.getSetCookie?.() || [];
  const session = set.map((c) => c.match(new RegExp(`^${NEON_COOKIE.replace(/[.$]/g, "\\$&")}=([^;]*)`))?.[1]).find(Boolean);
  return { ok: res.ok, status: res.status, data, session: session && decodeURIComponent(session) };
}

const clean = (u) => u && { id: u.id, name: u.name, email: u.email };

function failure(r, fallback) {
  const code = r.data?.code;
  if (code === "INVALID_EMAIL_OR_PASSWORD") return "That email and password don't match.";
  if (code === "USER_ALREADY_EXISTS" || code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") return "There's already an account with that email. Log in instead.";
  if (code === "PASSWORD_TOO_SHORT") return "Use a password of at least 8 characters.";
  if (code === "INVALID_EMAIL") return "That email doesn't look right.";
  return r.data?.message || fallback;
}

// -> { session, user } or { error, status }
export async function signIn({ email, password }) {
  const r = await call("/sign-in/email", { body: { email, password } });
  if (!r.ok || !r.session) return { error: failure(r, "Couldn't log in. Try again."), status: r.status >= 500 ? 502 : 401 };
  checked.set(r.session, { user: clean(r.data?.user), until: Date.now() + 60_000 });
  return { session: r.session, user: clean(r.data?.user) };
}

export async function signUp({ name, email, password }) {
  const r = await call("/sign-up/email", { body: { name: name || email.split("@")[0], email, password } });
  if (!r.ok || !r.session) return { error: failure(r, "Couldn't create the account. Try again."), status: r.status >= 500 ? 502 : 400 };
  checked.set(r.session, { user: clean(r.data?.user), until: Date.now() + 60_000 });
  return { session: r.session, user: clean(r.data?.user) };
}

export async function signOut(token) {
  checked.delete(token);
  if (token) await call("/sign-out", { body: {}, token }).catch(() => {});
}

// The signed-in family member for a session token, or null.
export async function userFor(token) {
  if (!token) return null;
  const hit = checked.get(token);
  if (hit && hit.until > Date.now()) return hit.user;
  const r = await call("/get-session", { token }).catch(() => null);
  const user = r?.ok ? clean(r.data?.user) : null;
  if (user) checked.set(token, { user, until: Date.now() + 60_000 });
  else checked.delete(token);
  return user;
}

export function tokenFrom(req) {
  for (const part of String(req.headers.cookie || "").split(/;\s*/)) {
    const i = part.indexOf("=");
    if (part.slice(0, i) === COOKIE) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}

// keep: a 7-day cookie ("Keep me logged in"); otherwise it ends with the browser.
export function cookieFor(token, { keep = true, secure = false } = {}) {
  const parts = [`${COOKIE}=${encodeURIComponent(token)}`, "Path=/", "HttpOnly", "SameSite=Lax"];
  if (keep) parts.push(`Max-Age=${7 * 86400}`);
  if (secure) parts.push("Secure");
  return parts.join("; ");
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
