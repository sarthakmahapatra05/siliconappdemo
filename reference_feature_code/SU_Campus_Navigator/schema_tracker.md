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

> **Node types are no longer an ENUM.** The admin UI can add, edit and delete
> node types at runtime (Admin → Node Types), so the set is data, not schema.
> An ENUM would need a migration per type an admin invents. See
> `campus_node_types` in Section 2 — it is created before `campus_nodes`,
> which references it.

```sql
-- Floor asset storage type ENUM
CREATE TYPE campus_floor_storage_type AS ENUM (
  'file',           -- SVG written to maps/ folder (or served from CDN/Strapi)
  'file-pending',   -- SVG downloaded, not yet moved to correct location
  'legacy-svg'      -- raw SVG text stored in DB (deprecated — migrate to file)
);
```

---

## Section 2 — Campus graph tables (new tables, no AttendX conflict)

These tables have no equivalent in AttendX v3.7. Create all of them.

### Table: `campus_node_types`

The node type registry. Mirrors `NODE_TYPE_DEFAULTS` in `js/data.js` plus
whatever the admin has added; the frontend stores its edits in the
`su-camp-nav-node-types-v1` localStorage key and layers them over the shipped
defaults, so this table is the server-side equivalent of that merged result.

Create this **before** `campus_nodes` — that table's `type` column is an FK
into it.

`connector` and `floor_transition` are behaviour, not decoration: a connector
is routing scaffolding that is hidden in Graph view and excluded from the
From/To destination lists, and a floor transition additionally carries
`floor_from` / `floor_to` and can be a floor node's stairwell. `is_locked`
marks the three types the routing code branches on by id — they can be
restyled but never deleted.

```sql
CREATE TABLE campus_node_types (
  id                TEXT        NOT NULL,      -- 'academic', 'stairwell', 'lab'…
  label             TEXT        NOT NULL,      -- display name: 'Academic', 'Path node'
  color             TEXT        NOT NULL       -- '#rrggbb', validated: reaches an SVG fill
                      CHECK (color ~* '^#[0-9a-f]{6}$'),
  preference        FLOAT       NOT NULL DEFAULT 0.8
                      CHECK (preference >= 0.1 AND preference <= 6.0),
  connector         BOOL        NOT NULL DEFAULT false,
  floor_transition  BOOL        NOT NULL DEFAULT false,
  show_in_legend    BOOL        NOT NULL DEFAULT false,
  is_builtin        BOOL        NOT NULL DEFAULT false,   -- ships in data.js
  is_locked         BOOL        NOT NULL DEFAULT false,   -- routing depends on it
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

  PRIMARY KEY (id),
  -- Matches normalizeNodeTypeId() in js/admin.js
  CONSTRAINT campus_node_types_id_shape CHECK (id ~ '^[a-z0-9_]{1,24}$'),
  -- A floor transition is a connector by definition (normalizeNodeTypeSpec forces it)
  CONSTRAINT campus_node_types_transition_is_connector
    CHECK (NOT floor_transition OR connector)
);

-- updated_at trigger: run this line after campus_updated_at_trigger() is
-- created in the campus_nodes block below.
--   CREATE TRIGGER campus_node_types_updated_at BEFORE UPDATE ON campus_node_types
--     FOR EACH ROW EXECUTE FUNCTION campus_updated_at_trigger();

-- Shipped defaults. 'path' is a legacy alias for 'intermediate' — normalise on
-- import, do not insert it as a type.
INSERT INTO campus_node_types
  (id, label, color, preference, connector, floor_transition, show_in_legend, is_builtin, is_locked)
VALUES
  ('academic',     'Academic',  '#8e44ad', 1.00, false, false, true,  true, false),
  ('hostel',       'Hostel',    '#f39c12', 0.95, false, false, true,  true, false),
  ('sports',       'Sports',    '#27ae60', 0.90, false, false, true,  true, false),
  ('food',         'Food',      '#ff7a3d', 0.88, false, false, true,  true, false),
  ('gate',         'Gate',      '#4fc3f7', 0.85, false, false, true,  true, false),
  ('parking',      'Parking',   '#9aa6ad', 0.80, false, false, false, true, false),
  ('garden',       'Garden',    '#16a085', 0.80, false, false, false, true, false),
  ('club',         'Club',      '#d96dff', 0.80, false, false, false, true, false),
  ('stage',        'Stage',     '#e74c3c', 0.80, false, false, false, true, false),
  ('intermediate', 'Path node', '#607d8b', 0.65, true,  false, true,  true, true),
  ('stairwell',    'Stairwell', '#e0c040', 0.70, true,  true,  true,  true, true),
  ('elevator',     'Elevator',  '#40c8e0', 0.60, true,  true,  true,  true, true);
```

> **Deleting a type is a two-step operation.** The FK below is
> `ON DELETE RESTRICT` on purpose: dropping a type still referenced by nodes
> would leave rows the frontend's `normalizeType()` rejects, and it silently
> demotes those to `intermediate` — the campus graph loses information with no
> error anywhere. Reassign the affected nodes first, then delete the type, in
> one transaction. This is what the admin panel's "Reassign to" step does.

### Table: `campus_nodes`

Core node table. Every building, gate, intermediate path node, stairwell,
elevator on the campus map is a row here.

**Important:** `parent_building` applies to ALL node types — not just
stairwell/elevator. Any node can be a "building entry node" that opens
the building's floor overlay when tapped.

> **Import hazard — deduplicate by primary key before insert.**
> The Navigator's XLSX importer keeps the **first** row for a repeated id and
> reports the count in its toast (`parseTsv()` / `parseFloorNodeTsv()`), because
> `nodeMap` is keyed by id and a later row would otherwise shadow an earlier one
> into a ghost — present in memory, invisible to every lookup. A SQL loader has
> no such tolerance: `PRIMARY KEY (id)` aborts the whole transaction on the
> duplicate. Dedupe with the same keep-first rule before insert, or use
> `INSERT … ON CONFLICT (id) DO NOTHING` and report the skipped count.
> For floor nodes the key is `(building, floor, label)` — the same label on two
> different floors is legitimate and must not be collapsed.
>
> **Import hazard — blank coordinates must become NULL, not 0.**
> `x`/`y` are nullable precisely so "not placed yet" is representable, and
> `placed` is generated from that. The shipped `DEFAULT_TSV` carries **no**
> coordinates at all, and XLSX exports leave the cells empty for unplaced nodes.
> A loader that coerces those cells numerically will turn every one into `0`
> — `Number('')` is `0`, and it is finite — silently marking all 94 seed nodes
> as *placed at the origin*. Coerce empty/whitespace to NULL explicitly.
> This was a live bug in `parseTsv()`; see the same note in README's
> Data Persistence section.

```sql
CREATE TABLE campus_nodes (
  id                  TEXT                NOT NULL,
  type                TEXT                NOT NULL DEFAULT 'intermediate'
                        REFERENCES campus_node_types(id)
                        ON UPDATE CASCADE ON DELETE RESTRICT,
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

### Table: `campus_buildings`

A building is a first-class row, not an attribute of a node. Mirrors the
`BUILDINGS` registry in `js/data.js`; the client keeps local edits in
`localStorage['su-camp-nav-floor-registry-v1']`.

Campus nodes point at a building through `campus_nodes.parent_building`;
tapping any of them opens that building's floor overlay.

```sql
CREATE TABLE campus_buildings (
  id              TEXT          PRIMARY KEY,
  -- e.g. 'Academic Block', 'North Block'
  default_floor   TEXT          NULL,
  -- floor to land on when the overlay opens, e.g. 'GF'
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now()
);
```

---

### Table: `campus_floors`

One row per building per floor. `sort_order` is the tab order — do NOT sort
floor names alphabetically, that yields `1F, 2F, … BASEMENT, GF`.

`view_w` / `view_h` are the floor's own SVG user space, which is
`1024 * (number of wings)` by `768`. Floor node `svg_x`/`svg_y` are expressed
in it, so it must be stored rather than assumed.

```sql
CREATE TABLE campus_floors (
  building        TEXT          NOT NULL
                    REFERENCES campus_buildings(id) ON DELETE CASCADE,
  floor           TEXT          NOT NULL,
  -- e.g. 'GF', '1F', 'BASEMENT'
  sort_order      INT           NOT NULL,
  view_w          INT           NOT NULL DEFAULT 1024,
  view_h          INT           NOT NULL DEFAULT 768,

  PRIMARY KEY (building, floor)
);

CREATE INDEX idx_campus_floors_order ON campus_floors (building, sort_order);
```

---

### Table: `campus_floor_assets`

Floor plan SVG file references. **One row per wing**, not per floor: a floor
may be drawn from several SVGs laid out left to right in one coordinate space.
Every North Block floor is two files — Lab Block wing, then Academic wing.

`wing_index` gives the draw order. It does **not** give the x offset: wings are
normalised, not tiled on a fixed pitch.

The CAD exporter centred whatever it had on each sheet, so the drawings sit at
different offsets and heights inside their own `1024×768` pages. Laying the raw
sheets edge to edge left the wings' top and bottom borders visibly out of line.
Instead each wing is scaled so its **measured content box** fills a common
height (`FLOOR_WING_H`, 768), then placed left to right with `FLOOR_WING_GAP`
(48) between:

- normalising on **height** is what aligns the borders;
- preserving each wing's **aspect ratio** is what avoids stretching the drawing,
  so wings end up different widths and a floor's total width varies
  (North Block GF–3F are 2471, 2618, 2651, 2576 — not 2048).

`content_box_*` below records that measured box. It is a property of the SVG
file, not of the floor, and is recomputed by measuring the drawing extents
(ignoring `<defs>`, which holds a full-sheet clip rect that would swamp them).
The client ships these as `FLOOR_PLAN_CONTENT_BOXES` in `js/data.js`; a server
that renders or lays out plans needs the same numbers. Leave them NULL to fall
back to the whole sheet.

In production `svg_text` should never be populated — use `file_path` pointing
at a file on disk or a Strapi media URL.

Client note: every plan currently in `maps/` declares `id="clipId0"`, so wings
must have their ids namespaced before two of them share a document, or the
second wing resolves the first wing's clip path and disappears.

```sql
CREATE TABLE campus_floor_assets (
  building        TEXT                        NOT NULL,
  floor           TEXT                        NOT NULL,
  wing_index      INT                         NOT NULL DEFAULT 0,
  -- 0-based draw order, left to right. NOT an x offset: see the note above —
  -- wing width is derived from its content box, so the pitch is not fixed.
  wing_name       TEXT                        NULL,
  -- shown in the floor subtitle, e.g. 'Academic', 'Lab Block'
  -- Measured drawing extents within this SVG's own viewport, used to crop and
  -- scale the wing so its borders line up with its neighbours. NULL = use the
  -- whole sheet. Recomputable from the file at any time.
  content_box_x   FLOAT                       NULL,
  content_box_y   FLOAT                       NULL,
  content_box_w   FLOAT                       NULL,
  content_box_h   FLOAT                       NULL,
  storage_type    campus_floor_storage_type   NOT NULL DEFAULT 'file',
  file_name       TEXT                        NULL,
  -- filename within maps/ dir, e.g. 'LAB-BLOCK-GF.svg'
  file_path       TEXT                        NULL,
  -- relative or absolute URL, e.g. 'maps/LAB-BLOCK-GF.svg' or Strapi CDN URL
  svg_text        TEXT                        NULL,
  -- DEPRECATED: only for legacy-svg storage_type
  original_name   TEXT                        NULL,
  uploaded_at     TIMESTAMPTZ                 NOT NULL DEFAULT now(),

  PRIMARY KEY (building, floor, wing_index),
  FOREIGN KEY (building, floor)
    REFERENCES campus_floors (building, floor) ON DELETE CASCADE,
  CONSTRAINT campus_floor_assets_file_or_text
    CHECK (
      (storage_type = 'legacy-svg' AND svg_text IS NOT NULL) OR
      (storage_type IN ('file', 'file-pending') AND file_path IS NOT NULL) OR
      storage_type = 'file-pending'
    ),
  -- A partial content box is worse than none: a NULL width would silently
  -- collapse the wing's slot. All four together, or all four NULL.
  CONSTRAINT campus_floor_assets_content_box_complete
    CHECK (
      num_nonnulls(content_box_x, content_box_y, content_box_w, content_box_h) IN (0, 4)
    ),
  CONSTRAINT campus_floor_assets_content_box_positive
    CHECK (
      content_box_w IS NULL OR (content_box_w > 0 AND content_box_h > 0)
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
`entry_node` is the campus node that opens onto this floor node — a door,
gate, entrance, or a stairwell/elevator. It is what bridges the campus graph
and a floor graph; `entry_seconds` overrides the 15 s default walk time. The
older `stairwell_node` column is retired (see the migration in the table below).

```sql
CREATE TABLE campus_floor_nodes (
  id              TEXT                NOT NULL,
  -- format: "{building} / {floor} / {label}" e.g. "ECE Building 1 / 2F / Room 204"
  building        TEXT                NOT NULL
                    REFERENCES campus_nodes(id) ON DELETE CASCADE,
  floor           TEXT                NOT NULL,
  label           TEXT                NOT NULL,
  type            TEXT                NOT NULL DEFAULT 'academic'
                    REFERENCES campus_node_types(id)
                    ON UPDATE CASCADE ON DELETE RESTRICT,
  svg_x           FLOAT               NULL,
  svg_y           FLOAT               NULL,
  placed          BOOL                NOT NULL GENERATED ALWAYS AS
                    (svg_x IS NOT NULL AND svg_y IS NOT NULL) STORED,
  is_accessible   BOOL                NOT NULL DEFAULT true,
  preference      FLOAT               NOT NULL DEFAULT 0.8
                    CHECK (preference >= 0.1 AND preference <= 6.0),
  -- stairwell_node is retired. It pointed at a campus stairwell/elevator and was
  -- a special case of entry_node below, once cross-floor edges could join two
  -- floors directly. If the column already exists, migrate it:
  --   UPDATE campus_floor_nodes SET entry_node = stairwell_node, entry_seconds = 30
  --    WHERE stairwell_node IS NOT NULL AND entry_node IS NULL;
  --   ALTER TABLE campus_floor_nodes DROP COLUMN stairwell_node;
  entry_node      TEXT                NULL
                    REFERENCES campus_nodes(id) ON DELETE SET NULL,
  entry_seconds   FLOAT               NULL
                    CHECK (entry_seconds IS NULL OR
                           (entry_seconds >= 1 AND entry_seconds <= 999)),
  -- Direct campus link: ANY campus node opening onto this floor node — a door,
  -- gate or entrance. It applies no floor test, because a doorway joins exactly
  -- one campus node to one floor node. It also absorbs the retired
  -- stairwell_node: a stairwell is just another campus node to link to.
  -- entry_seconds NULL = FLOOR_ENTRY_SECONDS_DEFAULT (15 s).
  created_at      TIMESTAMPTZ         NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ         NOT NULL DEFAULT now(),

  PRIMARY KEY (id),
  UNIQUE (building, floor, label),
  -- entry_seconds is meaningless without a link, and the client drops it when
  -- the link is cleared. Keep the two in step here too.
  CONSTRAINT campus_floor_nodes_entry_seconds_needs_node
    CHECK (entry_seconds IS NULL OR entry_node IS NOT NULL)
);

CREATE INDEX idx_campus_floor_nodes_building        ON campus_floor_nodes (building);
CREATE INDEX idx_campus_floor_nodes_building_floor  ON campus_floor_nodes (building, floor);
CREATE INDEX idx_campus_floor_nodes_entry           ON campus_floor_nodes (entry_node)
  WHERE entry_node IS NOT NULL;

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

Bend point geometry for floor edges — authored in the floor overlay's
**Floor Path Shape** editor, so an edge follows the corridor instead of
cutting through walls.

`bends` is an ordered JSONB array of `{x: float, y: float}` objects in the
floor plan's own SVG user space — the same space as `campus_floor_nodes.svg_x`
/ `svg_y`, so a bend and a node at the same coordinates land on the same spot.

`edge_key` is the **canonical** `floorEdgeKey(a, b)` (node ids sorted, joined
by `||`), so both directions of an edge share one shape row. Readers traversing
the edge in non-canonical order must reverse the array — see `floorEdgePoints()`
in render.js.

> **Migration note.** The app re-keys these rows when a floor node is renamed
> and deletes them when an edge or endpoint goes away (`rekeyFloorEdgeMaps()` /
> `pruneFloorEdgeMaps()` in admin.js). In SQL that is what the `ON DELETE
> CASCADE` below buys you for deletion; **renames still need handling** — either
> update `edge_key` in the same transaction as the node rename, or give floor
> nodes a surrogate key so the shape key never embeds a mutable label.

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
| `campus_floor_nodes` | `rooms` (if exists) | **Check first.** If AttendX tracks room bookings, `campus_floor_nodes` may partially overlap. Add `svg_x`, `svg_y`, `entry_node`, `entry_seconds`, `placed` columns to the existing table if so. |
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
CREATE TYPE campus_floor_storage_type AS ENUM ( ... ); -- from Section 1

-- Step 3: Create the node type registry + seed it. Node types are a table, not
-- an ENUM: the admin panel adds and deletes them at runtime.
CREATE TABLE campus_node_types ( ... );                -- from Section 2
INSERT INTO campus_node_types ( ... );                 -- 12 shipped defaults

-- Step 4: Create campus_nodes (FK → campus_node_types, plus self-ref)
CREATE TABLE campus_nodes ( ... );                     -- from Section 2
ALTER TABLE campus_nodes ADD CONSTRAINT ... ;          -- self-ref FK

-- Step 5: Create tables that FK → campus_nodes
CREATE TABLE campus_edges ( ... );
CREATE TABLE campus_edge_shapes ( ... );
CREATE TABLE campus_edge_preferences ( ... );
CREATE TABLE campus_locked_routes ( ... );
CREATE TABLE campus_floor_permissions ( ... );
CREATE TABLE campus_floor_nodes ( ... );               -- FKs: campus_nodes × 2

-- Step 5b: Buildings, then their floors, then each floor's wings
CREATE TABLE campus_buildings ( ... );
CREATE TABLE campus_floors ( ... );                    -- FK → campus_buildings
CREATE TABLE campus_floor_assets ( ... );              -- FK → campus_floors

-- Step 6: Create tables that FK → campus_floor_nodes
CREATE TABLE campus_floor_edges ( ... );
CREATE TABLE campus_floor_edge_costs ( ... );
CREATE TABLE campus_floor_edge_shapes ( ... );

-- Step 7: Create session table (no FK to campus tables)
CREATE TABLE campus_resume_nav ( ... );

-- Step 8: Create all indexes and triggers
-- (included inline in each CREATE TABLE above — already handled)

-- Step 9: Seed data
-- Import from the Navigator's XLSX export (Sheet 1 = campus nodes, Sheet 2 = floor nodes)
-- Or use the Project JSON export → POST /api/campus/nodes bulk endpoint

-- Step 10: Verify
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public' AND table_name LIKE 'campus_%'
ORDER BY table_name;
-- Expected: 13 tables (12 + campus_node_types)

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
| `campus_floor_nodes` | `entry_node`, `entry_seconds` | TEXT (FK), FLOAT | Direct campus link from ANY campus node — the doorway case, with its own walk time |
| `campus_floor_nodes` | `preference` | FLOAT | Routing weight, same scale as campus nodes |
| `campus_floor_edges` | `travel_seconds` | FLOAT | Fixed-cost floor routing. An edge whose two nodes are on different floors of the same building is a cross-floor link (open staircase or ramp) and defaults to 30 s instead of 10 s |
| `campus_floor_edge_shapes` | `bends` | JSONB | Corridor-following floor path geometry |
| `campus_floor_assets` | `content_box_x/y/w/h` | FLOAT | Wing crop + scale, so composite wings align |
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
| `campus_floor_edge_shapes.edge_key` embeds the node ids | Renaming a floor node orphans its bends unless the key is rewritten in the same transaction | Same fix as `campus_nodes.id` above — surrogate keys. The client already re-keys on rename (`rekeyFloorEdgeMaps()`); a SQL backend must do the equivalent |
| `campus_floor_assets.content_box_*` is measured from the SVG, not authored | Replacing a plan file with a different crop silently misaligns that wing until the box is recomputed | Recompute on upload, or store a file hash alongside and recompute when it changes |
