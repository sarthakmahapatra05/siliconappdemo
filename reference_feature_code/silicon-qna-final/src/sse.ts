import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import { getSession } from "./auth.ts";
import { registerSSEClient, unregisterSSEClient } from "./valkey.ts";

const sse = new Hono();

// GET /api/sse
// Client connects once after login; server streams QNA_CHANNEL events.
sse.get("/", async (c) => {
  const token = getCookie(c, "sid");
  if (!token) return c.json({ error: "Unauthorized" }, 401);

  // FIX #10: getSession throws on Valkey outage — catch and return 503
  let user;
  try {
    user = await getSession(token);
  } catch (e) {
    console.error("[sse] session store unreachable:", (e as Error).message);
    return c.json({ error: "Service temporarily unavailable" }, 503);
  }
  if (!user) return c.json({ error: "Session expired" }, 401);

  // Hono streaming response
  return c.body(
    new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();

        // Send initial ping so the client knows the connection is alive
        controller.enqueue(encoder.encode(`: connected\n\n`));

        // Heartbeat every 25 s to prevent proxy timeouts
        const heartbeat = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(`: ping\n\n`));
          } catch {
            clearInterval(heartbeat);
          }
        }, 25_000);

        const writer = {
          write(data: string) {
            controller.enqueue(encoder.encode(data));
          },
          close() {
            clearInterval(heartbeat);
            try { controller.close(); } catch {}
            unregisterSSEClient(user.id, writer);
          },
        };

        registerSSEClient(user.id, writer);

        // Clean up when client disconnects
        c.req.raw.signal.addEventListener("abort", () => {
          writer.close();
        });
      },
    }),
    200,
    {
      "Content-Type":  "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection":    "keep-alive",
      "X-Accel-Buffering": "no", // Disable nginx buffering if behind proxy
    }
  );
});

export default sse;
