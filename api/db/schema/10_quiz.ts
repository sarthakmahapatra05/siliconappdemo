import { pgTable, uuid, text, varchar, boolean, timestamp, smallint, integer, jsonb, unique, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { quizSourceEnum, quizSessionStatusEnum, quizQuestionStatusEnum } from "./01_enums";
import { students, teachers } from "./02_auth";
import { events, eventDocuments } from "./05_events";
import { attendxSessions } from "./09_attendx";

export const quizQuestions = pgTable("quiz_questions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  host_id: uuid("host_id").notNull().references(() => teachers.user_id, { onDelete: "restrict" }),
  category: text("category").notNull(),
  event_id: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
  body: text("body").notNull(),
  options: jsonb("options").notNull(),
  correct_option_id: text("correct_option_id").notNull(),
  explanation: text("explanation"),
  is_deleted: boolean("is_deleted").notNull().default(false),
  source: quizSourceEnum("source").notNull().default("library"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  bodyCheck: check("quiz_questions_body_check", sql`char_length(${t.body}) >= 10`),
  optionsCheck: check("quiz_questions_options_check", sql`jsonb_array_length(${t.options}) >= 2`)
}));

export const quizSessions = pgTable("quiz_sessions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  host_id: uuid("host_id").notNull().references(() => teachers.user_id, { onDelete: "restrict" }),
  event_id: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
  attendx_session_id: uuid("attendx_session_id").references(() => attendxSessions.id, { onDelete: "set null" }),
  event_document_id: uuid("event_document_id").references(() => eventDocuments.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  category: text("category").notNull(),
  session_code: varchar("session_code", { length: 6 }).notNull().unique(),
  allowed_program_ids: jsonb("allowed_program_ids").notNull().default([]),
  status: quizSessionStatusEnum("status").notNull().default("waiting"),
  leaderboard_reveal_top_n: smallint("leaderboard_reveal_top_n").notNull().default(5),
  started_at: timestamp("started_at", { withTimezone: true }),
  ended_at: timestamp("ended_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  revealTopCheck: check("quiz_sessions_reveal_top_check", sql`${t.leaderboard_reveal_top_n} BETWEEN 1 AND 50`)
}));

export const quizSessionQuestions = pgTable("quiz_session_questions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_id: uuid("session_id").notNull().references(() => quizSessions.id, { onDelete: "cascade" }),
  question_id: uuid("question_id").notNull().references(() => quizQuestions.id, { onDelete: "restrict" }),
  position: smallint("position").notNull(),
  time_limit_secs: smallint("time_limit_secs"),
  status: quizQuestionStatusEnum("status").notNull().default("queued"),
  activated_at: timestamp("activated_at", { withTimezone: true }),
  locked_at: timestamp("locked_at", { withTimezone: true }),
  revealed_at: timestamp("revealed_at", { withTimezone: true }),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqSessionPosition: unique("uq_quiz_session_position").on(t.session_id, t.position)
}));

export const quizParticipants = pgTable("quiz_participants", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_id: uuid("session_id").notNull().references(() => quizSessions.id, { onDelete: "cascade" }),
  student_id: uuid("student_id").references(() => students.user_id, { onDelete: "set null" }),
  joined_at: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  final_score: smallint("final_score"),
  final_rank: smallint("final_rank"),
}, (t) => ({
  uqSessionStudent: unique("uq_quiz_session_student").on(t.session_id, t.student_id)
}));

export const quizAnswers = pgTable("quiz_answers", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_id: uuid("session_id").notNull().references(() => quizSessions.id, { onDelete: "cascade" }),
  session_question_id: uuid("session_question_id").notNull().references(() => quizSessionQuestions.id, { onDelete: "cascade" }),
  student_id: uuid("student_id").references(() => students.user_id, { onDelete: "set null" }),
  selected_option_id: text("selected_option_id").notNull(),
  is_correct: boolean("is_correct").notNull(),
  time_taken_ms: integer("time_taken_ms").notNull(),
  submitted_at: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqSessionQuestionStudent: unique("uq_quiz_session_question_student").on(t.session_question_id, t.student_id),
  timeTakenCheck: check("quiz_answers_time_taken_check", sql`${t.time_taken_ms} >= 0`)
}));
