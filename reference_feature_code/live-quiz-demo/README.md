# Live Quiz Demo — SiliconInduction

Standalone demo of the **Live Quiz** engine built for the SiliconInduction campus induction app. Purpose: hit real WebSocket edge cases, Valkey state problems, and session lifecycle issues in isolation before integrating into the main repo.

---

## Stack

| Layer | Tool | Note |
|-------|------|------|
| Runtime | [Bun](https://bun.sh) | v1.1+ |
| Framework | [Hono](https://hono.dev) | HTTP + static serving |
| Database | SQLite via `bun:sqlite` | Replaces PostgreSQL 16 in production |
| Cache / State | [Valkey](https://valkey.io) | Drop-in Redis fork — same commands |
| WebSocket | Bun native WS | No extra library needed |
| Frontend | Vanilla HTML/JS | No build step — two files |

> **Production differences:** SQLite → PostgreSQL 16, `x-user-id` header auth → JWT middleware, HTML clients → Flutter Android. Everything else (WS engine, Valkey helpers, route handlers, DB schema) ports directly.

---

## Prerequisites

- **Bun** ≥ 1.1 — `curl -fsSL https://bun.sh/install | bash`
- **Valkey** running on `localhost:6379`

### Start Valkey (Docker — easiest)

```bash
docker run -d --name valkey -p 6379:6379 valkey/valkey
```

Or if installed directly:

```bash
valkey-server
```

> The app **will not run without Valkey**. Every WebSocket event handler depends on it for session state, answer deduplication, and leaderboard. This is intentional — Valkey is doing real work, not just caching.

---

## Setup

```bash
cd live-quiz-demo
bun install
bun run dev          # starts with --watch (auto-restart on file changes)
```

Schema migration runs automatically on first boot. Subsequent restarts skip it (tracked in `_migrations` table).

---

## URLs

| URL | What it is |
|-----|-----------|
| `http://localhost:3000/` | Student panel |
| `http://localhost:3000/host.html` | Host control panel |
| `http://localhost:3000/api/health` | Health check |
| `http://localhost:3000/api/users` | List all demo users |
| `ws://localhost:3000/ws` | WebSocket endpoint |

---

## Demo Users

Seeded automatically on first boot.

### Hosts (can create and run sessions)

| ID | Name | Role |
|----|------|------|
| `host-001` | Dr. Sharma | admin |
| `host-002` | Prof. Das | club_cell_incharge |
| `host-003` | Mr. Panda | teacher |

### Students

| ID | Name |
|----|------|
| `stu-001` | Debansu |
| `stu-002` | Arunanshu |
| `stu-003` | Sarthak |
| `stu-004` | Priya |
| `stu-005` | Rahul |

---

## Running a Full Test Session

### 1. Open two browser windows

- **Window A:** `http://localhost:3000/host.html`
- **Window B, C, D:** `http://localhost:3000/` (open 2–3 tabs to simulate multiple students)

### 2. Host: Create a session

1. Select a host from the dropdown
2. Enter a title (e.g. `Freshers Quiz`)
3. Enter a category (e.g. `Campus Rules`)
4. Click **Create Session** — a 6-char session code appears in the header

### 3. Students: Join

1. Select your student name
2. Enter the session code
3. Click **Join Session** — lobby screen appears with live participant count

### 4. Host: Build the queue

Click **+ Add** on questions in the library panel (right side). Add 2–3 questions.

### 5. Host: Start

Click **▶ Start Session**. The hint bar tells you what to do at every step:

```
▶ Start Session
  → Next Question    (host advances)
  🔒 Lock            (host locks or timer auto-locks at 30s)
  👁 Reveal Answer   (host reveals correct option + leaderboard)
  → Next Question    (repeat)
  ■ End Session      (inline confirm with question stats)
```

### 6. Students: Answer

Options appear with a 30-second countdown. Tap an option. After the host reveals, see correct answer highlighted, explanation shown, and personal rank badge.

### 7. Results

On session end, every student sees:
- Final score and rank out of total participants
- Full question-by-question breakdown with correct answers and explanations

### 8. Try inject mid-session

While a session is running, click **+ Inject Question** on the host panel. Fill in the question body, options (click ✓ on the correct one), and inject. It appears at the end of the queue.

---

## Architecture

```
live-quiz-demo/
├── src/
│   ├── index.ts              — Bun server entry; HTTP + WS routing
│   ├── db/
│   │   ├── schema.sql        — 5 tables + seeded demo data
│   │   └── index.ts          — SQLite singleton, migration runner, query helpers
│   ├── lib/
│   │   ├── valkey.ts         — Valkey client, key builders, all state helpers
│   │   └── utils.ts          — UUID, session code gen, demo auth, role checks
│   ├── routes/
│   │   ├── sessions.ts       — Session CRUD, question queue, participant list
│   │   ├── library.ts        — Host question library CRUD
│   │   └── students.ts       — Student result and history endpoints
│   └── ws/
│       └── room.ts           — Full WebSocket engine (all events, heartbeat, timers)
├── public/
│   ├── index.html            — Student panel (vanilla JS)
│   └── host.html             — Host control panel (vanilla JS)
├── package.json
├── tsconfig.json
└── README.md
```

---

## WebSocket Event Protocol

All messages are JSON with a top-level `event` discriminator.

### Client → Server

| Event | Who | Payload |
|-------|-----|---------|
| `JOIN` | Both | `{ session_code, user_id }` |
| `NEXT_QUESTION` | Host | `{}` |
| `SKIP_QUESTION` | Host | `{ sq_id }` |
| `INJECT_QUESTION` | Host | `{ body, options, correct_option_id, explanation? }` |
| `LOCK_QUESTION` | Host | `{ sq_id }` |
| `REVEAL_ANSWER` | Host | `{ sq_id }` |
| `END_SESSION` | Host | `{}` |
| `SUBMIT_ANSWER` | Student | `{ sq_id, selected_option_id, client_ts_ms }` |
| `PONG` | Both | `{ ts_ms }` |

### Server → Client

| Event | Who | Description |
|-------|-----|-------------|
| `SESSION_STATE` | Both | Full snapshot — sent on JOIN and reconnect |
| `PARTICIPANT_UPDATE` | Host | Student joined or dropped |
| `QUESTION_START` | Both | Question is now active |
| `QUESTION_SKIPPED` | Both | Question was skipped by host |
| `TIMER_SYNC` | Both | Every 5s to prevent client clock drift |
| `ANSWER_DISTRIBUTION` | Host only | Live option pick counts every 2s |
| `ANSWER_ACK` | Student | Confirms answer received |
| `QUESTION_LOCKED` | Both | No more answers accepted |
| `ANSWER_REVEAL` | Both | Correct option + distribution |
| `LEADERBOARD` | Both | Top-N rankings after each reveal |
| `SESSION_END` | Both | Final leaderboard; triggers scoring pipeline |
| `PING` | Both | Every 45s — mitigates Cloudflare Tunnel 100s idle timeout |
| `ERROR` | Both | Server-side validation failure |

---

## Valkey Key Schema

All keys are session-scoped and TTL-backed (6h default).

| Key | Type | Purpose |
|-----|------|---------|
| `quiz:session:{code}:meta` | HASH | Session state: status, current_sq_id, host_id |
| `quiz:session:{code}:participants` | SET | Joined student IDs |
| `quiz:session:{code}:q:{code:sqid}:phase` | STRING | Question phase: queued/active/locked/revealed/skipped |
| `quiz:session:{code}:q:{code:sqid}:answers` | HASH | `student_id → option_id:timestamp` (HSETNX dedup) |
| `quiz:session:{code}:q:{code:sqid}:dist` | HASH | Live answer distribution (HINCRBY per option) |
| `quiz:session:{code}:leaderboard` | ZSET | `student_id → score` (ZINCRBY per correct answer) |
| `quiz:session:{code}:heartbeat:{socketId}` | STRING | Last PONG timestamp; 120s TTL |
| `quiz:ratelimit:{studentId}:{code}` | STRING | Rate limit counter (Lua atomic, 2 req/s) |

---

## REST API

All endpoints require `x-user-id` header (or `?userId=` query param).  
In production this is replaced by JWT middleware.

### Sessions (host only)

```
POST   /api/sessions                          Create session
GET    /api/sessions/:id                      Get session + queue
PATCH  /api/sessions/:id/status               waiting → active only (active→ended via WS)
GET    /api/sessions/:id/participants         List joined students
GET    /api/sessions/:id/analytics            Post-session per-question stats
POST   /api/sessions/:id/questions            Add question to queue
PATCH  /api/sessions/:id/questions/:sqid      Skip a queued question
```

### Library (host only)

```
GET    /api/library          Browse questions (filter: ?category= ?event_id= ?q=)
POST   /api/library          Add question manually
PATCH  /api/library/:qid     Edit question
DELETE /api/library/:qid     Soft-delete question
```

### Students

```
GET    /api/students/result/:sessionId    Score + rank + breakdown for one session
GET    /api/students/history              All sessions student participated in
```

### Misc

```
GET    /api/health    Server health check
GET    /api/users     List all demo users (demo convenience only)
```

---

## Scoring

- **Base:** 10 points for a correct answer
- **Speed bonus:** up to 5 extra points — `bonus = round((1 - time_taken / 30000) × 5)`
- **Wrong answer:** 0 points, but student still appears in leaderboard
- **No answer:** 0 points; student appears at the bottom of the final leaderboard
- **Leaderboard:** updated after every `ANSWER_REVEAL` via Valkey ZSET

---

## Heartbeat

Server sends `PING` to every authenticated socket every **45 seconds**. Clients must respond with `PONG`. This resets the Cloudflare Tunnel 100-second idle WebSocket timeout. Sockets that miss 2 consecutive PINGs are closed server-side and the client auto-reconnects within 3 seconds.

---

## Known Demo Simplifications

| Concern | Demo | Production |
|---------|------|-----------|
| Auth | `x-user-id` header | JWT with role claim |
| Database | SQLite (`bun:sqlite`) | PostgreSQL 16 |
| Question time limit | Hardcoded 30s | Per-quiz configurable |
| FCM push notifications | Not included | Firebase FCM |
| Deployment | localhost | Oracle Ampere A1 + Cloudflare Tunnel |
| ARM64 | Not relevant | All Docker images ARM64-verified |
| Frontend | HTML/JS | Flutter Android |

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | HTTP server port |
| `DB_PATH` | `./quiz-demo.db` | SQLite file path |
| `VALKEY_HOST` | `127.0.0.1` | Valkey host |
| `VALKEY_PORT` | `6379` | Valkey port |
| `VALKEY_PASSWORD` | _(none)_ | Valkey password if set |

---

## Integration Checklist

When bringing this into the main SiliconInduction repo:

- [ ] Replace `getUser()` in `src/lib/utils.ts` with your JWT middleware
- [ ] Replace `bun:sqlite` in `src/db/index.ts` with your PostgreSQL client
- [ ] Translate `schema.sql` to PostgreSQL syntax: `TEXT PK` → `UUID DEFAULT gen_random_uuid()`, `INTEGER 0/1` → `BOOLEAN`, CHECK enums → proper `CREATE TYPE`
- [ ] Merge `iovalkey` into main `package.json`
- [ ] Add quiz routes and WS handler to main `src/index.ts` (same Bun process)
- [ ] Wire FCM push on session start via existing Firebase integration
- [ ] Delete `public/` — Flutter replaces the HTML clients
