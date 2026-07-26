# SU Campus Navigator — Database Migration Document

Handoff document for Arunanshu / Sarthak.
Run the statements in this file **top-to-bottom** against the existing
SiliconInduction / AttendX v3.7 PostgreSQL database.

This document is the single source of truth for all DB changes required
to support the Campus Navigator feature set.

---

## Pre-flight checklist

Before running any migration:

- [ ] Backup the AttendX v3.7 database
- [ ] Confirm PostgreSQL version ≥ 14 (required for `GENERATED ALWAYS AS` computed columns)
- [ ] Confirm the `uuid-ossp` extension is installed: `CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`
- [ ] Run in a transaction: wrap everything in `BEGIN; ... COMMIT;` for rollback safety
- [ ] Test on staging before production

---

## Section 1 — ENUM types

Create these first. They are referenced by table definitions below.

```sql
-- Node type ENUM
-- 'path' is a legacy alias for 'intermediate' — normalise on import, do not add here
CREATE TYPE campus_node_type AS ENUM (
  'academic',
  'hostel',
  'sports',
  'food',
  'gate',
  'parking',
  'garden',
  'club',
  'stage',
  'intermediate',
  'stairwell',
  'elevator'
);

-- Floor asset storage type ENUM
CREATE TYPE campus_floor_storage_type AS ENUM (
  'file',           -- SVG written to map/ folder (or served from CDN/Strapi)
  'file-pending',   -- SVG downloaded, not yet moved to correct location
  'legacy-svg'      -- raw SVG text stored in DB (deprecated — migrate to file)
);
```

---

## Section 2 — Campus graph tables (new tables, no AttendX conflict)

These tables have no equivalent in AttendX v3.7. Create all of them.

### Table: `campus_nodes`

Core node table. Every building, gate, intermediate path node, stairwell,
elevator on the campus map is a row here.

**Important:** `parent_building` applies to ALL node types — not just
stairwell/elevator. Any node can be a "building entry node" that opens
the building's floor overlay when tapped.

```sql
CREATE TABLE campus_nodes (
  id                  TEXT                NOT NULL,
  type                campus_node_type    NOT NULL DEFAULT 'intermediate',
  x                   FLOAT               NULL,         -- campus map coordinate (0–800). NULL = unplaced
  y                   FLOAT               NULL,         -- campus map coordinate (0–600). NULL = unplaced
  placed              BOOL                NOT NULL GENERATED ALWAYS AS
                        (x IS NOT NULL AND y IS NOT NULL) STORED,
  preference          FLOAT               NOT NULL DEFAULT 0.8
                        CHECK (preference >= 0.1 AND preference <= 6.0),
  preference_locked   BOOL                NOT NULL DEFAULT false,
  preference_floor    FLOAT               NULL
                        CHECK (preference_floor IS NULL OR
                               (preference_floor >= 0.1 AND preference_floor <= 6.0)),
  is_accessible       BOOL                NOT NULL DEFAULT true,
  -- Floor transition metadata (floor_from/floor_to: stairwell/elevator only)
  floor_from          TEXT                NULL,         -- e.g. 'GF', '1F'
  floor_to            TEXT                NULL,         -- e.g. '1F', '2F'
  -- Building entry link: applies to ALL node types
  -- Any node with parent_building set opens that building's floor overlay when tapped
  parent_building     TEXT                NULL,         -- FK → campus_nodes.id (self-ref, deferred)
  created_at          TIMESTAMPTZ         NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ         NOT NULL DEFAULT now(),

  PRIMARY KEY (id),
  CONSTRAINT campus_nodes_preference_floor_check
    CHECK (preference_floor IS NULL OR preference_floor <= preference)
);

-- Self-referencing FK on parent_building (deferred — add after table creation)
ALTER TABLE campus_nodes
  ADD CONSTRAINT campus_nodes_parent_building_fk
  FOREIGN KEY (parent_building) REFERENCES campus_nodes(id)
  ON DELETE SET NULL
  DEFERRABLE INITIALLY DEFERRED;

-- Auto-update updated_at on every row change
CREATE OR REPLACE FUNCTION campus_updated_at_trigger()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE TRIGGER campus_nodes_updated_at
  BEFORE UPDATE ON campus_nodes
  FOR EACH ROW EXECUTE FUNCTION campus_updated_at_trigger();

-- Indexes
CREATE INDEX idx_campus_nodes_type            ON campus_nodes (type);
CREATE INDEX idx_campus_nodes_parent_building ON campus_nodes (parent_building)
  WHERE parent_building IS NOT NULL;
CREATE INDEX idx_campus_nodes_placed          ON campus_nodes (placed)
  WHERE placed = true;
```

---

### Table: `campus_edges`

Undirected edges between campus nodes. `node_a` is always the
lexicographically smaller node ID (enforced by CHECK constraint and by
`edgeKey()` in the JS engine).

```sql
CREATE TABLE campus_edges (
  node_a  TEXT  NOT NULL REFERENCES campus_nodes(id) ON DELETE CASCADE,
  node_b  TEXT  NOT NULL REFERENCES campus_nodes(id) ON DELETE CASCADE,

  PRIMARY KEY (node_a, node_b),
  CONSTRAINT campus_edges_canonical_order CHECK (node_a < node_b),
  CONSTRAINT campus_edges_no_self_loop    CHECK (node_a <> node_b)
);

CREATE INDEX idx_campus_edges_node_b ON campus_edges (node_b);
```

---

### Table: `campus_edge_shapes`

Custom bend points for the SVG path drawn between two nodes.
`bends` is an ordered JSONB array of `{x: float, y: float}` objects
in canonical (node_a → node_b) direction.

```sql
CREATE TABLE campus_edge_shapes (
  edge_key    TEXT    NOT NULL PRIMARY KEY,
  -- format: "node_a||node_b" (canonical, node_a < node_b)
  bends       JSONB   NOT NULL DEFAULT '[]'::jsonb,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER campus_edge_shapes_updated_at
  BEFORE UPDATE ON campus_edge_shapes
  FOR EACH ROW EXECUTE FUNCTION campus_updated_at_trigger();
```

---

### Table: `campus_edge_preferences`

Per-edge routing weight overrides. Rows with `preference = 1.0` and
no `preference_floor` are neutral — can be omitted.
The optimizer (`optimizeLockedRouteConstraints` in route.js) modifies
these values to satisfy locked route constraints.

```sql
CREATE TABLE campus_edge_preferences (
  edge_key          TEXT    NOT NULL PRIMARY KEY,
  -- format: "node_a||node_b" (canonical)
  preference        FLOAT   NOT NULL DEFAULT 1.0
                      CHECK (preference >= 0.1 AND preference <= 9.0),
  preference_floor  FLOAT   NULL
                      CHECK (preference_floor IS NULL OR
                             (preference_floor >= 0.1 AND preference_floor <= 9.0)),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT campus_edge_prefs_floor_check
    CHECK (preference_floor IS NULL OR preference_floor <= preference)
);

CREATE TRIGGER campus_edge_preferences_updated_at
  BEFORE UPDATE ON campus_edge_preferences
  FOR EACH ROW EXECUTE FUNCTION campus_updated_at_trigger();
```

---

### Table: `campus_locked_routes`

Locked route constraints produced by the route optimizer.
`path` is a JSONB array of `campus_nodes.id` strings forming the
desired route from `from_node` to `to_node`.
One constraint per (from_node, to_node, accessible_only) triple.

```sql
CREATE TABLE campus_locked_routes (
  id               TEXT    NOT NULL PRIMARY KEY,
  -- format: "from_node||to_node||a11y" or "from_node||to_node||all"
  from_node        TEXT    NOT NULL REFERENCES campus_nodes(id) ON DELETE CASCADE,
  to_node          TEXT    NOT NULL REFERENCES campus_nodes(id) ON DELETE CASCADE,
  accessible_only  BOOL    NOT NULL DEFAULT false,
  path             JSONB   NOT NULL,
  -- ordered array of campus_nodes.id strings
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT campus_locked_routes_unique
    UNIQUE (from_node, to_node, accessible_only)
);

CREATE INDEX idx_campus_locked_routes_from ON campus_locked_routes (from_node);
CREATE INDEX idx_campus_locked_routes_to   ON campus_locked_routes (to_node);

CREATE TRIGGER campus_locked_routes_updated_at
  BEFORE UPDATE ON campus_locked_routes
  FOR EACH ROW EXECUTE FUNCTION campus_updated_at_trigger();
```

---

### Table: `campus_floor_assets`

Floor plan SVG file references per building per floor.
In production, `svg_text` should never be populated — use `file_path`
pointing to a file on disk or a Strapi media URL.

```sql
CREATE TABLE campus_floor_assets (
  building        TEXT                        NOT NULL
                    REFERENCES campus_nodes(id) ON DELETE CASCADE,
  floor           TEXT                        NOT NULL,
  -- e.g. 'GF', '1F', '2F', 'B1'
  storage_type    campus_floor_storage_type   NOT NULL DEFAULT 'file',
  file_name       TEXT                        NULL,
  -- filename within map/ dir, e.g. 'ece-building-1-gf-abc123.svg'
  file_path       TEXT                        NULL,
  -- relative or absolute URL, e.g. 'map/filename.svg' or Strapi CDN URL
  svg_text        TEXT                        NULL,
  -- DEPRECATED: only for legacy-svg storage_type
  original_name   TEXT                        NULL,
  uploaded_at     TIMESTAMPTZ                 NOT NULL DEFAULT now(),

  PRIMARY KEY (building, floor),
  CONSTRAINT campus_floor_assets_file_or_text
    CHECK (
      (storage_type = 'legacy-svg' AND svg_text IS NOT NULL) OR
      (storage_type IN ('file', 'file-pending') AND file_path IS NOT NULL) OR
      storage_type = 'file-pending'
    )
);

CREATE INDEX idx_campus_floor_assets_building ON campus_floor_assets (building);
```

---

### Table: `campus_floor_permissions`

Per-building floor plan access control.
`public = true` means any guest can view the floor overlay.
`public = false` means only admin role can view it.

Future extension: add `allowed_roles TEXT[]` and `allowed_user_ids UUID[]`
columns when SiliconInduction per-student access control is needed.

```sql
CREATE TABLE campus_floor_permissions (
  building    TEXT    NOT NULL PRIMARY KEY
                REFERENCES campus_nodes(id) ON DELETE CASCADE,
  public      BOOL    NOT NULL DEFAULT false,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER campus_floor_permissions_updated_at
  BEFORE UPDATE ON campus_floor_permissions
  FOR EACH ROW EXECUTE FUNCTION campus_updated_at_trigger();
```

---

### Table: `campus_floor_nodes`

Room-level nodes placed within a building's floor plan SVG.
`svg_x`/`svg_y` are in the floor plan's own SVG viewport coordinate space.
`stairwell_node` is the campus-level stairwell/elevator node that
connects this floor to the campus graph (used by `buildUnifiedGraph()`
in engine.js to wire transition edges).

```sql
CREATE TABLE campus_floor_nodes (
  id              TEXT                NOT NULL,
  -- format: "{building} / {floor} / {label}" e.g. "ECE Building 1 / 2F / Room 204"
  building        TEXT                NOT NULL
                    REFERENCES campus_nodes(id) ON DELETE CASCADE,
  floor           TEXT                NOT NULL,
  label           TEXT                NOT NULL,
  type            campus_node_type    NOT NULL DEFAULT 'academic',
  svg_x           FLOAT               NULL,
  svg_y           FLOAT               NULL,
  placed          BOOL                NOT NULL GENERATED ALWAYS AS
                    (svg_x IS NOT NULL AND svg_y IS NOT NULL) STORED,
  is_accessible   BOOL                NOT NULL DEFAULT true,
  preference      FLOAT               NOT NULL DEFAULT 0.8
                    CHECK (preference >= 0.1 AND preference <= 6.0),
  stairwell_node  TEXT                NULL
                    REFERENCES campus_nodes(id) ON DELETE SET NULL,
  -- The campus stairwell/elevator that provides access to this floor node.
  -- NULL = interior room, reachable only via floor edges.
  created_at      TIMESTAMPTZ         NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ         NOT NULL DEFAULT now(),

  PRIMARY KEY (id),
  UNIQUE (building, floor, label)
);

CREATE INDEX idx_campus_floor_nodes_building        ON campus_floor_nodes (building);
CREATE INDEX idx_campus_floor_nodes_building_floor  ON campus_floor_nodes (building, floor);
CREATE INDEX idx_campus_floor_nodes_stairwell       ON campus_floor_nodes (stairwell_node)
  WHERE stairwell_node IS NOT NULL;

CREATE TRIGGER campus_floor_nodes_updated_at
  BEFORE UPDATE ON campus_floor_nodes
  FOR EACH ROW EXECUTE FUNCTION campus_updated_at_trigger();
```

---

### Table: `campus_floor_edges`

Undirected edges between floor nodes on the same building/floor.
`node_a` is always lexicographically smaller (same canonical ordering
as `campus_edges`).
`travel_seconds` is the cost to traverse this edge (Phase A-coord
Option C — per-edge override, default 10s).

```sql
CREATE TABLE campus_floor_edges (
  node_a          TEXT    NOT NULL REFERENCES campus_floor_nodes(id) ON DELETE CASCADE,
  node_b          TEXT    NOT NULL REFERENCES campus_floor_nodes(id) ON DELETE CASCADE,
  travel_seconds  FLOAT   NOT NULL DEFAULT 10.0
                    CHECK (travel_seconds >= 1 AND travel_seconds <= 999),

  PRIMARY KEY (node_a, node_b),
  CONSTRAINT campus_floor_edges_canonical_order CHECK (node_a < node_b),
  CONSTRAINT campus_floor_edges_no_self_loop    CHECK (node_a <> node_b)
);

CREATE INDEX idx_campus_floor_edges_node_b ON campus_floor_edges (node_b);
```

---

### Table: `campus_floor_edge_costs`

Per-edge travel time overrides for floor edges.
When a row exists here, `buildUnifiedGraph()` uses `travel_seconds`
from this table instead of the `campus_floor_edges.travel_seconds` default.

```sql
CREATE TABLE campus_floor_edge_costs (
  edge_key        TEXT    NOT NULL PRIMARY KEY,
  -- format: "node_a_id||node_b_id" (canonical, node_a < node_b)
  travel_seconds  FLOAT   NOT NULL
                    CHECK (travel_seconds >= 1 AND travel_seconds <= 999),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER campus_floor_edge_costs_updated_at
  BEFORE UPDATE ON campus_floor_edge_costs
  FOR EACH ROW EXECUTE FUNCTION campus_updated_at_trigger();
```

---

### Table: `campus_floor_edge_shapes`

Bend point geometry for floor edges.
Container defined now — the floor edge shape editor is deferred.
`bends` is an ordered JSONB array of `{x: float, y: float}` objects
in the floor SVG coordinate space.

```sql
CREATE TABLE campus_floor_edge_shapes (
  edge_key    TEXT    NOT NULL PRIMARY KEY,
  bends       JSONB   NOT NULL DEFAULT '[]'::jsonb,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER campus_floor_edge_shapes_updated_at
  BEFORE UPDATE ON campus_floor_edge_shapes
  FOR EACH ROW EXECUTE FUNCTION campus_updated_at_trigger();
```

---

### Table: `campus_resume_nav`

Per-user last navigation state. Enables the "Resume navigation?" banner
on next app load. Expires after 12 hours (enforced in JS + can be enforced
by a DB scheduled job).

```sql
CREATE TABLE campus_resume_nav (
  user_id         TEXT        NOT NULL PRIMARY KEY,
  -- SiliconInduction user ID (UUID or student ID string)
  from_node       TEXT        NOT NULL,
  -- campus_nodes.id or campus_floor_nodes.id
  to_node         TEXT        NOT NULL,
  accessible_only BOOL        NOT NULL DEFAULT false,
  last_step_id    TEXT        NULL,
  last_floor      TEXT        NULL,
  last_building   TEXT        NULL,
  saved_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at      TIMESTAMPTZ NOT NULL
                    GENERATED ALWAYS AS (saved_at + INTERVAL '12 hours') STORED
);

CREATE INDEX idx_campus_resume_nav_expires ON campus_resume_nav (expires_at);

-- Optional: scheduled cleanup of expired records
-- Run via pg_cron or equivalent:
-- DELETE FROM campus_resume_nav WHERE expires_at < now();
```

---

## Section 3 — Strapi content types (configure in Strapi admin)

These are NOT PostgreSQL tables you create manually. Configure them
in the Strapi Content-Type Builder UI. Strapi generates the tables
internally in its own database (separate from AttendX PostgreSQL).

### Content Type: `Announcement`

Phase 1 Strapi integration. Non-technical staff create/manage announcements
through Strapi admin. The Navigator app fetches active announcements
per-building and displays them as banners in the floor overlay.

**Fields to configure in Strapi Content-Type Builder:**

| Field name | Strapi type | Required | Notes |
|---|---|---|---|
| `title` | Short text | ✅ | e.g. "Stairwell B closed" |
| `body` | Long text | ✅ | Full announcement text |
| `building` | Short text | ✅ | Must match `campus_nodes.id` exactly |
| `floor` | Short text | ❌ | Optional — null means whole building |
| `active` | Boolean | ✅ | Default: false |
| `expires_at` | Datetime | ❌ | null = never expires |

**API endpoint the app calls:**
```
GET {STRAPI_BASE}/api/announcements
  ?filters[active][$eq]=true
  &filters[building][$eq]={building}
  &populate=*
```

**Strapi API token:** Use a read-only API token in the Navigator app.
Do NOT use per-user Strapi auth — SiliconInduction is the auth provider.

### Content Type: `CampusLocationMeta` (Phase 2 — future)

Optional enrichment layer. Does NOT replace `campus_nodes` routing data.
Add this after the first induction event when you know what
content institute staff actually want to manage.

| Field name | Strapi type | Notes |
|---|---|---|
| `node_id` | Short text (unique) | Must match `campus_nodes.id` exactly |
| `display_name` | Short text | Human-friendly full name |
| `description` | Rich text | Room/building description |
| `photo` | Media (single) | Building exterior photo |
| `department` | Short text | Owning department |
| `contact_email` | Email | Contact for the space |
| `announcements` | Relation (has many → Announcement) | Linked announcements |

---

## Section 4 — AttendX v3.7 schema alignment

Review this before running the migration to avoid duplicating tables
that already exist in AttendX.

| Campus Navigator table | AttendX v3.7 equivalent | Action |
|---|---|---|
| `campus_nodes` | `venue_locations` or `rooms` (if exists) | **Check first.** If AttendX has a venue table, consider whether campus nodes should extend it or stay separate. Routing-specific columns (x, y, preference, is_accessible) have no AttendX equivalent regardless. |
| `campus_edges` | None | **Create as new.** Navigation-only. |
| `campus_edge_shapes` | None | **Create as new.** Navigation-only. |
| `campus_edge_preferences` | None | **Create as new.** Navigation-only. |
| `campus_locked_routes` | None | **Create as new.** Navigation-only. |
| `campus_floor_assets` | `venue_floors` (if exists) | **Check first.** If AttendX has a floor table, add `file_path`, `storage_type`, `uploaded_at` columns to it rather than creating a duplicate. |
| `campus_floor_permissions` | `venue_permissions` (if exists) | **Check first.** Merge `public` flag into existing permission table if one exists. |
| `campus_floor_nodes` | `rooms` (if exists) | **Check first.** If AttendX tracks room bookings, `campus_floor_nodes` may partially overlap. Add `svg_x`, `svg_y`, `stairwell_node`, `placed` columns to the existing table if so. |
| `campus_floor_edges` | None | **Create as new.** Navigation-only. |
| `campus_floor_edge_costs` | None | **Create as new.** Navigation-only. |
| `campus_floor_edge_shapes` | None | **Create as new.** Navigation-only. |
| `campus_resume_nav` | None | **Create as new.** Per-user session state. |

---

## Section 5 — Migration sequence

Run in this exact order. Each step depends on the previous.

```sql
-- Step 0: Wrap in transaction
BEGIN;

-- Step 1: Create shared trigger function (used by all tables)
CREATE OR REPLACE FUNCTION campus_updated_at_trigger()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

-- Step 2: Create ENUM types
CREATE TYPE campus_node_type AS ENUM ( ... );          -- from Section 1
CREATE TYPE campus_floor_storage_type AS ENUM ( ... ); -- from Section 1

-- Step 3: Create campus_nodes (no FK dependencies except self-ref)
CREATE TABLE campus_nodes ( ... );                     -- from Section 2
ALTER TABLE campus_nodes ADD CONSTRAINT ... ;          -- self-ref FK

-- Step 4: Create tables that FK → campus_nodes
CREATE TABLE campus_edges ( ... );
CREATE TABLE campus_edge_shapes ( ... );
CREATE TABLE campus_edge_preferences ( ... );
CREATE TABLE campus_locked_routes ( ... );
CREATE TABLE campus_floor_assets ( ... );
CREATE TABLE campus_floor_permissions ( ... );
CREATE TABLE campus_floor_nodes ( ... );               -- FKs: campus_nodes × 2

-- Step 5: Create tables that FK → campus_floor_nodes
CREATE TABLE campus_floor_edges ( ... );
CREATE TABLE campus_floor_edge_costs ( ... );
CREATE TABLE campus_floor_edge_shapes ( ... );

-- Step 6: Create session table (no FK to campus tables)
CREATE TABLE campus_resume_nav ( ... );

-- Step 7: Create all indexes and triggers
-- (included inline in each CREATE TABLE above — already handled)

-- Step 8: Seed data
-- Import from the Navigator's XLSX export (Sheet 1 = campus nodes, Sheet 2 = floor nodes)
-- Or use the Project JSON export → POST /api/campus/nodes bulk endpoint

-- Step 9: Verify
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public' AND table_name LIKE 'campus_%'
ORDER BY table_name;
-- Expected: 12 tables

COMMIT;
```

---

## Section 6 — Fields summary (for quick reference)

All new columns added to this schema that do NOT exist in AttendX v3.7:

| Table | Column | Type | Why it's new |
|---|---|---|---|
| `campus_nodes` | `x`, `y`, `placed` | FLOAT, BOOL | Campus map coordinates |
| `campus_nodes` | `preference`, `preference_locked`, `preference_floor` | FLOAT, BOOL | Routing weight tuning |
| `campus_nodes` | `is_accessible` | BOOL | Accessibility routing |
| `campus_nodes` | `floor_from`, `floor_to` | TEXT | Stairwell/elevator span |
| `campus_nodes` | `parent_building` | TEXT (FK self) | Building-entry node link — ALL types |
| `campus_floor_nodes` | `svg_x`, `svg_y`, `placed` | FLOAT, BOOL | Floor SVG coordinates |
| `campus_floor_nodes` | `stairwell_node` | TEXT (FK) | Campus↔floor routing bridge |
| `campus_floor_edges` | `travel_seconds` | FLOAT | Fixed-cost floor routing |
| All tables | `created_at`, `updated_at` | TIMESTAMPTZ | Audit trail |

---

## Section 7 — Known limitations and future work

| Limitation | Impact | Future fix |
|---|---|---|
| `campus_nodes.id` is a human-readable TEXT PK | Renaming a node requires cascade update across 6 tables | Add a stable `uuid` PK and keep `name` as a separate unique column — breaking change, post-induction |
| `campus_floor_edge_costs.edge_key` is a TEXT key not a FK composite | No referential integrity between edge cost and floor edge | Add `edge_key` as a stored computed column on `campus_floor_edges` — post-induction |
| `campus_floor_permissions` has only `public` flag | No per-student or per-role access control | Add `allowed_roles TEXT[]`, `allowed_user_ids UUID[]` columns when SiliconInduction auth is wired |
| Floor SVG coordinates (`svg_x`/`svg_y`) are unitless | Walk-time estimates inside buildings are approximate | Phase A-coord calibration: add `metres_per_svg_unit FLOAT` to `campus_floor_assets` |
| `campus_resume_nav` has no FK to a users table | No enforcement that `user_id` matches a real SiliconInduction user | Add FK after confirming the SiliconInduction users table name |
