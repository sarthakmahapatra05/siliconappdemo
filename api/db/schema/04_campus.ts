import { pgTable, uuid, text, boolean, timestamp, doublePrecision, smallint, jsonb, unique, check, integer } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { nodeTypeEnum, edgeTypeEnum, campusStorageTypeEnum } from "./01_enums";
import { users } from "./02_auth";

export const campusNodes = pgTable("campus_nodes", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull().unique(),
  node_type: nodeTypeEnum("node_type").notNull(),
  is_accessible: boolean("is_accessible").notNull().default(true),
  building_ref: text("building_ref"),
  pos_x: doublePrecision("pos_x"),
  pos_y: doublePrecision("pos_y"),
  placed: boolean("placed").generatedAlwaysAs(sql`pos_x IS NOT NULL AND pos_y IS NOT NULL`),
  is_active: boolean("is_active").notNull().default(true),
  description: text("description"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const campusFloorAssets = pgTable("campus_floor_assets", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  building: text("building").notNull(),
  floor_number: smallint("floor_number").notNull(),
  storage_type: campusStorageTypeEnum("storage_type").notNull().default("file-pending"),
  file_path: text("file_path"),
  svg_width: doublePrecision("svg_width"),
  svg_height: doublePrecision("svg_height"),
  is_active: boolean("is_active").notNull().default(true),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqBuildingFloor: unique("uq_building_floor").on(t.building, t.floor_number)
}));

export const campusFloorNodes = pgTable("campus_floor_nodes", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  campus_node_id: uuid("campus_node_id").notNull().references(() => campusNodes.id, { onDelete: "cascade" }),
  floor_map_id: uuid("floor_map_id").notNull().references(() => campusFloorAssets.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  node_type: nodeTypeEnum("node_type").notNull(),
  is_accessible: boolean("is_accessible").notNull().default(true),
  pos_x: doublePrecision("pos_x"),
  pos_y: doublePrecision("pos_y"),
  placed: boolean("placed").generatedAlwaysAs(sql`pos_x IS NOT NULL AND pos_y IS NOT NULL`),
  is_active: boolean("is_active").notNull().default(true),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const campusEdges = pgTable("campus_edges", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  node_a: uuid("node_a").notNull().references(() => campusNodes.id, { onDelete: "cascade" }),
  node_b: uuid("node_b").notNull().references(() => campusNodes.id, { onDelete: "cascade" }),
  directions_a_to_b: text("directions_a_to_b").notNull(),
  directions_b_to_a: text("directions_b_to_a").notNull(),
  transition_type: edgeTypeEnum("transition_type").notNull().default("walking"),
  is_active: boolean("is_active").notNull().default(true),
  is_accessible: boolean("is_accessible").notNull().default(true),
}, (t) => ({
  canonicalOrdering: check("canonical_ordering", sql`${t.node_a}::text < ${t.node_b}::text`),
}));

export const campusFloorEdges = pgTable("campus_floor_edges", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  floor_node_a: uuid("floor_node_a").notNull().references(() => campusFloorNodes.id, { onDelete: "cascade" }),
  floor_node_b: uuid("floor_node_b").notNull().references(() => campusFloorNodes.id, { onDelete: "cascade" }),
  stairwell_node: uuid("stairwell_node").references(() => campusNodes.id, { onDelete: "set null" }),
  directions_a_to_b: text("directions_a_to_b").notNull(),
  directions_b_to_a: text("directions_b_to_a").notNull(),
  transition_type: edgeTypeEnum("transition_type").notNull().default("walking"),
  is_active: boolean("is_active").notNull().default(true),
  is_accessible: boolean("is_accessible").notNull().default(true),
});

export const campusEdgePreferences = pgTable("campus_edge_preferences", {
  edge_id: uuid("edge_id").primaryKey().references(() => campusEdges.id, { onDelete: "cascade" }),
  preference: doublePrecision("preference").notNull().default(1.0),
  preference_floor: doublePrecision("preference_floor").notNull().default(1.0),
  preference_locked: boolean("preference_locked").notNull().default(false),
});

export const campusFloorEdgeCosts = pgTable("campus_floor_edge_costs", {
  floor_edge_id: uuid("floor_edge_id").primaryKey().references(() => campusFloorEdges.id, { onDelete: "cascade" }),
  cost_override: doublePrecision("cost_override").notNull(),
});

export const campusEdgeShapes = pgTable("campus_edge_shapes", {
  edge_id: uuid("edge_id").primaryKey().references(() => campusEdges.id, { onDelete: "cascade" }),
  bend_points: jsonb("bend_points").notNull().default([]),
});

export const campusFloorEdgeShapes = pgTable("campus_floor_edge_shapes", {
  floor_edge_id: uuid("floor_edge_id").primaryKey().references(() => campusFloorEdges.id, { onDelete: "cascade" }),
  bend_points: jsonb("bend_points").notNull().default([]),
});

export const campusFloorPermissions = pgTable("campus_floor_permissions", {
  floor_map_id: uuid("floor_map_id").primaryKey().references(() => campusFloorAssets.id, { onDelete: "cascade" }),
  is_public: boolean("is_public").notNull().default(true),
});

export const campusLockedRoutes = pgTable("campus_locked_routes", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  path: jsonb("path").notNull(),
  is_accessible: boolean("is_accessible").notNull().default(true),
  created_by: uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const campusResumeNav = pgTable("campus_resume_nav", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  session_data: jsonb("session_data").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expires_at: timestamp("expires_at", { withTimezone: true }),
});

export const campusRouteOptimizations = pgTable("campus_route_optimizations", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  triggered_by: uuid("triggered_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  triggered_at: timestamp("triggered_at", { withTimezone: true }).notNull().defaultNow(),
  constraints_in: jsonb("constraints_in").notNull(),
  changes_made: integer("changes_made").notNull().default(0),
  notes: text("notes"),
});
