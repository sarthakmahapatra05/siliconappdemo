# AttendX

QR-based smart attendance system. Teacher projects a rotating QR code; students scan it on their phones to mark themselves present. Anti-fraud: nonce-per-QR, device binding per session, dispute workflow, per-session feedback gate.

---

## Prerequisites

| Requirement | Version |
|-------------|---------|
| Node.js     | ≥ 18    |
| npm         | ≥ 9     |

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Copy environment config and set your secrets
cp .env.example .env

# 3. Seed the database with demo users (first run only)
node seed.js

# 4. Start the server
node server.js
```

Open **http://localhost:3000** in your browser.

| Role    | URL                           |
|---------|-------------------------------|
| Login   | http://localhost:3000/        |
| Teacher | http://localhost:3000/teacher |
| Student | http://localhost:3000/student |
| Display | http://localhost:3000/display |

---

## Demo Credentials

| Role    | Username    | Password   |
|---------|-------------|------------|
| Teacher | prof_sharma | teach123   |
| Teacher | prof_gupta  | teach123   |
| Student | aarav       | student123 |
| Student | priya       | student123 |
| Student | rohit       | student123 |
| *(+ 9 more students — all password: student123)* | | |

All student usernames: `aarav priya rohit sneha arjun nisha dev kavya harsh meera kiran tanvi`

---

## Environment Variables

Create a `.env` file at the project root (copy from `.env.example`):

```env
PORT=3000
JWT_SECRET=attendx-dev-secret-CHANGE-IN-PROD
HMAC_SECRET=attendx-qr-hmac-CHANGE-IN-PROD
FORCE_SECURE=0
ALLOW_DESTRUCTIVE_RESETS=0
```

| Variable                  | Default                              | Notes |
|---------------------------|--------------------------------------|-------|
| `PORT`                    | `3000`                               | Server port |
| `JWT_SECRET`              | `attendx-dev-secret-CHANGE-IN-PROD`  | **Change in production** |
| `HMAC_SECRET`             | `attendx-qr-hmac-CHANGE-IN-PROD`    | **Change in production** |
| `FORCE_SECURE`            | `0`                                  | Set to `1` behind HTTPS to enforce Secure cookies |
| `ALLOW_DESTRUCTIVE_RESETS`| `0`                                  | Set to `1` only in dev to enable admin reset routes |

---

## File Structure

```
attendx/
├── server.js                  — Bootstrap: mounts routes, owns createSession factory + SSE maps
├── db.js                      — sql.js wrapper, schema init, migrations, all prepared statements
├── seed.js                    — One-time demo data seeder
├── demo-data.js               — Demo users and class data
├── package.json
├── .env.example
│
├── middleware/
│   └── auth.js                — JWT cookie auth middleware (requireAuth, requireRole)
│
├── utils/
│   ├── device-helpers.js      — Device cookie generation, HMAC binding key derivation
│   ├── qr-token.js            — HMAC-signed QR token generation and verification
│   ├── session-helpers.js     — Shared session utility functions
│   └── pdf-report.js          — PDF attendance report generator (pdfkit)
│
├── routes/
│   ├── auth-routes.js         — Login, logout, /me
│   ├── teacher-routes.js      — Session start/close, dispute resolution, device override
│   ├── student-routes.js      — Sync, scan, feedback, dispute submit
│   └── sse-routes.js          — Server-Sent Events for teacher dashboard and student page
│
└── public/
    ├── style.css              — Shared design system (ax-* namespace, Manrope + JetBrains Mono)
    ├── login.html             — Login page
    ├── teacher.html           — Teacher dashboard (dark theme)
    ├── teacher.js             — Teacher dashboard logic
    ├── student.html           — Student scanner (light theme)
    ├── student.js             — Student state machine, QR scanner, sync loop
    └── display.html           — Projector/display view (large QR + live stats)
```

---

## How It Works

### Session lifecycle

1. Teacher opens the dashboard and configures a session (class, subject, window duration, refresh rate, grace period, dispute window, warn threshold, feedback toggle)
2. Server generates a rotating QR code — new HMAC-signed nonce every N seconds, with a grace overlap period
3. Students open `/student`, submit a star rating (if feedback is enabled), then tap **Scan QR Code**
4. Server verifies: HMAC signature → token age → nonce (one-time, atomically deleted) → session active → device binding
5. On success, teacher dashboard updates in real-time via SSE; student sees confirmation
6. Session closes → dispute window opens for the configured duration
7. Students who couldn't scan can raise a dispute; teacher approves/denies from the dashboard
8. Session finalises → PDF report available via `/api/sessions/:id/report.pdf`

### Session setup options

| Option | Range | Default | Notes |
|--------|-------|---------|-------|
| Window Duration | 30–900 s | 120 s | How long the QR is active |
| Refresh Rate | 3–30 s | 10 s | How often the QR rotates |
| Grace Period | 0–15 s | 3 s | Overlap between old and new nonce |
| Dispute Window | 0–900 s | 120 s | How long disputes are open after session closes |
| Warn At | 5–60 s | 10 s | Seconds before end to show timer warning (red pulse) |
| Require Feedback | on/off | on | Whether students must rate the class before scanning |

### Anti-fraud mechanisms

| Threat | Defence |
|--------|---------|
| Screenshot replay | HMAC-signed nonce expires in seconds |
| Nonce reuse (double scan) | Nonce deleted atomically on first use |
| Stale QR from another rotation | Token timestamp checked server-side |
| Proxy scan (Student A scans for B) | Per-device binding key locked to one roll per session |
| Dispute from shared device | Device map checked before dispute is accepted |
| Forged/modified QR payload | HMAC verified with timing-safe comparison |
| Admin reset abuse | `ALLOW_DESTRUCTIVE_RESETS=0` env guard gates all reset routes |

The device key prefers a persistent browser cookie, then falls back to the student page's local device ID, then finally to IP hash if neither is available.

### Concurrency

Node.js is single-threaded — `nonceStore.delete(nonce)` is truly atomic with no race conditions even under 30+ simultaneous scan requests. Database saves are **debounced** (coalesced into one write per 200 ms window) so 30 concurrent scans produce a single disk write.

---

## Exposing to Mobile Devices

Students need to reach the server from their phones. Three options:

### Option A — localtunnel (free, no account)

```bash
npm install -g localtunnel
# Start your server first, then:
lt --port 3000
```

Students will see a one-time bypass warning page — click "Continue" once. AttendX uses browser-stored device cookies, so IP rewriting through the tunnel does not affect device binding.

### Option B — ngrok (more reliable)

```bash
ngrok http 3000
```

ngrok sets `X-Forwarded-For` automatically and AttendX handles it correctly.

### Option C — Same WiFi (no tunnel)

```bash
# Find your local IP:
# macOS/Linux:
ifconfig | grep "inet " | grep -v 127
# Windows:
ipconfig
```

Students open `http://<YOUR_IP>:3000/student` on their phones.

---

## Development

```bash
# Auto-restart on file changes (Node 18+)
npm run dev
```

To reset the database:

```bash
rm attendx.db
node seed.js
```

To generate a PDF report for a session (replace SESSION_ID):

```
GET /api/sessions/SESSION_ID/report.pdf
```
(Must be authenticated as the session's teacher.)

To view device conflicts for a session:

```
GET /api/sessions/SESSION_ID/device-conflicts
```

---

## Known Limitations

- **Single-process only** — device binding (`_deviceMap`) and the nonce store live in memory. PM2 cluster mode will break device binding. For multi-process deployments, move both to Redis.
- **sql.js** writes the entire database to disk on every save. For large-scale use, replace with `better-sqlite3` (synchronous, WAL mode) or PostgreSQL.
- **No HTTPS** — run behind nginx or use a tunnel service that provides TLS. Set `FORCE_SECURE=1` once behind HTTPS.
- **In-process SSE** — SSE client maps live in memory alongside the nonce store. A process restart mid-session drops all live connections; students and teacher will reconnect automatically on next poll.
