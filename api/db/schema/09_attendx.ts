import { pgTable, uuid, varchar, smallint, boolean, timestamp, text, integer, numeric, unique, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { sessionModeEnum, flushStatusEnum, disputeStatusEnum } from "./01_enums";
import { users, students, teachers } from "./02_auth";
import { events, attendance } from "./05_events";
import { facultyAdvisorGroups } from "./03_subroles";

export const attendxSessions = pgTable("attendx_sessions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  event_id: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
  faculty_id: uuid("faculty_id").notNull().references(() => teachers.user_id, { onDelete: "restrict" }),
  mode: sessionModeEnum("mode").notNull(),
  label: varchar("label").notNull(),
  qr_refresh_secs: smallint("qr_refresh_secs").notNull().default(10),
  window_minutes: smallint("window_minutes").notNull(),
  grace_secs: smallint("grace_secs").notNull().default(3),
  dispute_window_secs: smallint("dispute_window_secs").notNull().default(300),
  started_at: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  ended_at: timestamp("ended_at", { withTimezone: true }),
  undo_deadline: timestamp("undo_deadline", { withTimezone: true }),
  dispute_deadline: timestamp("dispute_deadline", { withTimezone: true }),
  is_finalised: boolean("is_finalised").notNull().default(false),
  flush_status: flushStatusEnum("flush_status").notNull().default("active"),
  flush_scheduled_at: timestamp("flush_scheduled_at", { withTimezone: true }),
  flushed_at: timestamp("flushed_at", { withTimezone: true }),
  feedback_enabled: boolean("feedback_enabled").notNull().default(true),
  warn_threshold: smallint("warn_threshold"),
  session_slot: text("session_slot"),
  faculty_advisor_group_id: uuid("faculty_advisor_group_id").references(() => facultyAdvisorGroups.id, { onDelete: "set null" }),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  warnThresholdCheck: check("attendx_sessions_warn_threshold_check", sql`${t.warn_threshold} BETWEEN 0 AND 100`),
  sessionSlotCheck: check("attendx_sessions_slot_check", sql`${t.session_slot} IN ('morning','evening','full_day','custom')`),
  sessionModeCheck: check("chk_session_mode", sql`
    (${t.mode} = 'class' AND ${t.event_id} IS NULL AND ${t.session_slot} IS NOT NULL AND ${t.faculty_advisor_group_id} IS NOT NULL) OR
    (${t.mode} = 'event' AND ${t.event_id} IS NOT NULL AND ${t.session_slot} IS NULL)
  `)
}));

export const attendxNonceLog = pgTable("attendx_nonce_log", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_id: uuid("session_id").notNull().references(() => attendxSessions.id, { onDelete: "cascade" }),
  nonce: varchar("nonce").notNull(),
  device_hash: varchar("device_hash"),
  consumed_at: timestamp("consumed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const attendxDisputes = pgTable("attendx_disputes", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_id: uuid("session_id").notNull().references(() => attendxSessions.id, { onDelete: "cascade" }),
  student_id: uuid("student_id").notNull().references(() => students.user_id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  teacher_note: text("teacher_note"),
  status: disputeStatusEnum("status").notNull().default("pending"),
  resolved_by: uuid("resolved_by").references(() => teachers.user_id, { onDelete: "set null" }),
  resolved_at: timestamp("resolved_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqAttendxDispute: unique("uq_attendx_dispute").on(t.session_id, t.student_id)
}));

export const attendxOverrides = pgTable("attendx_overrides", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_id: uuid("session_id").notNull().references(() => attendxSessions.id, { onDelete: "cascade" }),
  student_id: uuid("student_id").notNull().references(() => students.user_id, { onDelete: "restrict" }),
  faculty_id: uuid("faculty_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  reason: varchar("reason").notNull(),
  attendance_id: uuid("attendance_id").notNull().references(() => attendance.id, { onDelete: "restrict" }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const attendxScanSummary = pgTable("attendx_scan_summary", {
  session_id: uuid("session_id").primaryKey().references(() => attendxSessions.id, { onDelete: "cascade" }),
  total_attempts: integer("total_attempts").notNull().default(0),
  success_count: integer("success_count").notNull().default(0),
  qr_expired: integer("qr_expired").notNull().default(0),
  nonce_invalid: integer("nonce_invalid").notNull().default(0),
  device_conflict: integer("device_conflict").notNull().default(0),
  hmac_invalid: integer("hmac_invalid").notNull().default(0),
  window_closed: integer("window_closed").notNull().default(0),
  network_timeout: integer("network_timeout").notNull().default(0),
  other_failures: integer("other_failures").notNull().default(0),
  avg_response_ms: numeric("avg_response_ms", { precision: 8, scale: 2 }),
  flushed_at: timestamp("flushed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessionDisplayGrants = pgTable("session_display_grants", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_id: uuid("session_id").notNull().references(() => attendxSessions.id, { onDelete: "cascade" }),
  granted_to: uuid("granted_to").notNull().references(() => users.id, { onDelete: "cascade" }),
  granted_by: uuid("granted_by").notNull().references(() => teachers.user_id, { onDelete: "restrict" }),
  granted_at: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
  revoked_at: timestamp("revoked_at", { withTimezone: true }),
}, (t) => ({
  uqSessionDisplayGrant: unique("uq_session_display_grant").on(t.session_id, t.granted_to)
}));
