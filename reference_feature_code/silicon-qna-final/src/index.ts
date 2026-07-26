import { Hono } from "hono";
import { serveStatic } from "hono/bun";
import { cors } from "hono/cors";
import { logger } from "hono/logger";

import { handleLogin, handleLogout, handleMe } from "./auth.ts";
import questions from "./questions.ts";
import answers   from "./answers.ts";
import sseRoute  from "./sse.ts";
import { closeAllClients } from "./valkey.ts"; // FIX #6: hoisted — import mid-file is non-standard ESM

const app = new Hono();

// ── Middleware ────────────────────────────────────────────────────────────────
app.use("*", logger());
app.use("/api/*", cors({
  origin: "http://localhost:3000",
  credentials: true,
}));

// FIX #8: Enforce body size limit on all mutating API routes.
// Without this, any user can POST a multi-MB payload to /api/questions or
// /api/answers, exhausting memory and stalling the event loop.
// 8 KB is generous for a question or answer body; auth login is tiny.
// The SSE route is GET-only and excluded automatically.
const BODY_LIMIT = 8 * 1024; // 8 KB

app.use("/api/questions/*", async (c, next) => {
  if (c.req.method === "POST" || c.req.method === "PATCH") {
    const contentLength = Number(c.req.header("content-length") ?? 0);
    if (contentLength > BODY_LIMIT) {
      return c.json({ error: `Request body too large (max ${BODY_LIMIT} bytes)` }, 413);
    }
  }
  await next();
});

app.use("/api/answers/*", async (c, next) => {
  if (c.req.method === "POST" || c.req.method === "PATCH") {
    const contentLength = Number(c.req.header("content-length") ?? 0);
    if (contentLength > BODY_LIMIT) {
      return c.json({ error: `Request body too large (max ${BODY_LIMIT} bytes)` }, 413);
    }
  }
  await next();
});

// ── Auth routes ───────────────────────────────────────────────────────────────
app.post("/api/auth/login",  handleLogin);
app.post("/api/auth/logout", handleLogout);
app.get( "/api/auth/me",     handleMe);

// ── Feature routes ────────────────────────────────────────────────────────────
app.route("/api/questions", questions);
app.route("/api/answers",   answers);
app.route("/api/sse",       sseRoute);

// ── Static frontend (public/) ─────────────────────────────────────────────────
app.use("/*", serveStatic({ root: "./public" }));

// ── Start ─────────────────────────────────────────────────────────────────────
const PORT = Number(process.env.PORT || 3000);
export default { port: PORT, fetch: app.fetch };
console.log(`\n🚀  Silicon QnA running → http://localhost:${PORT}`);
console.log(`   Demo users (id / password):`);
console.log(`     u_student / password  (Student)`);
console.log(`     u_teacher / password  (Faculty)`);
console.log(`     u_club    / password  (Club Incharge)`);
console.log(`     u_admin   / password  (Admin — sees identities)\n`);

// FIX #9: on clean shutdown, close all open SSE streams before the process exits.
// Without this, client browsers hang with an open connection that the server
// has already stopped writing to — they retry forever on the dead socket.
function shutdown() {
  console.log("\n[server] shutting down…");
  closeAllClients();
  process.exit(0);
}
process.on("SIGINT",  shutdown);
process.on("SIGTERM", shutdown);
