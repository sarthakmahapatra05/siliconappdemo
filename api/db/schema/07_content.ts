import { pgTable, uuid, text, varchar, boolean, timestamp, smallint, integer, unique, check, primaryKey, jsonb } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { 
  progressStatusEnum, cmsContentTypeEnum, announcementCategoryEnum, 
  annPriorityEnum, annAudienceEnum, notifChannelEnum, notifStatusEnum 
} from "./01_enums";
import { users, students, teachers, programs } from "./02_auth";
import { facultyAdvisorGroups } from "./03_subroles";
// clubs imported from 08_community later

export const contentProgress = pgTable("content_progress", {
  student_id: uuid("student_id").notNull().references(() => students.user_id, { onDelete: "cascade" }),
  content_type: text("content_type").notNull(),
  content_ref_id: text("content_ref_id").notNull(),
  status: progressStatusEnum("status").notNull().default("not_started"),
  started_at: timestamp("started_at", { withTimezone: true }),
  completed_at: timestamp("completed_at", { withTimezone: true }),
  score: smallint("score"),
  version: integer("version").notNull().default(0),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.student_id, t.content_type, t.content_ref_id] }),
  contentTypeCheck: check("content_progress_type_check", sql`${t.content_type} IN ('strapi_module', 'quiz')`),
  scoreCheck: check("content_progress_score_check", sql`${t.score} BETWEEN 0 AND 100`)
}));

export const contentAccessLog = pgTable("content_access_log", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  student_id: uuid("student_id").notNull().references(() => students.user_id, { onDelete: "cascade" }),
  content_ref_id: text("content_ref_id").notNull(),
  content_type: text("content_type").notNull(),
  access_type: text("access_type").notNull(),
  document_name: text("document_name"),
  accessed_at: timestamp("accessed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqContentAccess: unique("uq_content_access").on(t.student_id, t.content_ref_id, t.access_type),
  contentTypeCheck: check("content_access_log_type_check", sql`${t.content_type} IN ('strapi_module', 'document')`),
  accessTypeCheck: check("content_access_log_access_type_check", sql`${t.access_type} IN ('viewed', 'downloaded')`)
}));

export const cmsPermissions = pgTable("cms_permissions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  teacher_id: uuid("teacher_id").notNull().references(() => teachers.user_id, { onDelete: "cascade" }),
  content_type: cmsContentTypeEnum("content_type").notNull(),
  workflow: text("workflow").notNull().default("approval"),
  granted_by: uuid("granted_by").references(() => teachers.user_id, { onDelete: "set null" }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqCmsPermissions: unique("uq_cms_permissions").on(t.teacher_id, t.content_type),
  workflowCheck: check("cms_permissions_workflow_check", sql`${t.workflow} IN ('direct', 'approval')`)
}));

export const cmsSubmissions = pgTable("cms_submissions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  teacher_id: uuid("teacher_id").notNull().references(() => teachers.user_id, { onDelete: "cascade" }),
  content_type: cmsContentTypeEnum("content_type").notNull(),
  strapi_doc_id: text("strapi_doc_id").notNull(),
  status: text("status").notNull().default("pending"),
  submitted_at: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  reviewed_by: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewed_at: timestamp("reviewed_at", { withTimezone: true }),
  rejection_reason: text("rejection_reason"),
}, (t) => ({
  statusCheck: check("cms_submissions_status_check", sql`${t.status} IN ('pending', 'approved', 'rejected')`)
}));

export const announcements = pgTable("announcements", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  title: varchar("title", { length: 200 }).notNull(),
  content: text("content").notNull(),
  category: announcementCategoryEnum("category").notNull().default("general"),
  is_emergency: boolean("is_emergency").notNull().default(false),
  priority: annPriorityEnum("priority").notNull().default("normal"),
  audience: annAudienceEnum("audience").notNull().default("all"),
  program_id: uuid("program_id").references(() => programs.id, { onDelete: "set null" }),
  club_id: uuid("club_id"), // FK to clubs later
  faculty_advisor_group_id: uuid("faculty_advisor_group_id").references(() => facultyAdvisorGroups.id, { onDelete: "set null" }),
  created_by: uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  item_description: text("item_description"),
  found_location: text("found_location"),
  contact_info: text("contact_info"),
  is_deleted: boolean("is_deleted").notNull().default(false),
  published_at: timestamp("published_at", { withTimezone: true }),
  expires_at: timestamp("expires_at", { withTimezone: true }),
  is_expired: boolean("is_expired").notNull().default(false),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  expiresAtCheck: check("announcements_expires_at_check", sql`${t.expires_at} IS NULL OR ${t.expires_at} > ${t.published_at}`),
  advisoryScopeCheck: check("chk_announcement_advisory_scope", sql`
    (${t.audience} = 'advisory_group' AND ${t.faculty_advisor_group_id} IS NOT NULL) OR
    (${t.audience} != 'advisory_group' AND ${t.faculty_advisor_group_id} IS NULL)
  `)
}));

export const notificationLog = pgTable("notification_log", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  announcement_id: uuid("announcement_id").references(() => announcements.id, { onDelete: "set null" }),
  channel: notifChannelEnum("channel").notNull(),
  status: notifStatusEnum("status").notNull().default("pending"),
  sent_at: timestamp("sent_at", { withTimezone: true }),
  failure_reason: text("failure_reason"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  payload: jsonb("payload"),
  priority: annPriorityEnum("priority").notNull().default("normal"),
  is_read: boolean("is_read").notNull().default(false),
  read_at: timestamp("read_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notificationPreferences = pgTable("notification_preferences", {
  user_id: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  category: text("category").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.user_id, t.category] })
}));

export const staticContentVersions = pgTable("static_content_versions", {
  key: text("key").primaryKey(),
  version: integer("version").notNull().default(1),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
