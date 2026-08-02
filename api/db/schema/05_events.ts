import { pgTable, uuid, text, varchar, boolean, timestamp, smallint, unique, check, primaryKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { eventModeEnum, eventStatusEnum, checkinMethodEnum, attendMethodEnum } from "./01_enums";
import { users, students, teachers } from "./02_auth";
import { campusNodes, campusFloorNodes } from "./04_campus";
import { facultyAdvisorGroups } from "./03_subroles";

export const events = pgTable("events", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  title: varchar("title", { length: 200 }).notNull(),
  description: text("description"),
  primary_location_id: uuid("primary_location_id").references(() => campusNodes.id, { onDelete: "set null" }),
  club_id: uuid("club_id"), // FK to clubs later
  series_label: text("series_label"),
  mode: eventModeEnum("mode").notNull().default("offline"),
  starts_at: timestamp("starts_at", { withTimezone: true }).notNull(),
  ends_at: timestamp("ends_at", { withTimezone: true }).notNull(),
  status: eventStatusEnum("status").notNull().default("draft"),
  is_live_session: boolean("is_live_session").notNull().default(false),
  capacity: smallint("capacity"),
  target_batch_year: smallint("target_batch_year"),
  auto_publish_at: timestamp("auto_publish_at", { withTimezone: true }),
  reminder_mins: smallint("reminder_mins").array(),
  created_by: uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  checkEndsAfterStarts: check("events_ends_at_check", sql`${t.ends_at} > ${t.starts_at}`)
}));

export const sessionFeedback = pgTable("session_feedback", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_id: uuid("session_id").notNull(), // FK to attendx_sessions later
  user_id: uuid("user_id").notNull().references(() => students.user_id, { onDelete: "cascade" }),
  rating: smallint("rating").notNull(),
  comment: text("comment"),
  submitted_at: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  checkRating: check("session_feedback_rating_check", sql`${t.rating} BETWEEN 1 AND 5`),
  checkCommentLength: check("session_feedback_comment_check", sql`char_length(${t.comment}) <= 1000`),
  uqSessionUser: unique("uq_session_feedback_user").on(t.session_id, t.user_id)
}));

export const attendance = pgTable("attendance", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  event_id: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
  user_id: uuid("user_id").notNull().references(() => students.user_id, { onDelete: "cascade" }),
  advisor_id: uuid("advisor_id").references(() => teachers.user_id, { onDelete: "set null" }),
  is_hostelier: boolean("is_hostelier").notNull().default(false),
  checked_in_at: timestamp("checked_in_at", { withTimezone: true }).notNull().defaultNow(),
  checkin_method: checkinMethodEnum("checkin_method").notNull().default("manual"),
  session_id: uuid("session_id"), // FK to attendx_sessions later
  method: attendMethodEnum("method").notNull().default("qr_scan"),
  device_hash: varchar("device_hash"),
  is_override: boolean("is_override").notNull().default(false),
  override_reason: varchar("override_reason"),
  session_feedback_id: uuid("session_feedback_id").references(() => sessionFeedback.id, { onDelete: "restrict" }),
});

export const speakers = pgTable("speakers", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: varchar("name", { length: 150 }).notNull(),
  designation: varchar("designation", { length: 200 }),
  organisation: varchar("organisation", { length: 150 }),
  bio: text("bio"),
  avatar_url: text("avatar_url"),
  is_external: boolean("is_external").notNull().default(true),
  linkedin_url: text("linkedin_url"),
  user_id: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const eventSpeakers = pgTable("event_speakers", {
  event_id: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  speaker_id: uuid("speaker_id").notNull().references(() => speakers.id, { onDelete: "cascade" }),
  role_label: varchar("role_label", { length: 100 }),
}, (t) => ({
  pk: primaryKey({ columns: [t.event_id, t.speaker_id] })
}));

export const eventDocuments = pgTable("event_documents", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  event_id: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  strapi_doc_id: text("strapi_doc_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  released_at: timestamp("released_at", { withTimezone: true }),
  created_by: uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const facultyAdvisorGroupRooms = pgTable("faculty_advisor_group_rooms", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  faculty_advisor_group_id: uuid("faculty_advisor_group_id").notNull().references(() => facultyAdvisorGroups.id, { onDelete: "cascade" }),
  event_id: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  room_node_id: uuid("room_node_id").notNull().references(() => campusFloorNodes.id, { onDelete: "restrict" }),
  allocated_by: uuid("allocated_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  allocated_at: timestamp("allocated_at", { withTimezone: true }).notNull().defaultNow(),
  notes: text("notes"),
}, (t) => ({
  uqFaGroupRoomEvent: unique("uq_fa_group_room_event").on(t.faculty_advisor_group_id, t.event_id)
}));
