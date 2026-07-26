import type { Context, Next } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { store, sessionKey } from "./valkey.ts";  // FIX #13: use namespaced sessionKey
import db from "./db.ts";

export const SESSION_TTL = 60 * 60 * 24; // 24 hours

export type SessionUser = {
  id:   string;
  name: string;
  role: "student" | "teacher" | "club" | "admin";
};

// ── Session store via Valkey ──────────────────────────────────────────────────
export async function createSession(user: SessionUser): Promise<string> {
  const token = crypto.randomUUID();
  await store.set(sessionKey(token), JSON.stringify(user), "EX", SESSION_TTL);
  return token;
}

// FIX #10: getSession now throws a typed error on Valkey outage so callers can
// distinguish "session not found" (null) from "store unreachable" (throw).
export async function getSession(token: string): Promise<SessionUser | null> {
  const raw = await store.get(sessionKey(token));  // FIX #13: namespaced key
  return raw ? (JSON.parse(raw) as SessionUser) : null;
}

export async function destroySession(token: string): Promise<void> {
  await store.del(sessionKey(token));  // FIX #13: namespaced key
}

// ── Auth middleware ───────────────────────────────────────────────────────────
export async function requireAuth(c: Context, next: Next) {
  const token = getCookie(c, "sid");
  if (!token) return c.json({ error: "Unauthorized" }, 401);

  // FIX #10: Valkey outage throws — catch it and return 503 instead of 500.
  // 503 tells the client "service temporarily unavailable, try again soon",
  // which is accurate and actionable. 500 implies a bug.
  let user: SessionUser | null;
  try {
    user = await getSession(token);
  } catch (e) {
    console.error("[auth] requireAuth: session store unreachable:", (e as Error).message);
    return c.json({ error: "Service temporarily unavailable" }, 503);
  }

  if (!user) return c.json({ error: "Session expired" }, 401);

  c.set("user", user);
  await next();
}

export async function requireAdmin(c: Context, next: Next) {
  const token = getCookie(c, "sid");
  if (!token) return c.json({ error: "Unauthorized" }, 401);

  let user: SessionUser | null;
  try {
    user = await getSession(token);
  } catch (e) {
    console.error("[auth] requireAdmin: session store unreachable:", (e as Error).message);
    return c.json({ error: "Service temporarily unavailable" }, 503);
  }

  if (!user) return c.json({ error: "Session expired" }, 401);
  if (user.role !== "admin") return c.json({ error: "Forbidden" }, 403);

  c.set("user", user);
  await next();
}

// ── Login handler (demo: plain password match — use bcrypt in prod) ───────────
export async function handleLogin(c: Context) {
  let id: string, password: string;
  try {
    ({ id, password } = await c.req.json());
  } catch {
    return c.json({ error: "Invalid request body" }, 400);
  }
  if (!id || !password) return c.json({ error: "Missing credentials" }, 400);

  const user = db.query(
    "SELECT id, name, role, password FROM users WHERE id = ?"
  ).get(id) as { id: string; name: string; role: string; password: string } | null;

  if (!user || user.password !== password)
    return c.json({ error: "Invalid credentials" }, 401);

  let token: string;
  try {
    token = await createSession({ id: user.id, name: user.name, role: user.role as SessionUser["role"] });
  } catch (e) {
    console.error("[auth] createSession failed:", (e as Error).message);
    return c.json({ error: "Service temporarily unavailable" }, 503);
  }

  setCookie(c, "sid", token, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_TTL,
    // secure: false for localhost
  });

  return c.json({ id: user.id, name: user.name, role: user.role });
}

export async function handleLogout(c: Context) {
  const token = getCookie(c, "sid");
  if (token) {
    try { await destroySession(token); }
    catch (e) { console.error("[auth] destroySession failed:", (e as Error).message); }
  }
  deleteCookie(c, "sid");
  return c.json({ ok: true });
}

export async function handleMe(c: Context) {
  const token = getCookie(c, "sid");
  if (!token) return c.json(null);
  // FIX #10: Valkey outage → return null (treat as unauthenticated) rather than 500.
  // The client will see a logged-out state and redirect to login, which is safe.
  try {
    const user = await getSession(token);
    return c.json(user);
  } catch (e) {
    console.error("[auth] handleMe: session store unreachable:", (e as Error).message);
    return c.json(null);
  }
}
