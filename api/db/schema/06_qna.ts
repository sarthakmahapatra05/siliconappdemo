import { pgTable, uuid, text, varchar, boolean, timestamp, smallint, integer, uniqueIndex, check, primaryKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { boardTypeEnum, qStatusEnum } from "./01_enums";
import { users, students, teachers } from "./02_auth";
import { events } from "./05_events";
// clubs will be imported from 08_community once created

export const qnaBoards = pgTable("qna_boards", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  title: varchar("title", { length: 200 }).notNull(),
  board_type: boardTypeEnum("board_type").notNull(),
  event_id: uuid("event_id").references(() => events.id, { onDelete: "cascade" }),
  club_id: uuid("club_id"), // FK to clubs later
  batch_year: smallint("batch_year"),
  is_active: boolean("is_active").notNull().default(true),
  created_by: uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  boardContextCheck: check("qna_boards_context_check", sql`
    (board_type = 'college' AND event_id IS NULL AND club_id IS NULL AND batch_year IS NULL) OR
    (board_type = 'event' AND event_id IS NOT NULL AND club_id IS NULL AND batch_year IS NULL) OR
    (board_type = 'club' AND club_id IS NOT NULL AND event_id IS NULL AND batch_year IS NULL) OR
    (board_type = 'batch' AND batch_year IS NOT NULL AND event_id IS NULL AND club_id IS NULL) OR
    (board_type = 'standalone' AND event_id IS NULL AND club_id IS NULL AND batch_year IS NULL)
  `)
}));

export const questions = pgTable("questions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  board_id: uuid("board_id").notNull().references(() => qnaBoards.id, { onDelete: "cascade" }),
  student_id: uuid("student_id").references(() => students.user_id, { onDelete: "set null" }),
  content: text("content").notNull(),
  tags: text("tags").array().notNull().default([]),
  status: qStatusEnum("status").notNull().default("pending"),
  upvote_count: integer("upvote_count").notNull().default(0),
  is_anonymous: boolean("is_anonymous").notNull().default(false),
  is_live_session: boolean("is_live_session").notNull().default(false),
  answer: text("answer"), // DEPRECATED
  answered_by: uuid("answered_by").references(() => teachers.user_id, { onDelete: "set null" }), // DEPRECATED
  answered_at: timestamp("answered_at", { withTimezone: true }), // DEPRECATED
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  contentLengthCheck: check("questions_content_check", sql`char_length(${t.content}) BETWEEN 5 AND 500`),
  upvoteCountCheck: check("questions_upvote_check", sql`${t.upvote_count} >= 0`)
}));

export const questionVotes = pgTable("question_votes", {
  question_id: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  user_id: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.question_id, t.user_id] })
}));

export const questionAnswers = pgTable("question_answers", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  question_id: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  author_id: uuid("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  is_official: boolean("is_official").notNull().default(false),
  upvote_count: integer("upvote_count").notNull().default(0),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  contentLengthCheck: check("question_answers_content_check", sql`char_length(${t.content}) BETWEEN 5 AND 1000`),
  upvoteCountCheck: check("question_answers_upvote_check", sql`${t.upvote_count} >= 0`),
  oneOfficialAnswer: uniqueIndex("uq_one_official_answer").on(t.question_id).where(sql`${t.is_official} = TRUE`)
}));

export const questionAnswerVotes = pgTable("question_answer_votes", {
  answer_id: uuid("answer_id").notNull().references(() => questionAnswers.id, { onDelete: "cascade" }),
  user_id: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.answer_id, t.user_id] })
}));
