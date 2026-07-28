import { pgTable, uuid, text, varchar, timestamp, smallint, integer, jsonb, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { pointReasonEnum } from "./01_enums";
import { users, students, teachers } from "./02_auth";
import { campusFloorAssets } from "./04_campus";

export const userPoints = pgTable("user_points", {
  user_id: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  points: integer("points").notNull().default(0),
  last_activity: timestamp("last_activity", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pointsCheck: check("user_points_check", sql`${t.points} >= 0`)
}));

export const pointEvents = pgTable("point_events", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  points_delta: integer("points_delta").notNull(),
  reason: pointReasonEnum("reason").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiConversations = pgTable("ai_conversations", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_id: uuid("session_id").notNull(),
  user_id: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: varchar("role", { length: 10 }).notNull(),
  content: text("content").notNull(),
  context_snapshot: jsonb("context_snapshot"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  roleCheck: check("ai_conversations_role_check", sql`${t.role} IN ('user','assistant')`)
}));

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  token_hash: text("token_hash").notNull().unique(),
  expires_at: timestamp("expires_at", { withTimezone: true }).notNull().default(sql`NOW() + INTERVAL '15 minutes'`),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const classAttendanceSessions = pgTable("class_attendance_sessions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  teacher_id: uuid("teacher_id").references(() => teachers.user_id, { onDelete: "set null" }),
  teacher_sic: text("teacher_sic"),
  subject_code: text("subject_code").notNull(),
  room_no: text("room_no"),
  started_at: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  ended_at: timestamp("ended_at", { withTimezone: true }),
  transfer_status: text("transfer_status").notNull().default("pending"),
  transferred_at: timestamp("transferred_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  transferStatusCheck: check("class_attendance_sessions_transfer_status_check", sql`${t.transfer_status} IN ('pending','transferred','rejected')`)
}));

export const classAttendanceRecords = pgTable("class_attendance_records", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_id: uuid("session_id").notNull().references(() => classAttendanceSessions.id, { onDelete: "cascade" }),
  student_sic: text("student_sic").notNull(),
  student_id: uuid("student_id").references(() => students.user_id, { onDelete: "set null" }),
  marked_at: timestamp("marked_at", { withTimezone: true }).notNull().defaultNow(),
  method: text("method").notNull(),
}, (t) => ({
  methodCheck: check("class_attendance_records_method_check", sql`${t.method} IN ('id_entry','biometric','scan')`)
}));

export const floorAssistantAlerts = pgTable("floor_assistant_alerts", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  sender_id: uuid("sender_id").notNull().references(() => students.user_id, { onDelete: "restrict" }),
  floor_map_id: uuid("floor_map_id").notNull().references(() => campusFloorAssets.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  status: text("status").notNull().default("open"),
  acknowledged_by: uuid("acknowledged_by").references(() => users.id, { onDelete: "set null" }),
  acknowledged_at: timestamp("acknowledged_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  statusCheck: check("floor_assistant_alerts_status_check", sql`${t.status} IN ('open','acknowledged','resolved')`)
}));

export const userPasskeys = pgTable("user_passkeys", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  credential_id: text("credential_id").notNull().unique(),
  public_key: text("public_key").notNull(),
  device_label: text("device_label"),
  sign_count: integer("sign_count").notNull().default(0),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  last_used_at: timestamp("last_used_at", { withTimezone: true }),
});

export const classEnrollmentCache = pgTable("class_enrollment_cache", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_key: text("session_key").notNull().unique(),
  subject_name: text("subject_name").notNull(),
  room_no: text("room_no"),
  teacher_username: text("teacher_username"),
  time_slot: timestamp("time_slot", { withTimezone: true }).notNull(),
  enrolled_rolls: jsonb("enrolled_rolls").notNull(),
  synced_at: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  semester: smallint("semester").notNull(),
  academic_year: smallint("academic_year").notNull(),
});
