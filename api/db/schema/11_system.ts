import { pgTable, uuid, text, varchar, boolean, timestamp, smallint, integer, jsonb, unique, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { appFeedbackCategoryEnum, annPriorityEnum } from "./01_enums";
import { users, students, teachers } from "./02_auth";
import { quizSessions } from "./10_quiz";

export const appVersions = pgTable("app_versions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  version_code: integer("version_code").notNull().unique(),
  version_name: varchar("version_name", { length: 20 }).notNull(),
  platform: text("platform").notNull(),
  min_supported: integer("min_supported").notNull(),
  force_update: boolean("force_update").notNull().default(false),
  release_notes: text("release_notes"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  platformCheck: check("app_versions_platform_check", sql`${t.platform} IN ('android','ios')`)
}));

export const appFeedback = pgTable("app_feedback", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  category: appFeedbackCategoryEnum("category").notNull(),
  subject: varchar("subject", { length: 200 }),
  description: text("description").notNull(),
  screenshot_url: text("screenshot_url"),
  screen_context: text("screen_context"),
  app_version: text("app_version"),
  status: text("status").notNull().default("open"),
  admin_response: text("admin_response"),
  resolved_by: uuid("resolved_by").references(() => teachers.user_id, { onDelete: "set null" }),
  resolved_at: timestamp("resolved_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  descriptionCheck: check("app_feedback_description_check", sql`char_length(${t.description}) >= 10`),
  statusCheck: check("app_feedback_status_check", sql`${t.status} IN ('open','in_review','resolved','wont_fix','duplicate')`)
}));

export const directMessages = pgTable("direct_messages", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  sender_id: uuid("sender_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  recipient_id: uuid("recipient_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  subject: varchar("subject", { length: 200 }),
  body: text("body").notNull(),
  priority: annPriorityEnum("priority").notNull().default("normal"),
  is_read: boolean("is_read").notNull().default(false),
  read_at: timestamp("read_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dataImportJobs = pgTable("data_import_jobs", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  initiated_by: uuid("initiated_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  table_name: text("table_name").notNull(),
  file_url: text("file_url").notNull(),
  mode: text("mode").notNull(),
  target_columns: text("target_columns").array(),
  status: text("status").notNull().default("pending"),
  total_rows: integer("total_rows"),
  success_rows: integer("success_rows"),
  failed_rows: integer("failed_rows"),
  error_log: jsonb("error_log"),
  started_at: timestamp("started_at", { withTimezone: true }),
  completed_at: timestamp("completed_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  modeCheck: check("data_import_jobs_mode_check", sql`${t.mode} IN ('import_append','import_overwrite','import_update','export','bulk_update')`),
  statusCheck: check("data_import_jobs_status_check", sql`${t.status} IN ('pending','processing','completed','failed','partial')`)
}));

export const fileUploadPolicies = pgTable("file_upload_policies", {
  category: text("category").primaryKey(),
  allowed_mime_types: text("allowed_mime_types").array().notNull(),
  max_size_mb: integer("max_size_mb").notNull(),
  storage_path_prefix: text("storage_path_prefix").notNull(),
  requires_admin: boolean("requires_admin").notNull().default(false),
});

export const inductionMarks = pgTable("induction_marks", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  student_id: uuid("student_id").notNull().references(() => students.user_id, { onDelete: "cascade" }),
  academic_year: smallint("academic_year").notNull(),
  attendance_pts: smallint("attendance_pts").notNull().default(0),
  report_pts: smallint("report_pts").notNull().default(0),
  mcq_pts: smallint("mcq_pts").notNull().default(0),
  total_pts: smallint("total_pts").generatedAlwaysAs(sql`attendance_pts + report_pts + mcq_pts`),
  finalized: boolean("finalized").notNull().default(false),
  quiz_session_id: uuid("quiz_session_id").references(() => quizSessions.id, { onDelete: "set null" }),
  updated_by: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  attendancePtsCheck: check("induction_marks_attendance_check", sql`${t.attendance_pts} BETWEEN 0 AND 25`),
  reportPtsCheck: check("induction_marks_report_check", sql`${t.report_pts} BETWEEN 0 AND 25`),
  mcqPtsCheck: check("induction_marks_mcq_check", sql`${t.mcq_pts} BETWEEN 0 AND 50`),
  uqStudentYear: unique("uq_induction_marks_student_year").on(t.student_id, t.academic_year)
}));

export const antiraggingReports = pgTable("antiragging_reports", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  reporter_id: uuid("reporter_id").references(() => users.id, { onDelete: "set null" }),
  is_anonymous: boolean("is_anonymous").notNull().default(false),
  content: text("content").notNull(),
  status: text("status").notNull().default("submitted"),
  handled_by: uuid("handled_by").references(() => users.id, { onDelete: "set null" }),
  resolved_at: timestamp("resolved_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  statusCheck: check("antiragging_reports_status_check", sql`${t.status} IN ('submitted','under_review','resolved','escalated')`)
}));

export const aiQueryLog = pgTable("ai_query_log", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  natural_language_query: text("natural_language_query").notNull(),
  generated_sql: text("generated_sql").notNull(),
  was_executed: boolean("was_executed").notNull().default(false),
  rejection_reason: text("rejection_reason"),
  row_count_returned: integer("row_count_returned"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
