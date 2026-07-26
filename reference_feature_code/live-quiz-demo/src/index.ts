import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { serveStatic } from "hono/bun";
import { migrate, many } from "./db/index.ts";
import { getValkey } from "./lib/valkey.ts";
import { realtimeHandler } from "./realtime/index.ts";
import { type SocketData } from "./realtime/quiz/room.ts";
import sessions from "./routes/sessions.ts";
import library from "./routes/library.ts";
import students from "./routes/students.ts";

// ── Run DB migration on startup ───────────────────────────────────────────────
migrate();

// ── Connect Valkey ────────────────────────────────────────────────────────────
await getValkey().connect();

// ── Hono app ──────────────────────────────────────────────────────────────────
const app = new Hono();

app.use("*", cors({ origin: "*" }));
app.use("*", logger());

// REST routes
app.route("/api/sessions", sessions);
app.route("/api/library",  library);
app.route("/api/students", students);

// Health check
app.get("/api/health", (c) =>
  c.json({ ok: true, ts: new Date().toISOString() })
);

// Users list (demo convenience — no auth in prod)
// M1: returns role_type so host dropdown can show semantic subtype labels
app.get("/api/users", (c) => {
  return c.json({ ok: true, data: many("SELECT id, name, role, role_type FROM users") });
});

// Serve static files (browser client)
app.use("/*", serveStatic({ root: "./public" }));

// ── Bun HTTP + WebSocket server ───────────────────────────────────────────────
const PORT = Number(process.env.PORT ?? 3000);

const server = Bun.serve<SocketData>({
  port: PORT,
  fetch(req, server) {
    // Single /ws endpoint — Decision 2 (Option A).
    // Feature bound at JOIN — Decision 2 (Sub-option ii).
    if (req.url.includes("/ws")) {
      const upgraded = server.upgrade(req, {
        data: {
          socketId:    "",
          feature:     null,
          userId:      null,
          role:        null,
          sessionCode: null,
          sessionId:   null,
          pingCount:   0,
        } satisfies SocketData,
      });
      if (upgraded) return undefined;
      return new Response("WebSocket upgrade failed", { status: 400 });
    }
    return app.fetch(req);
  },
  websocket: realtimeHandler,
});

console.log(`
╔══════════════════════════════════════════════════════╗
║   🎯  Live Quiz Demo — SiliconInduction              ║
║   HTTP   →  http://localhost:${PORT}                   ║
║   WS     →  ws://localhost:${PORT}/ws  (feature:quiz)  ║
║   Host   →  http://localhost:${PORT}/host.html         ║
║   Student →  http://localhost:${PORT}/                  ║
╚══════════════════════════════════════════════════════╝
`);
