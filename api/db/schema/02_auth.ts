import { pgTable, uuid, varchar, text, boolean, timestamp, smallint, inet, foreignKey, unique, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { userTypeEnum, degreeLevelEnum, programTypeEnum } from "./01_enums";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`), // using gen_random_uuid as fallback for gen_uuidv7
  username: varchar("username", { length: 30 }).notNull().unique(),
  email: varchar("email", { length: 320 }),
  password_hash: text("password_hash").notNull(),
  mobile_number: varchar("mobile_number", { length: 15 }).notNull(),
  user_type: userTypeEnum("user_type").notNull(),
  is_active: boolean("is_active").notNull().default(true),
  fcm_token: text("fcm_token"),
  last_login_at: timestamp("last_login_at", { withTimezone: true }),
  last_seen_at: timestamp("last_seen_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const programs = pgTable("programs", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  degree: degreeLevelEnum("degree").notNull(),
  branch: varchar("branch", { length: 50 }).notNull(),
  program_name: varchar("program_name", { length: 200 }).notNull(),
  program_type: programTypeEnum("program_type"),
  duration_years: smallint("duration_years").notNull().default(4),
  hod_id: uuid("hod_id"), // FK to teachers later
  description: text("description"),
  is_active: boolean("is_active").notNull().default(true),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  unqDegreeBranch: unique("uq_programs_degree_branch").on(t.degree, t.branch)
}));

export const students = pgTable("students", {
  user_id: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  display_name: varchar("display_name", { length: 100 }).notNull(),
  batch_year: smallint("batch_year").notNull(),
  batch_year_end: smallint("batch_year_end").notNull(),
  section: varchar("section", { length: 10 }),
  roll_number: smallint("roll_number"),
  semester: smallint("semester").notNull().default(1),
  program_id: uuid("program_id").references(() => programs.id, { onDelete: "set null" }),
  gender: varchar("gender", { length: 20 }),
  is_hostelier: boolean("is_hostelier"),
  faculty_advisor_group_id: uuid("faculty_advisor_group_id"), // FK to faculty_advisor_groups later
  antiragging_form_number: varchar("antiragging_form_number", { length: 50 }),
  is_profile_completed: boolean("is_profile_completed").notNull().default(false),
  profile_completed_at: timestamp("profile_completed_at", { withTimezone: true }),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const teachers = pgTable("teachers", {
  user_id: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  display_name: varchar("display_name", { length: 100 }).notNull(),
  program_id: uuid("program_id").references(() => programs.id, { onDelete: "set null" }),
  designation: varchar("designation", { length: 150 }),
  is_hod: boolean("is_hod").notNull().default(false),
  is_faculty_incharge: boolean("is_faculty_incharge").notNull().default(false),
  is_faculty_advisor: boolean("is_faculty_advisor").notNull().default(false),
  is_advisor_head: boolean("is_advisor_head").notNull().default(false),
  office_node_id: uuid("office_node_id"), // FK to campus_nodes later
  is_profile_completed: boolean("is_profile_completed").notNull().default(false),
  profile_completed_at: timestamp("profile_completed_at", { withTimezone: true }),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const guests = pgTable("guests", {
  user_id: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  location: varchar("location", { length: 200 }),
  organisation: varchar("organisation", { length: 150 }),
  purpose: varchar("purpose", { length: 100 }),
  batch_year_interest: smallint("batch_year_interest"),
  is_profile_completed: boolean("is_profile_completed").notNull().default(false),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const staff = pgTable("staff", {
  user_id: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  display_name: varchar("display_name", { length: 100 }).notNull(),
  staff_role: text("staff_role").notNull(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const refreshTokens = pgTable("refresh_tokens", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  token_hash: text("token_hash").notNull().unique(),
  device_info: text("device_info"),
  ip_address: inet("ip_address"),
  expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
  revoked_at: timestamp("revoked_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const roleChangeAudit = pgTable("role_change_audit", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  target_user_id: uuid("target_user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  changed_by: uuid("changed_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  change_type: text("change_type").notNull(),
  old_value: text("old_value"),
  new_value: text("new_value").notNull(),
  requester_ip: text("requester_ip"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
