# Silicon — Induction Q&A

Anonymous question board for college induction week. Students post questions anonymously; teachers, club incharges, and admins answer by name. Real-time updates via Server-Sent Events. Built with Bun + Hono + Valkey + SQLite.

---

## Stack

| Layer        | Technology                           |
|--------------|--------------------------------------|
| Runtime      | [Bun](https://bun.sh) ≥ 1.0         |
| Framework    | [Hono](https://hono.dev)             |
| Database     | SQLite via `bun:sqlite` (built-in)   |
| Cache/PubSub | [Valkey](https://valkey.io) (Redis-compatible) |
| Frontend     | Vanilla HTML/CSS/JS — no build step  |

---

## Prerequisites

### 1. Bun

```bash
# macOS / Linux
curl -fsSL https://bun.sh/install | bash

# Verify
bun --version   # must be ≥ 1.0
```

### 2. Valkey (or Redis)

Valkey is a Redis-compatible open-source key-value store used for session storage and SSE pub/sub.

**macOS (Homebrew)**
```bash
brew install valkey
brew services start valkey
```

**Ubuntu / Debian**
```bash
sudo apt update && sudo apt install -y valkey
sudo systemctl start valkey-server
```

**Docker (quickest)**
```bash
docker run -d --name valkey -p 6379:6379 valkey/valkey:latest
```

**Verify Valkey is running**
```bash
valkey-cli ping   # should print: PONG
```

> **Note:** Redis works as a drop-in alternative. The app targets port `6379` by default.

---

## Setup

```bash
# 1. Unzip and enter the project
cd silicon-qna

# 2. Install dependencies
bun install

# 3. Start the server
bun start
```

The server starts on **http://localhost:3000** and prints:

```
🚀  Silicon QnA running → http://localhost:3000
   Demo users (id / password):
     u_student / password  (Student)
     u_teacher / password  (Faculty)
     u_club    / password  (Club Incharge)
     u_admin   / password  (Admin — sees identities)
```

Open **http://localhost:3000** in your browser. The SQLite database is created and seeded automatically on first run — no migration step needed.

---

## Demo Users

| User ID     | Password   | Role          | What they can do                                    |
|-------------|------------|---------------|-----------------------------------------------------|
| `u_student` | `password` | Student       | Ask questions, post answers, upvote                 |
| `u_teacher` | `password` | Faculty       | All above + mark answers official                   |
| `u_club`    | `password` | Club Incharge | All above (within own club domain)                  |
| `u_admin`   | `password` | Admin         | All above + see who asked each anonymous question   |

Open multiple browser tabs or use an incognito window alongside a normal window to test real-time SSE updates between users.

---

## Project Structure

```
silicon-qna/
├── src/
│   ├── index.ts       — Hono app entry, middleware, body limits, shutdown hooks
│   ├── db.ts          — SQLite schema creation and demo seed data
│   ├── valkey.ts      — Valkey connections (pub/sub/store), SSE client registry
│   ├── auth.ts        — Session management, login/logout/me handlers, auth middleware
│   ├── questions.ts   — Question CRUD + upvote endpoints
│   ├── answers.ts     — Answer CRUD + upvote + mark-official endpoints
│   ├── sse.ts         — SSE stream endpoint (/api/sse)
│   └── ratelimit.ts   — Sliding-window upvote rate limiter (shared across endpoints)
├── public/
│   └── index.html     — Complete frontend (no build step, no bundler)
├── data/              — Created automatically on first run; holds qna.db
├── package.json
├── tsconfig.json
└── README.md
```

---

## Configuration

Defaults work for localhost. Override with environment variables:

| Variable | Default     | Description                    |
|----------|-------------|--------------------------------|
| `PORT`   | `3000`      | HTTP port the server listens on |

> To change the Valkey host/port from the default `127.0.0.1:6379`, edit the three `new Redis({ host, port })` calls in `src/valkey.ts`.

---

## API Reference

All endpoints require a valid session cookie (`sid`) set by login, except `/api/auth/login`.

### Auth
| Method | Path               | Body               | Description              |
|--------|--------------------|--------------------|--------------------------|
| POST   | `/api/auth/login`  | `{ id, password }` | Log in, sets `sid` cookie |
| POST   | `/api/auth/logout` | —                  | Destroy session, clear cookie |
| GET    | `/api/auth/me`     | —                  | Current user or `null`   |

### Questions
| Method | Path                        | Description                                          |
|--------|-----------------------------|------------------------------------------------------|
| GET    | `/api/questions`            | List (`?tab=trending&tag=all&limit=50&offset=0`)     |
| GET    | `/api/questions/:id`        | Single question                                      |
| POST   | `/api/questions`            | Post question — body ≤ 2000 chars, tag required      |
| POST   | `/api/questions/:id/upvote` | Toggle upvote — rate-limited: 15 per 10 s per user   |

### Answers
| Method | Path                        | Description                                          |
|--------|-----------------------------|------------------------------------------------------|
| GET    | `/api/answers`              | List for question (`?questionId=q_1`)                |
| POST   | `/api/answers`              | Post answer — body ≤ 4000 chars                      |
| POST   | `/api/answers/:id/upvote`   | Toggle upvote — shares rate limit with question upvotes |
| PATCH  | `/api/answers/:id/official` | Mark/unmark official — teacher / club / admin only   |

### SSE
| Method | Path       | Description                                           |
|--------|------------|-------------------------------------------------------|
| GET    | `/api/sse` | Persistent event stream (25 s heartbeat ping)         |

**SSE event types:** `new_question` · `new_answer` · `upvote_update`

---

## Features

- **Anonymous questions** — poster identity hidden from everyone except admins; admin sees `Anon#XXXXXXXX` identifier
- **Named answers** — responders shown with name + role badge (Student / Faculty / Club Incharge / Admin)
- **Official answers** — faculty and above can mark one answer as the authoritative reply
- **Real-time SSE** — new questions, answers, and upvote counts broadcast to all connected clients without polling
- **Upvote rate limiting** — 15 actions per 10 seconds per user; question and answer upvotes share the same bucket
- **Body size protection** — two-layer guard: `Content-Length` header check (8 KB) + field-level character cap
- **Session resilience** — Valkey outages return 503, not 500; login/logout always clear cookies locally
- **Tabs** — Trending, Unanswered, Resolved, My Questions
- **Tag filter** — Academics, Hostel, Clubs, Events, Fees, General, Tech
- **Character counters** — live counter on question (2000) and answer (4000) inputs; colour-coded near limit
- **Inline errors** — whitespace-only answers, over-limit bodies, and API errors surfaced inline (not just toasts)
- **Loading states** — Sign In, Post Answer, Post Question buttons all disable + show feedback during requests
- **Accessibility** — `aria-live` region for SSE toasts, `focus-visible` keyboard ring on all buttons, 44 px touch targets
- **Mobile responsive** — horizontal tab scroll, responsive padding, vote column collapses on narrow screens

---

## Development

```bash
# Hot-reload (restarts on file change)
bun dev

# Full database reset (wipes all data and re-seeds)
rm -f data/qna.db data/qna.db-shm data/qna.db-wal
bun start
```

---

## Known Limitations (Demo Scope)

| Limitation | Notes |
|---|---|
| Plain-text passwords | Replace with `bcrypt` before any real deployment |
| No HTTPS | Add nginx or Caddy as a TLS-terminating reverse proxy |
| Single-node only | In-memory rate limiter and SSE registry don't replicate across instances |
| No pagination UI | API supports `limit`/`offset`; frontend loads all questions in one request |
| No user registration | Users are pre-seeded; add a `POST /api/auth/register` endpoint for real use |
| No image/file attachments | Text-only questions and answers |
