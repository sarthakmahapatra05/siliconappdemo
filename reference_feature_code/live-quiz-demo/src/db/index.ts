import { Database } from "bun:sqlite";
import { readFileSync } from "fs";
import { join } from "path";

// ── Singleton connection ──────────────────────────────────────────────────────
const DB_PATH = process.env.DB_PATH ?? "./quiz-demo.db";

let _db: Database | null = null;

export function getDb(): Database {
  if (!_db) {
    _db = new Database(DB_PATH, { create: true });
    _db.run("PRAGMA journal_mode = WAL");
    _db.run("PRAGMA foreign_keys = ON");
  }
  return _db;
}

// ── Migration runner ──────────────────────────────────────────────────────────

// Fix #7 / E2 — split SQL properly: ignore semicolons inside single-quoted strings,
// and strip inline -- comments (outside strings) before running each statement.
function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inString = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];

    if (ch === "'" && !inString) {
      inString = true;
      current += ch;
    } else if (ch === "'" && inString) {
      // Handle escaped single quote ('')
      if (sql[i + 1] === "'") {
        current += "''";
        i++;
      } else {
        inString = false;
        current += ch;
      }
    } else if (ch === "-" && sql[i + 1] === "-" && !inString) {
      // E2 — inline comment: skip everything until end of line
      while (i < sql.length && sql[i] !== "\n") i++;
    } else if (ch === ";" && !inString) {
      const trimmed = current.trim();
      if (trimmed.length > 0) statements.push(trimmed);
      current = "";
    } else {
      current += ch;
    }
  }

  // Catch any trailing statement without a final semicolon
  const trimmed = current.trim();
  if (trimmed.length > 0) statements.push(trimmed);

  return statements;
}

export function migrate() {
  const db = getDb();

  // Fix #19 — create a migrations tracking table so schema + seed SQL only
  // runs once per DB file, not on every server restart.
  db.run(`
    CREATE TABLE IF NOT EXISTS _migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  const schemaPath = join(import.meta.dir, "schema.sql");
  const migrationName = "schema_v2"; // v2: production role values, attendx_session_id, allowed_program_ids

  const already = db.prepare(
    "SELECT name FROM _migrations WHERE name = ?"
  ).get(migrationName) as { name: string } | undefined;

  if (already) {
    console.log("✅ DB already migrated — skipping");
    return;
  }

  const sql = readFileSync(schemaPath, "utf-8");
  const statements = splitStatements(sql);

  db.transaction(() => {
    for (const stmt of statements) {
      db.run(stmt);
    }
    db.run(
      "INSERT INTO _migrations (name) VALUES (?)",
      [migrationName]
    );
  })();

  console.log(`✅ DB migrated — ${statements.length} statements applied`);
}

// ── Typed query helpers ───────────────────────────────────────────────────────
export function one<T>(sql: string, params: unknown[] = []): T | null {
  const db = getDb();
  const stmt = db.prepare(sql);
  return (stmt.get(...(params as [])) as T) ?? null;
}

export function many<T>(sql: string, params: unknown[] = []): T[] {
  const db = getDb();
  const stmt = db.prepare(sql);
  return stmt.all(...(params as [])) as T[];
}

export function run(sql: string, params: unknown[] = []): void {
  const db = getDb();
  const stmt = db.prepare(sql);
  stmt.run(...(params as []));
}
