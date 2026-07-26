# manual_steps.md — SiliconInduction Manual Setup Checklist (Free-Tier Plan)

**Scope:** every manual, human-in-the-loop step needed to get from "nothing
exists yet" to a running system on the **free-tier plan** (Oracle Cloud
Always Free + Firebase free tier + Cloudflare free plan + self-hosted
Valkey/Strapi/Postgres — no Lightsail, no paid hosting; see ADR-022/023).
Doesn't cover writing application code, migrations, or Drizzle schema
files themselves — those are build steps (tasks.md Sessions 9-12), not
account/infra setup. Sourced from PRODUCTION_PLAN.md, TAD.md §2/§7,
VALKEY_SETUP.md, and context.md §12/§19/§20.

**Primary account for everything below:** `silicon.induction.dev@gmail.com`
— use this for every signup in Part 1 unless a step says otherwise. Don't
mix in anyone's personal account. Keep the password (and 2FA recovery
codes) in a password manager accessible to both Debansu and Sarthak, not
just whoever creates the account.

**Not in scope for now (per project owner):** a separate account for
app support activities will be created later — nothing below sets that
up, and nothing below should be blocked on it existing.

---

## Part 1 — External Account Creation (do these first, in order)

### 1.1 Google Account
Create `silicon.induction.dev@gmail.com` itself, if not already done. This
is the identity that Firebase and Google AI Studio both hang off of in
step 1.4/1.5 below — get this one right first, everything else in Part 1
assumes it exists.

### 1.2 Oracle Cloud Account
- Go to cloud.oracle.com → **Start for free** → sign up using
  `silicon.induction.dev@gmail.com`.
- **Home region: India South (Hyderabad) — `ap-hyderabad-1`.** This
  cannot be changed after account creation — do not let it default to
  Mumbai or anywhere else. (Hyderabad was chosen deliberately for
  proximity to the institute in Bhubaneswar — see context.md §19.)
- Needs a credit card for identity verification only — a $1
  authorization, immediately reversed, no charge for Always Free
  resources.
- Takes 15–30 minutes to activate.

### 1.3 Cloudflare Account
- Go to cloudflare.com → sign up using `silicon.induction.dev@gmail.com`.
- Free plan is sufficient for everything in this document.

### 1.4 Firebase
- No separate signup — go to firebase.google.com while logged into
  `silicon.induction.dev@gmail.com` and **Create a project**.
- This one Google account gives you Firebase, Google AI Studio (1.5
  below), and Google Play (later, for the Flutter app) — that's the
  reason a dedicated account matters here, not a personal one.

### 1.5 Google AI Studio (Gemini)
- Go to aistudio.google.com, same `silicon.induction.dev@gmail.com`
  session.
- Generate an API key for **Gemini 3.5 Flash** (free tier) — save as
  `GEMINI_API_KEY`.
- **Before actually building the AI features (Phase G-8+, deferred):**
  check `aistudio.google.com/rate-limit` directly for the current
  free-tier limit. Don't hardcode a remembered number anywhere (a
  previous cached "15 RPM" figure in this project's own PRD turned out
  to be stale and was removed for exactly this reason).

### 1.6 GitHub
- **Decision needed, not yet made:** GitHub is normally tied to an
  individual's identity (commit attribution), not a shared service
  account, unlike everything else in this section. Either create an
  organization on GitHub and add Debansu/Sarthak as members, or pick
  whose personal account hosts the repo. Not blocking for Sessions 3-8
  (still Claude-chat-based per tasks.md's TRANSITION section) but needed
  before Session 9, when the repo becomes the actual working directory.

### 1.7 Domain
- **Working placeholder: `siliconinduction.in`.** Do not provision
  against `sitpune.edu.in` or any `.sitpune` domain — that was always a
  placeholder from earlier planning and doesn't match the current
  institution name (Silicon University).
- Two paths, pick one when you get there (Part 2 below assumes whichever
  one is chosen resolves through Cloudflare):
  - **Institute provides a real domain:** their IT department adds a
    CNAME to your Cloudflare tunnel address, or adds you as DNS manager
    for a subdomain. No purchase needed.
  - **Fallback/independence option:** buy `siliconinduction.in` (or
    similar) via Cloudflare Registrar, ~₹850/year — pay from a card tied
    to the project, not a personal one, if this route is taken.
- Whichever domain is finalized, update it everywhere at once (Cloudflare
  Tunnel hostnames, CORS allow-list, any hardcoded reference) — track
  this as one checklist item when it happens, not something patched
  piecemeal across files as it's noticed (per RECOVERY.md's own note on
  this).

---

## Part 2 — Cloudflare Configuration

*(Needs 1.3 and 1.7 done first.)*

1. **Add the domain to Cloudflare:** Add a Site → enter domain → Free
   plan. Cloudflare gives you two nameserver addresses — update them at
   whichever registrar owns the domain. Allow 10–30 min for propagation.
2. **Zero Trust Tunnel:**
   - Cloudflare dashboard → Zero Trust → (first time) set team name →
     `siliconinduction`
   - Networks → Tunnels → Create a tunnel → **Cloudflared** → Next
   - Tunnel name: `siliconinduction-tunnel` → Save
   - Copy the tunnel token (the part after `--token`) → this becomes
     `CLOUDFLARE_TUNNEL_TOKEN` in `.env` (Part 6 below)
   - Don't run the install command manually — it runs via Docker Compose
     later (Part 5)
3. **Configure exactly 4 public hostnames** (not 3 — CMS needs its own):

   | Subdomain | Service | Internal URL |
   |---|---|---|
   | `api` | HTTP | `api:3000` |
   | `dashboard` | HTTP | `dashboard:80` (confirm actual port when the Vite static build + nginx config exists) |
   | `admin` | HTTP | `dashboard:80` — same static build, different subdomain; the app itself distinguishes admin vs. faculty-incharge access by role, not by container |
   | `cms` | HTTP | `strapi:1337` |

4. **SSL/TLS → Overview → encryption mode: Full (strict).**

---

## Part 3 — Oracle Cloud VM Provisioning

*(Needs 1.2 done first.)*

### 3.1 Create the VM instance
Compute → Instances → Create Instance:
- Name: `siliconinduction-server`
- Image: Ubuntu → **Ubuntu 22.04**
- Shape: Ampere (ARM) → **VM.Standard.A1.Flex** → **4 OCPUs, 24 GB
  memory** (the max Always Free allocation — don't leave this at a
  smaller default)
- Networking: leave default (new VCN auto-created)
- SSH keys: **Generate a key pair for me** → save the private key as
  `siliconinduction-key.pem` somewhere safe, not just Downloads
- Boot volume: leave default (50GB, free)
- Create — takes 3–5 minutes to go PROVISIONING → RUNNING

### 3.2 Firewall — deliberately do almost nothing here
**Do not open ports 80, 443, or 3000-3001.** The whole point of the
Cloudflare Tunnel (Part 2) is zero inbound ports — the tunnel is an
outbound-only connection initiated from inside the VM. The only port
that needs to work is 22 (SSH), which Oracle allows by default. If a
developer ever needs direct port access for local debugging, that's a
temporary Security List rule scoped to their own IP, removed right after
— never a standing `0.0.0.0/0` rule.

Note the VM's **Public IP** from the instance details page — still
needed for SSH even though the tunnel handles all HTTP(S) traffic.

### 3.3 Connect and do initial setup
```bash
chmod 400 siliconinduction-key.pem
ssh -i siliconinduction-key.pem ubuntu@YOUR_VM_PUBLIC_IP
```
(Windows: PuTTY or Windows Terminal, converting `.pem`→`.ppk` via PuTTYgen
if using PuTTY.)

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl wget git nano htop unzip ca-certificates \
  gnupg lsb-release apt-transport-https software-properties-common

sudo timedatectl set-timezone Asia/Kolkata
timedatectl   # should show IST, +0530

mkdir -p /home/ubuntu/siliconinduction
mkdir -p /home/ubuntu/backups
mkdir -p /home/ubuntu/logs
```

### 3.4 Install Docker
```bash
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | \
  sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo "deb [arch=$(dpkg --print-architecture) \
  signed-by=/etc/apt/keyrings/docker.gpg] \
  https://download.docker.com/linux/ubuntu \
  $(lsb_release -cs) stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io \
  docker-buildx-plugin docker-compose-plugin

sudo usermod -aG docker ubuntu
newgrp docker

docker --version
docker compose version

sudo systemctl enable docker
sudo systemctl start docker
```
No Docker Hub account is needed for this project — every image used
(`postgres`, `valkey/valkey`, Strapi, etc.) is pulled anonymously from
public registries. Only revisit this if anonymous pull rate limits ever
become a real problem.

### 3.5 iptables
No manual iptables exceptions needed for HTTP(S)/app ports — consistent
with 3.2 above, the tunnel needs nothing opened. Just confirm SSH (22)
still works, which it will if you're reading this over the SSH session
from 3.3.

---

## Part 4 — Nothing to "install" for most services (this is the point of Docker Compose)

Postgres, PgBouncer, Valkey, Strapi, Nginx, Prometheus, Grafana, and Loki
are **not** separately installed on the VM — they're Docker Compose
services, defined in `docker-compose.yml` (built at Session 9 from
TAD.md's service list) and started with `docker compose up -d`. The only
software actually installed directly on the VM is Docker itself (3.4
above). Everything past this point is *configuration*, not installation.

**Valkey specifically** (since it was named explicitly): its only "setup"
is the config file below, referenced by the Compose service definition —
there's no separate Valkey account or download step.

`valkey.conf`:
```conf
requirepass YOUR_STRONG_PASSWORD_HERE
maxmemory 512mb
maxmemory-policy allkeys-lru
save 60 1
appendonly no
```

Compose service (image is pinned deliberately — ADR-004, Valkey 9 not
Redis):
```yaml
valkey:
  image: valkey/valkey:9-alpine
  container_name: siliconinduction_valkey
  restart: unless-stopped
  command: valkey-server /usr/local/etc/valkey/valkey.conf
  volumes:
    - ./valkey.conf:/usr/local/etc/valkey/valkey.conf:ro
    - valkey_data:/data
  networks:
    - siliconinduction_internal
  healthcheck:
    test: ["CMD", "valkey-cli", "-a", "${VALKEY_PASSWORD}", "--no-auth-warning", "ping"]
    interval: 10s
    timeout: 5s
    retries: 5
```
The one manual step: generate `YOUR_STRONG_PASSWORD_HERE` yourself (a
long random string) and put the same value in `.env` as `VALKEY_PASSWORD`
— it has to match in both places by hand, nothing auto-generates or
syncs it.

---

## Part 5 — Firebase Project Configuration

*(Needs 1.4 done first — this is filling in the project created there.)*

1. In the Firebase project: enable **Cloud Storage**, region
   `asia-south1` (Mumbai) — deliberate, not a mistake: Google Cloud has
   no Hyderabad region, and Mumbai/Delhi are the only two India options,
   Mumbai being closer.
2. Enable **Cloud Messaging (FCM)**.
3. Project Settings → Service Accounts → **Generate new private key** →
   download the JSON → paste as a single-line string into `.env` as
   `FIREBASE_SERVICE_ACCOUNT`. Keep this file itself out of git entirely,
   not just out of the committed `.env`.
4. Note the storage bucket name (e.g. `siliconinduction.appspot.com`) →
   `.env` as `FIREBASE_STORAGE_BUCKET`.
5. No manual folder creation needed inside the bucket — the app creates
   `/modules/`, `/maps/`, `/speakers/`, `/clubs/logos/`, `/clubs/banners/`,
   `/import-export/` as it writes to them. Just know these are the
   expected paths so nothing looks "missing" on first inspection.

---

## Part 6 — Environment Variables (assemble before first run)

Copy `.env.example` → `.env` on the VM (never commit `.env`). Every value
below needs to be filled in by hand at least once:

| Variable | Where it comes from |
|---|---|
| `DATABASE_URL` | `postgresql://siapp:[password]@pgbouncer:5432/silicon_app` — you choose `[password]`; database name is `silicon_app`, not "siliconinduction" |
| `REDIS_URL` | `redis://:PASSWORD@valkey:6379` — PASSWORD must match `valkey.conf`'s `requirepass` (Part 4) |
| `VALKEY_PASSWORD` | Same password as above, used by the healthcheck |
| `JWT_SECRET` | Generate yourself, min 64 chars |
| `JWT_REFRESH_SECRET` | Generate yourself, different from JWT_SECRET |
| `ATTENDX_HMAC_SECRET` | Generate yourself, min 32 chars |
| `FIREBASE_SERVICE_ACCOUNT` | Part 5, step 3 |
| `FIREBASE_STORAGE_BUCKET` | Part 5, step 4 |
| `GEMINI_API_KEY` | Part 1.5 |
| `CLOUDFLARE_TUNNEL_TOKEN` | Part 2, step 2 |
| `NODE_ENV` | `development` or `production` |
| `PORT` | Default `3000` |

Also generate (by hand, not from a template) a distinct password for
each Postgres role created in Part 7 (`app_role`, `admin_role`,
`developer_role`, `notif_service_role`, `import_role`) — these live in
`scripts/create_roles.sql` itself, not `.env`, but they're the same kind
of "you must generate this yourself" secret.

---

## Part 7 — First-Run Sequence (fresh VM, once)

Run in this order — each step assumes the previous one succeeded:

```
1.  Provision VM, install Docker           → Part 3 (done above)
2.  Set up Cloudflare Tunnel, DNS          → Part 2 (done above)
3.  Copy .env.example → .env, fill in real values
4.  docker compose up -d postgres valkey
    (wait for both healthy before continuing)
5.  Enable pg_trgm extension on BOTH databases (silicon_app, silicon_cms
    — one Postgres instance, two databases, not two containers)
6.  Run scripts/create_roles.sql
    (creates app_role, admin_role, developer_role, notif_service_role,
    import_role — set a real password for each, by hand)
7.  docker compose up -d pgbouncer
8.  bun run db:migrate
    (Drizzle Kit — creates all 67 active + 10 deferred tables, v4.3)
9.  Run scripts/column_privileges.sql
    (6 column/table-level REVOKE/GRANT statements, incl. antiragging_reports v4.3)
10. Run scripts/seed_staff.sql
    (creates Debansu + Sarthak as staff/developer accounts — the
    password_hash values must be real Argon2id hashes you generate,
    never left as a placeholder string in a running system)
11. Load remaining seed data (programs, file_upload_policies,
    static_content_versions)
12. docker compose up -d strapi
13. docker compose up -d api
14. docker compose up -d dashboard nginx
15. docker compose up -d cloudflare-tunnel
16. docker compose up -d prometheus grafana loki
17. Verify: docker compose ps (all "healthy"), hit /health, confirm all
    4 public domains resolve (api./dashboard./admin./cms.)
```

### 7.1 Strapi first-run (manual, inside step 12's window)
Starting the `strapi` container is not the same as Strapi being usable —
this part is genuinely manual, done once through the browser:
1. Visit `https://cms.siliconinduction.in/admin` (only reachable once
   step 15's tunnel is also up, or `http://localhost:1337/admin` if
   testing directly on the VM before the tunnel exists).
2. Strapi's first-run wizard creates the **first Strapi admin account** —
   this is a separate login from everything else in this document (not
   the Google account, not a `staff` DB row). Use
   `silicon.induction.dev@gmail.com` as the contact email for
   consistency, but note it's Strapi's own auth system, unrelated to
   `silicon_app`'s `users`/`staff` tables.
3. Define the **9 content types** (Strapi's content-type builder, not
   SQL): `food-court-menu`, `campus-notice`, `ed-cell-event`,
   `placement-news`, `induction-schedule`, `startup-story`, `rd-news`,
   `club-event`, `club-page`.
4. Settings → API Tokens → generate a token scoped for the backend's
   `/api/cms/*` proxy calls — this is how the Bun API talks to Strapi
   internally, separate from any end-user-facing auth.

---

## Part 8 — Ongoing Manual Steps During Development

Not one-time setup — things that recur or get triggered by specific
events during the build:

- **Register new Valkey key patterns in `_TRACKER.md` before
  implementing them** (BuildSafety's collision-detection requirement) —
  e.g. Live Quiz's session-state/leaderboard keys, currently unregistered.
- **Rotate `JWT_SECRET`** requires invalidating all active sessions —
  plan for this, don't do it casually.
- **Re-validate Postgres tuning parameters** (`shared_buffers`,
  `effective_cache_size`, `max_connections`) under real load at Session
  9's first-run checklist — the current values are a reasonable starting
  point for a shared host, not load-tested yet.
- **Team/access review**: current team is Debansu and Sarthak only. Any
  time SSH keys, `.env` secrets, or Cloudflare/Oracle/Firebase account
  access are shared, confirm the list hasn't drifted (this project has
  already had one case of an ex-team-member retaining access that had to
  be caught and revoked).
- **Domain swap**, whenever the institute provides a real one (see Part
  1.7) — Cloudflare Tunnel hostnames, CORS allow-list, and this document
  all need updating together.
- **k6 load test at 2000 VUs** before induction day itself — not a setup
  step, but a manual verification action with a specific trigger (the
  event date), not a "run once and forget."
- **ADR files for ADR-016 onward**, if Session 7's scope is ever
  extended to produce standalone `decisions/adr_NNN_*.md` files instead
  of leaving them inline in the schema doc's §9 — currently optional,
  not required.

---

## Cross-references
- VM/Oracle/Cloudflare detail: `PRODUCTION_PLAN.md`
- Deployment architecture, Docker service list, health checks: `TAD.md` §2, §7
- Valkey config/testing/monitoring detail: `VALKEY_SETUP.md`
- Postgres tuning figures, Argon2id parameters: `RECOVERY.md`
- Full env var registry: `context.md` §12, `_TRACKER.md`
- If/when the paid tier is ever activated instead: `PAID_DEPLOYMENT_PLAN.md`
  (not used by this document — free tier only, per ADR-023)
