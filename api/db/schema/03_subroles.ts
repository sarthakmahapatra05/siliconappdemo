import { pgTable, uuid, varchar, smallint, boolean, timestamp, text, unique, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users, students, teachers, programs } from "./02_auth";
// events will be imported from 05_events once created
// import { events } from "./05_events";

export const facultyAdvisorGroups = pgTable("faculty_advisor_groups", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  group_name: varchar("group_name", { length: 20 }).notNull().unique(),
  academic_year: smallint("academic_year").notNull(),
  advisor_head_id: uuid("advisor_head_id").notNull().references(() => teachers.user_id, { onDelete: "restrict" }),
  faculty_advisor_id: uuid("faculty_advisor_id").notNull().references(() => teachers.user_id, { onDelete: "restrict" }),
  student_mentor_id: uuid("student_mentor_id").references(() => students.user_id, { onDelete: "set null" }),
  max_students: smallint("max_students").notNull().default(15),
  is_active: boolean("is_active").notNull().default(true),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  maxStudentsCheck: check("max_students_check", sql`${t.max_students} > 0`),
  uqAdvisorYear: unique("uq_fa_groups_advisor_year").on(t.faculty_advisor_id, t.academic_year)
}));

export const classRepresentatives = pgTable("class_representatives", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  student_id: uuid("student_id").notNull().references(() => students.user_id, { onDelete: "cascade" }),
  program_id: uuid("program_id").notNull().references(() => programs.id, { onDelete: "cascade" }),
  section: varchar("section", { length: 10 }).notNull(),
  academic_year: smallint("academic_year").notNull(),
  assigned_by: uuid("assigned_by").notNull().references(() => teachers.user_id, { onDelete: "restrict" }),
  assigned_at: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqCrProgramSectionYear: unique("uq_cr_program_section_year").on(t.program_id, t.section, t.academic_year)
}));

export const eventVolunteers = pgTable("event_volunteers", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  student_id: uuid("student_id").notNull().references(() => students.user_id, { onDelete: "cascade" }),
  event_id: uuid("event_id").notNull(), // FK to events.id added in 05_events or handled separately
  role_label: varchar("role_label", { length: 100 }),
  assigned_by: uuid("assigned_by").notNull().references(() => teachers.user_id, { onDelete: "restrict" }),
  academic_year: smallint("academic_year").notNull(),
  assigned_at: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqEventVolunteer: unique("uq_event_volunteer").on(t.student_id, t.event_id)
}));

export const semesterAdvanceLog = pgTable("semester_advance_log", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  batch_year: smallint("batch_year").notNull(),
  from_semester: smallint("from_semester").notNull(),
  to_semester: smallint("to_semester").notNull(),
  program_id: uuid("program_id").references(() => programs.id, { onDelete: "set null" }),
  advanced_by: uuid("advanced_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  advanced_at: timestamp("advanced_at", { withTimezone: true }).notNull().defaultNow(),
  notes: text("notes"),
});
