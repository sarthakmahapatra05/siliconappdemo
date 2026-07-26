import { one } from "../db/index.ts";

// ── UUID v4 (crypto-based, no external dep) ───────────────────────────────────
export function uuid(): string {
  return crypto.randomUUID();
}

// ── 6-char alphanumeric session code ─────────────────────────────────────────
// Decision 4: app-side generated — intentional.
// PgBouncer transaction-mode compatible; no DB sequence needed.
// Collision retry loop: generateSessionCode() called up to 5 times in sessions.ts.
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous chars (0/O, 1/I removed)

export function generateSessionCode(): string {
  let code = "";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  for (const byte of bytes) {
    code += CODE_CHARS[byte % CODE_CHARS.length];
  }
  return code;
}

// ── Role helpers ──────────────────────────────────────────────────────────────
// M1 — production role values: admin | faculty | student.
// Demo previously used club_cell_incharge and teacher — both map to faculty.
// Semantic distinction (HOD, club incharge, etc.) lives in user_profiles.role_type
// in production — not used for access control.
export type Role = "admin" | "faculty" | "student";

// M1 — production host roles. Quiz permission check: role IN ('admin', 'faculty').
// No role_type check in access control anywhere.
export const HOST_ROLES: Role[] = ["admin", "faculty"];

export function isHost(role: Role): boolean {
  return HOST_ROLES.includes(role);
}

// ── Demo auth — in prod this would be JWT verification ────────────────────────
// For the demo we accept a userId in x-user-id header or ?userId= query param
// and look up the actual user row. No passwords, no tokens.

// M1 — role_type added to DemoUser to mirror production user_profiles.role_type.
export interface DemoUser {
  id: string;
  name: string;
  role: Role;
  role_type: string | null;  // semantic subtype: teacher, club_incharge, hod, etc.
}

export function getUser(userId: string | null): DemoUser | null {
  if (!userId) return null;
  return one<DemoUser>(
    "SELECT id, name, role, role_type FROM users WHERE id = ?",
    [userId]
  );
}

// ── Options normaliser (M2) ───────────────────────────────────────────────────
// Demo: SQLite stores options as TEXT (JSON string) → JSON.parse needed.
// Production: PostgreSQL JSONB → Drizzle returns a parsed JS object natively.
// parseOptions() handles both transparently — no call site needs to know which.
export function parseOptions(raw: string | Array<{ id: string; text: string }>): Array<{ id: string; text: string }> {
  if (typeof raw === "string") return JSON.parse(raw);
  return raw;
}

// ── Timestamp helpers ─────────────────────────────────────────────────────────
export function nowIso(): string {
  return new Date().toISOString();
}

// ── JSON response helpers ─────────────────────────────────────────────────────
export function ok<T>(data: T) {
  return Response.json({ ok: true, data });
}

export function err(message: string, status = 400) {
  return Response.json({ ok: false, error: message }, { status });
}
