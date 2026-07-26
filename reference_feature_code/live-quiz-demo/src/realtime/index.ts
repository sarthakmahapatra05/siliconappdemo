import type { ServerWebSocket } from "bun";
import { type SocketData, quizDispatch, quizLifecycle } from "./quiz/room.ts";

// ── Feature registry ──────────────────────────────────────────────────────────
// Decision 1 (Option C): shared real-time module. Each feature registers its
// dispatch function here. Adding Attendance or Q&A = one new import + one
// new entry in FEATURE_DISPATCHERS.
//
// Decision 2 (Option A): single /ws endpoint. All features share one connection.
// Decision 2 / Sub-option ii: feature is bound to socket.data at JOIN time.
// Subsequent messages dispatch by ws.data.feature — no per-message feature
// field read needed after JOIN.

type DispatchFn = (
  ws: ServerWebSocket<SocketData>,
  msg: Record<string, unknown> & { event: string; feature?: string }
) => Promise<void>;

const FEATURE_DISPATCHERS: Record<string, DispatchFn> = {
  quiz: quizDispatch,
  // attendance: attendanceDispatch,   ← wire here when built
  // qna:        qnaDispatch,          ← wire here when built
};

// ── Heartbeat — module-level singleton ───────────────────────────────────────
// Lives here rather than in each feature so there's one PING interval
// regardless of how many features are active.
// Each feature's PONG handler is responsible for resetting pingCount.

// ── Public WS handler — wired into Bun.serve() ───────────────────────────────
export const realtimeHandler = {
  open(ws: ServerWebSocket<SocketData>) {
    // Delegate lifecycle to quiz for now (sole feature).
    // In production with multiple features, open() just initialises shared
    // socket data — feature-specific init happens at JOIN.
    quizLifecycle.open(ws);
    console.log(`🔌 Socket ${ws.data.socketId} connected`);
  },

  async message(ws: ServerWebSocket<SocketData>, raw: string | Buffer) {
    let msg: Record<string, unknown> & { event: string; feature?: string };
    try {
      msg = JSON.parse(raw.toString()) as typeof msg;
    } catch {
      ws.send(JSON.stringify({ event: "ERROR", message: "Invalid JSON" }));
      return;
    }

    const { event, feature: msgFeature } = msg;

    // ── JOIN: bind feature to socket, then dispatch ───────────────────────────
    // Sub-option ii: on JOIN, read msg.feature to determine which feature this
    // socket belongs to. Bind to ws.data.feature. All subsequent messages from
    // this socket are dispatched by ws.data.feature — no re-read needed.
    if (event === "JOIN") {
      const targetFeature = (msgFeature as string | undefined) ?? "quiz"; // default to quiz for demo

      if (!FEATURE_DISPATCHERS[targetFeature]) {
        ws.send(JSON.stringify({
          event: "ERROR",
          message: `Unknown feature: "${targetFeature}". Available: ${Object.keys(FEATURE_DISPATCHERS).join(", ")}`,
        }));
        return;
      }

      // Bind feature to socket — router uses this for all future dispatches
      ws.data.feature = targetFeature;
      await FEATURE_DISPATCHERS[targetFeature](ws, msg);
      return;
    }

    // ── Subsequent messages: dispatch by bound feature ────────────────────────
    const boundFeature = ws.data.feature;

    if (!boundFeature) {
      // Socket sent a non-JOIN message before joining any feature
      ws.send(JSON.stringify({
        event: "ERROR",
        message: "Send JOIN before any other event",
      }));
      return;
    }

    const dispatch = FEATURE_DISPATCHERS[boundFeature];
    if (!dispatch) {
      ws.send(JSON.stringify({
        event: "ERROR",
        message: `No handler registered for feature: ${boundFeature}`,
      }));
      return;
    }

    await dispatch(ws, msg);
  },

  close(ws: ServerWebSocket<SocketData>) {
    // Delegate close lifecycle to the bound feature handler
    const boundFeature = ws.data.feature;
    if (boundFeature === "quiz") quizLifecycle.close(ws);
    // else if (boundFeature === "attendance") attendanceLifecycle.close(ws);
    // else if (boundFeature === "qna")        qnaLifecycle.close(ws);
  },
};
