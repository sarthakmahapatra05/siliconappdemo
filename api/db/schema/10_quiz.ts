import { pgTable, uuid, text, boolean, timestamp, integer, unique, jsonb } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./02_auth";

export const quizSessions = pgTable("quiz_sessions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  code: text("code").notNull().unique(), // 6-char join code
  title: text("title").notNull(),
  category: text("category"),
  status: text("status").notNull().default("waiting"), // waiting, active, ended
  host_id: uuid("host_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  ended_at: timestamp("ended_at", { withTimezone: true }),
});

export const quizQuestions = pgTable("quiz_questions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  author_id: uuid("author_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  category: text("category"),
  body: text("body").notNull(),
  options: jsonb("options").notNull(), // Array of { id, text }
  correct_option_id: text("correct_option_id").notNull(),
  explanation: text("explanation"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deleted_at: timestamp("deleted_at", { withTimezone: true }), // Soft delete
});

export const quizSessionQuestions = pgTable("quiz_session_questions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_id: uuid("session_id").notNull().references(() => quizSessions.id, { onDelete: "cascade" }),
  question_id: uuid("question_id").references(() => quizQuestions.id, { onDelete: "set null" }),
  // Injected questions might not exist in library
  custom_body: text("custom_body"),
  custom_options: jsonb("custom_options"),
  custom_correct_option_id: text("custom_correct_option_id"),
  custom_explanation: text("custom_explanation"),
  
  order_index: integer("order_index").notNull(),
  status: text("status").notNull().default("queued"), // queued, active, locked, revealed, skipped
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const quizAnswers = pgTable("quiz_answers", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_question_id: uuid("session_question_id").notNull().references(() => quizSessionQuestions.id, { onDelete: "cascade" }),
  student_id: uuid("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  selected_option_id: text("selected_option_id").notNull(),
  is_correct: boolean("is_correct").notNull(),
  score_awarded: integer("score_awarded").notNull().default(0),
  time_taken_ms: integer("time_taken_ms"),
  submitted_at: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqSessionQuestionStudent: unique("uq_quiz_ans_student").on(t.session_question_id, t.student_id)
}));

export const quizResults = pgTable("quiz_results", {
  session_id: uuid("session_id").notNull().references(() => quizSessions.id, { onDelete: "cascade" }),
  student_id: uuid("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  total_score: integer("total_score").notNull().default(0),
  rank: integer("rank"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uqQuizResult: unique("uq_quiz_result").on(t.session_id, t.student_id)
}));
