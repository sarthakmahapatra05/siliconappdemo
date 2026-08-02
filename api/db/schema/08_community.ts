import { pgTable, uuid, text, varchar, boolean, timestamp, smallint, check, primaryKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { clubRoleEnum, memberStatusEnum } from "./01_enums";
import { students, teachers } from "./02_auth";
import { campusNodes } from "./04_campus";

export const clubs = pgTable("clubs", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: varchar("name", { length: 150 }).notNull(),
  faculty_incharge: uuid("faculty_incharge").references(() => teachers.user_id, { onDelete: "set null" }),
  description: text("description"),
  logo_url: text("logo_url"),
  banner_url: text("banner_url"),
  category: text("category"),
  founded_year: smallint("founded_year"),
  instagram_url: text("instagram_url"),
  website_url: text("website_url"),
  strapi_page_id: text("strapi_page_id"),
  meeting_location_id: uuid("meeting_location_id").references(() => campusNodes.id, { onDelete: "set null" }),
  is_active: boolean("is_active").notNull().default(true),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  categoryCheck: check("clubs_category_check", sql`${t.category} IN ('technical','cultural','sports','social','academic','professional','other')`)
}));

export const clubMembers = pgTable("club_members", {
  club_id: uuid("club_id").notNull().references(() => clubs.id, { onDelete: "cascade" }),
  user_id: uuid("user_id").notNull().references(() => students.user_id, { onDelete: "cascade" }),
  role: clubRoleEnum("role").notNull().default("member"),
  status: memberStatusEnum("status").notNull().default("pending"),
  joined_at: timestamp("joined_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.club_id, t.user_id] })
}));
