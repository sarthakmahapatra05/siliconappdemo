# DASHBOARD_SETUP.md — Exactly what to type where

Field-by-field companion to `DEMO_DEPLOYMENT.md`. Three dashboards, in this
order: **Neon → Render → Vercel ×2 → back to Render**.

Repo: `https://github.com/sarthakmahapatra05/siliconappdemo` · branch `main`

> Secrets are never written into this repo. Every value marked
> **`<from Neon>`** or **`<generate>`** is entered in a dashboard, not in a file.

---

## 1 · Neon — Postgres

**neon.tech → New Project**

| Field | Value |
|---|---|
| Project name | `silicon-induction` |
| Postgres version | 17 (or default) |
| Region | **Singapore — `ap-southeast-1`** |

Then **Dashboard → Connect** and copy the string:

- Toggle **Connection pooling → ON**. The host must contain `-pooler`.
- Copy the whole `postgresql://…?sslmode=require&channel_binding=require` line.

That single string is the `DATABASE_URL` you paste into Render below.

> The region must match Render's. Ohio + Singapore measured 447 ms per query
> vs 119 ms same-region — and one API request makes several sequential queries.

---

## 2 · Render — API + Valkey

### Option A — Blueprint (reads `render.yaml`, creates both services)

**Render Dashboard → New → Blueprint**

| Field | Value |
|---|---|
| Repository | `sarthakmahapatra05/siliconappdemo` |
| Branch | `main` |
| Blueprint file | `render.yaml` (auto-detected at repo root) |

Render then prompts for the `sync: false` variables. Fill in the table in
**2.3** below and skip 2.1/2.2.

### Option B — Manual (if the Blueprint errors on `type: keyvalue`)

#### 2.1 · The API service

**New → Web Service → Build and deploy from a Git repository**

| Field | Value |
|---|---|
| Repository | `sarthakmahapatra05/siliconappdemo` |
| Name | `silicon-api` |
| Language / Runtime | **Docker** |
| Branch | `main` |
| Region | **Singapore** |
| Root Directory | *(leave blank)* |
| Dockerfile Path | `./api/Dockerfile` |
| Docker Build Context Directory | `./api` |
| Instance Type | Free |
| Health Check Path | `/health` |

> The two Docker paths above are written relative to the **repo root**, which
> is what `render.yaml` uses, so leave Root Directory blank. If you do set Root
> Directory to `api`, make the Docker paths relative to it as well
> (`./Dockerfile` and `.`) — mixing the two conventions is what causes
> "Dockerfile not found".

#### 2.2 · The Valkey instance

**New → Key Value**

| Field | Value |
|---|---|
| Name | `silicon-valkey` |
| Region | **Singapore** (must match the API) |
| Maxmemory Policy | `allkeys-lru` |
| Instance Type | Free (25 MB) |

After it is created, open it → **Connect → Internal Connection String** and
copy it into the API's `REDIS_URL` (next section). Use the **internal** URL —
the external one leaves Render's network and needs `rediss://`.

#### 2.3 · Environment variables

**`silicon-api` → Environment → Add Environment Variable**

| Key | Value | Where it comes from |
|---|---|---|
| `NODE_ENV` | `production` | fixed |
| `PORT` | `3000` | fixed — matches the Dockerfile's `EXPOSE` |
| `DATABASE_URL` | `<from Neon>` | step 1, the **pooled** string |
| `REDIS_URL` | `<from Render Key Value>` | 2.2 internal URL (Blueprint wires this automatically) |
| `CORS_ORIGINS` | *leave blank for now* | filled in at step 4 |
| `JWT_SECRET` | `<generate>` | click **Generate** |
| `JWT_REFRESH_SECRET` | `<generate>` | click **Generate** |
| `ATTENDX_HMAC_SECRET` | `<generate>` | click **Generate** |
| `SEED_ADMIN_PASSWORD` | your own | **set this — the default is public** |
| `SEED_TEACHER_PASSWORD` | your own | same |
| `SEED_STUDENT_PASSWORD` | your own | same |

> **If the database was already seeded** (it is, if you ran `deploy:migrate`
> before setting these), the seed skips existing accounts and these three
> variables do nothing. Add `SEED_RESET_PASSWORDS` = `true`, run
> `npm run deploy:migrate` once in the Shell, then delete that variable so a
> later redeploy does not undo a password someone changed by hand.

Optional, only if the demo exercises them — the API works without all three:

| Key | Notes |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | unused by any route today |
| `FIREBASE_STORAGE_BUCKET` | unused by any route today |
| `GEMINI_API_KEY` | unused by any route today |

Do **not** set `VALKEY_HOST` or `VALKEY_PORT` — nothing reads them any more.

#### 2.4 · Create the schema

Wait for the first deploy to go green, then **`silicon-api` → Shell**:

```bash
npm run deploy:migrate
```

Expect `[✓] Changes applied` followed by the seed summary. Verify with:

```
https://silicon-api.onrender.com/health   →   {"status":"ok",...}
```

Copy that base URL — it is `VITE_API_URL` in the next step.

---

## 3 · Vercel — the two frontends

### 3.1 · React portal (faculty / admin)

**Vercel → Add New → Project → Import `siliconappdemo`**

| Field | Value |
|---|---|
| Project Name | `silicon-portal` |
| Framework Preset | **Vite** (auto-detected) |
| Root Directory | **`web`** ← click *Edit* and select it |
| Build Command | `npm run build` (default) |
| Output Directory | `dist` (default) |
| Install Command | `npm ci` (default) |

**Environment Variables** — add before the first deploy:

| Key | Value | Environments |
|---|---|---|
| `VITE_API_URL` | `https://silicon-api.onrender.com` | Production, Preview, Development |

> Vite inlines this at **build** time. Changing it later needs a redeploy, not
> just an env edit. No trailing slash.

`web/vercel.json` supplies the SPA rewrite, so deep links survive a refresh.

### 3.2 · Flutter PWA (students)

Vercel cannot build Flutter — there is no Flutter SDK in its build image. Build
locally, then deploy the output directory.

```powershell
./scripts/build-pwa.ps1 -ApiBaseUrl https://silicon-api.onrender.com
cd app/build/web
vercel deploy --prod
```

Vercel CLI prompts on first run:

| Prompt | Answer |
|---|---|
| Set up and deploy? | `y` |
| Which scope? | your account |
| Link to existing project? | `n` |
| Project name | `silicon-pwa` |
| In which directory is your code located? | `./` |
| Want to modify these settings? | `n` |

Deploying from `app/build/web` means the whole directory is the site — no root
directory or build command to configure. Re-run both commands to update.

---

## 4 · Back to Render — close the CORS loop

You now have both Vercel URLs. **`silicon-api` → Environment → `CORS_ORIGINS`**:

```
https://silicon-portal.vercel.app,https://silicon-pwa.vercel.app,https://*.vercel.app
```

Comma-separated, no spaces, each with its scheme. The `*` matches exactly one
label, so preview deploys like `silicon-portal-git-main-xyz.vercel.app` are
allowed while unrelated domains are not.

Save — Render restarts automatically. Until this is set the API allows every
origin, which is fine only while nothing is shared.

---

## Where each value ends up — one-page summary

| Value | Neon | Render | Vercel portal | PWA build |
|---|:--:|:--:|:--:|:--:|
| Pooled connection string | source | `DATABASE_URL` | — | — |
| Key Value internal URL | — | `REDIS_URL` | — | — |
| JWT / HMAC secrets | — | generated | — | — |
| Seed passwords | — | `SEED_*_PASSWORD` | — | — |
| API base URL | — | source (`.onrender.com`) | `VITE_API_URL` | `--dart-define=API_BASE_URL` |
| Vercel URLs | — | `CORS_ORIGINS` | source | source |

---

## If a deploy fails

| Symptom | Cause | Fix |
|---|---|---|
| Render build: `Dockerfile not found` | Root Directory set as well as Dockerfile Path | Clear Root Directory |
| Render build: `npm ci` lockfile error | `package.json` edited without `npm install` | Run `npm install` in `api/`, commit the lockfile |
| Render deploy: `DATABASE_URL is required…` | Variable missing or typo'd | It is deliberate — the API refuses to start blind |
| API up, portal shows network errors | `CORS_ORIGINS` missing the Vercel URL | Step 4 |
| Portal calls `localhost:3000` | `VITE_API_URL` added after the build | Redeploy the Vercel project |
| PWA calls `127.0.0.1:3000` | Built without `--dart-define` | Rebuild via `scripts/build-pwa.ps1` |
| Login 500s | Postgres unreachable | Check `DATABASE_URL`; Valkey being down does **not** cause this |
| Live quiz / AttendX show nothing | `REDIS_URL` unset or wrong region | Pub/sub carries every live update |
| First request takes ~50 s | Free instance slept after 15 min idle | Pre-warm `/health`, or upgrade for the demo day |
