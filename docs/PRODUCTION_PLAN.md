# PRODUCTION_PLAN.md — SiliconInduction Infrastructure Setup Guide

**Converted from:** `Production_Plan.txt` (uploaded 2026-07-19)
**Conversion + correction pass:** 2026-07-19
**Status:** This source document predates schema v4.0 (references dropped
tables: `user_profiles`, `induction_modules`, `locations`, `module_progress`)
and predates several since-decided architecture choices. Corrections are
marked inline with **[CORRECTED]**. Where the original still has genuine
step-by-step operational value (account creation, VM provisioning, Docker
install commands), that content is preserved as-is — those instructions
don't go stale the way architecture decisions do.

---

## PHASE 0 — Accounts You Need Before Starting

Create these accounts first. Keep all credentials in a password manager.

**Required accounts:**
- Google account (dedicated to this project — not personal)
- Oracle Cloud account (cloud.oracle.com)
- Cloudflare account (cloudflare.com)
- Firebase (uses your Google account — same one above)
- Google AI Studio (aistudio.google.com — same Google account)
- GitHub (for your code)

**[CORRECTED]** When creating the Google account, name it something
reflecting the current institution — not `siliconinduction.sitpune@gmail.com`
(the original example referenced Pune, which was based on an incorrect
institute-location assumption; the institute is Silicon University,
Bhubaneswar, Odisha — see context.md §19). This account owns Firebase,
Google AI Studio, and Google Play eventually. Do not use personal accounts.

---

## PHASE 1 — Oracle Cloud VM Setup

### 1.1 — Create Oracle Cloud Account

Go to cloud.oracle.com. Click "Start for free". Fill in details — use your
project Google account email. When it asks for home region, select
**India South (Hyderabad)** — `ap-hyderabad-1`. **This matches the current
project decision** (context.md §19 — confirmed correct in this source
document, unlike several other items below). You cannot change the home
region after account creation, so get this right before proceeding.

It will ask for a credit card for identity verification. It will not
charge the card for Always Free resources — just a $1 authorization check,
immediately reversed. Account creation takes 15–30 minutes.

### 1.2 — Create the VM Instance

Once logged into Oracle Cloud console:

1. Hamburger menu → **Compute** → **Instances** → **Create Instance**
2. **Name:** `siliconinduction-server`
3. **Placement:** leave default
4. **Image and shape:** Click **Edit**
   - **Change image** → **Ubuntu** → **Ubuntu 22.04** → Confirm
   - **Change shape** → **Ampere** (ARM) → **VM.Standard.A1.Flex**
   - **OCPUs: 4**, **Memory: 24 GB** (maximum Always Free allocation)
   - **Select shape**
5. **Networking:** leave defaults — a new VCN is created automatically
6. **Add SSH keys:** **Generate a key pair for me** → **Save private key**
   as `siliconinduction-key.pem`
7. **Boot volume:** leave defaults (50GB, included free)
8. **Create**

Takes 3–5 minutes to provision (PROVISIONING → RUNNING).

### 1.3 — Open Required Ports

**[CORRECTED — significant change from source]** The original source
document specified opening ports 80, 443, **and 3000-3001 to 0.0.0.0/0**,
with the 3000-3001 rule explicitly labeled "for development." That
development-only rule directly contradicts the project's current,
finalized security architecture: **zero inbound ports on the VM**, with
all traffic — including dashboard/API access during development — routed
through the Cloudflare Tunnel (see TAD.md Section 2, stated three times
as the explicit design rationale). Opening 3000-3001 to the entire
internet was never meant to be a permanent production rule, and should
not be carried into the current build.

**Current guidance: do not open ports 80, 443, or 3000-3001 at all.**
Cloudflare Tunnel requires zero inbound firewall rules — the tunnel is an
outbound-only connection initiated from inside the VM. If a developer
genuinely needs direct port access during local debugging (bypassing the
tunnel), that should be a temporary, explicitly-time-boxed Security List
rule scoped to the developer's own IP (not `0.0.0.0/0`), removed
immediately after — not a standing rule.

Note the VM's **Public IP address** from the instance details page — still
needed for SSH access even with the tunnel handling all HTTP(S) traffic.

### 1.4 — Connect to the VM

```bash
chmod 400 siliconinduction-key.pem
ssh -i siliconinduction-key.pem ubuntu@YOUR_VM_PUBLIC_IP
```

On Windows: PuTTY or Windows Terminal (convert `.pem` to `.ppk` via
PuTTYgen if using PuTTY).

### 1.5 — Initial Server Setup

```bash
# Update all packages
sudo apt update && sudo apt upgrade -y

# Install essential tools
sudo apt install -y curl wget git nano htop unzip ca-certificates \
  gnupg lsb-release apt-transport-https software-properties-common

# Set timezone to India
sudo timedatectl set-timezone Asia/Kolkata
timedatectl   # should show Asia/Kolkata (IST, +0530)

# Create application directories
mkdir -p /home/ubuntu/siliconinduction
mkdir -p /home/ubuntu/backups
mkdir -p /home/ubuntu/logs
```

### 1.6 — Install Docker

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

### 1.7 — Oracle VM Firewall (iptables)

**[CORRECTED]** The original source added iptables exceptions for ports
80, 443, 3000, 3001 — consistent with the Security List rules corrected
above. With the zero-inbound-ports/Cloudflare-Tunnel design, **no iptables
exceptions for HTTP(S) or app ports should be needed** — the tunnel
originates from inside the VM outbound, so inbound rules for 80/443/3000/
3001 aren't part of the current architecture. Verify Oracle's default
iptables rules don't need adjustment for SSH (port 22) — that should
already be allowed by default, since you connected via SSH in step 1.4.

---

## PHASE 2 — Cloudflare Setup

### 2.1 — Create Cloudflare Account and Add Domain

Go to cloudflare.com → sign up with the project Google account.

**Current status (per project owner, 2026-07-19):** `sitpune.edu.in` was a
placeholder/demo domain used in earlier planning. The institute will
provide the real domain shortly. **Do not provision against `sitpune.edu.in`
or any `.sitpune` domain** — it does not reflect the current institution
name (Silicon University, renamed from Silicon Institute of Technology in
2024) or the eventual real domain. Use `siliconinduction.in` as the
working placeholder until the institute provides the actual domain, and
update this document (and all Cloudflare Tunnel hostname configs) once
that's confirmed.

**If using institute domain (once provided):** the institute's IT
department adds a CNAME record pointing their chosen subdomain to your
Cloudflare tunnel address (from step 2.3), or adds you as DNS manager for
a specific subdomain.

**If using your own domain (fallback/independence option):** buy a `.in`
domain from Cloudflare Registrar (~₹850/year) — Cloudflare becomes DNS
manager automatically.

### 2.2 — Add Domain to Cloudflare

1. **Add a Site** → enter domain → **Free plan**
2. Cloudflare shows two nameserver addresses
3. Update nameservers at your domain registrar
4. Wait 10–30 minutes for propagation

### 2.3 — Set Up Cloudflare Zero Trust Tunnel

1. Cloudflare dashboard → **Zero Trust**
2. First time: set team name → `siliconinduction`
3. **Networks** → **Tunnels** → **Create a tunnel**
4. Select **Cloudflared** → **Next**
5. **Tunnel name:** `siliconinduction-tunnel` → **Save tunnel**
6. Copy the tunnel token (after `--token`) → save as `CLOUDFLARE_TUNNEL_TOKEN`
   in your `.env` file
7. **Next** (run the install command via Docker Compose, not manually)

Configure public hostnames — **[CORRECTED]** the original source lists 3
hostnames (api, dashboard, admin) both pointing dashboard/admin at the
same `dashboard:3001` service. Per the current architecture (TAD.md
Section 2), there are 4 domains, and CMS has its own:

**Hostname 1 — API:** Subdomain `api` → Service `HTTP` → URL `api:3000`
**Hostname 2 — Dashboard:** Subdomain `dashboard` → Service `HTTP` → URL `dashboard:80` (or whatever port the React/Vite static build's nginx serves internally — confirm at Session 9 build time)
**Hostname 3 — Admin:** Subdomain `admin` → Service `HTTP` → URL `dashboard:80` (same static build, different subdomain — confirmed correct pattern from source)
**Hostname 4 — CMS [ADDED — missing from original source]:** Subdomain `cms` → Service `HTTP` → URL `strapi:1337`

Resulting URLs:
- `https://api.siliconinduction.in` → Bun backend
- `https://dashboard.siliconinduction.in` → Faculty Incharge & Advisor Dashboard
- `https://admin.siliconinduction.in` → Admin Dashboard (staff-only, ADR-015)
- `https://cms.siliconinduction.in` → Strapi admin panel

### 2.4 — Cloudflare SSL Settings

SSL/TLS → Overview → encryption mode: **Full (strict)**.

---

## PHASE 3+ — Docker Compose, Dockerfiles, Database Init

**[MAJOR CORRECTION — see below before using any of the original source's
Docker Compose/Dockerfile content]**

The original source document's Docker Compose file and service list are
**substantially out of date** relative to the current architecture:

| Aspect | Original source said | Current, correct state |
|---|---|---|
| Valkey version | `valkey/valkey:8-alpine` | **9-alpine** (ADR-004, named decision) |
| Dashboard framework | Full Next.js Dockerfile, `NEXT_PUBLIC_API_URL` env vars | **React (Vite)** — confirmed by project owner 2026-07-19. See note below. |
| JWT expiry | `JWT_EXPIRES_IN: 24h` | **15min access / 7-day refresh**, rotated on every use |
| Valkey key naming | Unprefixed (`role:{uid}`, `nonce:{sid}:{nonce}`) | **Namespaced** (`auth:role:{uid}`, `attendx:nonce:{sid}:{nonce}`) — see context.md §11 |
| Services present | postgres, pgbouncer, valkey, backend, dashboard, cloudflare-tunnel (6 total) | Adds **strapi**, **nginx**, **prometheus/grafana/loki** — see TAD.md Section 2 for the current full list |
| AI model | `gemini-1.5-flash` | **gemini-3.5-flash** (1.5 is fully shut down) — see context.md §20 |
| Table/schema references in AI service code | `user_profiles`, `induction_modules`, `locations`, `module_progress` | These tables were **dropped in schema v4.0**. Current equivalents: `users`+`students`/`teachers` split, Strapi-owned content (not `induction_modules`), `campus_*` tables (not `locations`), `content_progress` (not `module_progress`) |
| Institution name (AI system prompt) | "Silicon Institute of Technology" | **Silicon University** (renamed 2024) |

**Note on the dashboard framework correction:** this document's original
source had a full, detailed Next.js Dockerfile — and separately, the PRD
itself had been internally inconsistent for some time, mixing "React
(Vite)" (7 mentions) and "Next.js" (5 mentions) to describe the same
dashboards, predating this session's involvement. The project owner
confirmed 2026-07-19: **React (Vite) is correct.** The PRD's remaining 5
Next.js mentions (§4, §5.11, §5.12, §9, §10) have been corrected in
PRD v1.7. This document's Next.js Dockerfile content above reflects the
same earlier, superseded plan and should not be used — build the actual
dashboard Dockerfile from a Vite-based setup at Session 9, using TAD.md
Section 2's service list as the reference.

**Given the scale of drift, the actual Docker Compose file, Dockerfiles,
and `init.sql` should be rebuilt fresh at Session 9** using TAD.md
Section 2 (the current, corrected service list) as the base, cross-checked
against this document's still-valid *operational* content (account setup,
VM provisioning steps, Cloudflare tunnel hostname pattern) — not copied
from the original source's Docker Compose/Dockerfile blocks, which encode
too many since-superseded decisions to safely reuse verbatim.

---

## Cross-references

- Current, correct infrastructure architecture: `TAD.md` Section 2
- Current Valkey key namespace registry: `context.md` §11, `_TRACKER.md`
- Current AI model: `context.md` §20
- Current institution name/domain status: `context.md` §19, this document's Phase 2.1
- Dashboard framework decision (React/Vite, confirmed 2026-07-19,
  resolving a pre-existing PRD inconsistency): `SiliconInduction_PRD_v1_7.md`
  version header, `context.md` §2 ("Why React (Vite) not Next.js")
