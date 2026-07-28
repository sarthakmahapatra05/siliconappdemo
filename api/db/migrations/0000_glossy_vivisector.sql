CREATE TYPE "public"."ann_audience" AS ENUM('all', 'students', 'faculty', 'volunteers', 'admin', 'advisory_group');--> statement-breakpoint
CREATE TYPE "public"."ann_priority" AS ENUM('low', 'normal', 'high', 'urgent');--> statement-breakpoint
CREATE TYPE "public"."announcement_category" AS ENUM('general', 'lost_found', 'emergency', 'event', 'club', 'placement', 'academic');--> statement-breakpoint
CREATE TYPE "public"."app_feedback_category" AS ENUM('feedback_suggestion', 'bug_report', 'misleading_info', 'feature_request', 'other');--> statement-breakpoint
CREATE TYPE "public"."attend_method" AS ENUM('qr_scan', 'manual_override', 'dispute_approved', 'pwa_fallback', 'fallback_approved');--> statement-breakpoint
CREATE TYPE "public"."board_type" AS ENUM('college', 'club', 'batch', 'event', 'standalone');--> statement-breakpoint
CREATE TYPE "public"."campus_storage_type" AS ENUM('file', 'legacy-svg', 'file-pending');--> statement-breakpoint
CREATE TYPE "public"."checkin_method" AS ENUM('qr', 'manual', 'self');--> statement-breakpoint
CREATE TYPE "public"."club_role" AS ENUM('member', 'core_member', 'lead', 'co-lead');--> statement-breakpoint
CREATE TYPE "public"."cms_content_type" AS ENUM('food-court-menu', 'campus-notice', 'ed-cell-event', 'placement-news', 'induction-schedule', 'startup-story', 'rd-news', 'club-event', 'club-page');--> statement-breakpoint
CREATE TYPE "public"."degree_level" AS ENUM('B.Tech', 'M.Tech', 'M.Sc', 'MCA', 'IMCA');--> statement-breakpoint
CREATE TYPE "public"."dispute_status" AS ENUM('pending', 'approved', 'denied');--> statement-breakpoint
CREATE TYPE "public"."edge_type" AS ENUM('walking', 'lift', 'staircase', 'escalator');--> statement-breakpoint
CREATE TYPE "public"."event_mode" AS ENUM('online', 'offline');--> statement-breakpoint
CREATE TYPE "public"."event_status" AS ENUM('draft', 'pending_review', 'published', 'live', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."flush_status" AS ENUM('active', 'report_generated', 'flushed');--> statement-breakpoint
CREATE TYPE "public"."member_status" AS ENUM('pending', 'active', 'rejected', 'left');--> statement-breakpoint
CREATE TYPE "public"."node_type" AS ENUM('gate', 'building', 'floor_connector', 'room', 'facility', 'landmark');--> statement-breakpoint
CREATE TYPE "public"."notif_channel" AS ENUM('fcm_push', 'in_app', 'email');--> statement-breakpoint
CREATE TYPE "public"."notif_status" AS ENUM('pending', 'sent', 'failed', 'read');--> statement-breakpoint
CREATE TYPE "public"."point_reason" AS ENUM('module_completed', 'event_attended', 'question_answered', 'club_joined', 'admin_grant', 'admin_deduct', 'quiz_completed');--> statement-breakpoint
CREATE TYPE "public"."program_type" AS ENUM('ug', 'pg', 'phd');--> statement-breakpoint
CREATE TYPE "public"."progress_status" AS ENUM('not_started', 'in_progress', 'completed');--> statement-breakpoint
CREATE TYPE "public"."q_status" AS ENUM('pending', 'approved', 'answered', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."quiz_question_status" AS ENUM('queued', 'active', 'locked', 'revealed', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."quiz_session_status" AS ENUM('waiting', 'active', 'ended');--> statement-breakpoint
CREATE TYPE "public"."quiz_source" AS ENUM('library', 'injected');--> statement-breakpoint
CREATE TYPE "public"."session_mode" AS ENUM('class', 'event');--> statement-breakpoint
CREATE TYPE "public"."user_type" AS ENUM('student', 'teacher', 'guest', 'staff');--> statement-breakpoint
CREATE TABLE "guests" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"location" varchar(200),
	"organisation" varchar(150),
	"purpose" varchar(100),
	"batch_year_interest" smallint,
	"is_profile_completed" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "programs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"degree" "degree_level" NOT NULL,
	"branch" varchar(50) NOT NULL,
	"program_name" varchar(200) NOT NULL,
	"program_type" "program_type",
	"duration_years" smallint DEFAULT 4 NOT NULL,
	"hod_id" uuid,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_programs_degree_branch" UNIQUE("degree","branch")
);
--> statement-breakpoint
CREATE TABLE "refresh_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"device_info" text,
	"ip_address" "inet",
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refresh_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "role_change_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"target_user_id" uuid NOT NULL,
	"changed_by" uuid NOT NULL,
	"change_type" text NOT NULL,
	"old_value" text,
	"new_value" text NOT NULL,
	"requester_ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"display_name" varchar(100) NOT NULL,
	"staff_role" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "students" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"display_name" varchar(100) NOT NULL,
	"batch_year" smallint NOT NULL,
	"batch_year_end" smallint NOT NULL,
	"section" varchar(10),
	"roll_number" smallint,
	"semester" smallint DEFAULT 1 NOT NULL,
	"program_id" uuid,
	"gender" varchar(20),
	"is_hostelier" boolean,
	"faculty_advisor_group_id" uuid,
	"is_profile_completed" boolean DEFAULT false NOT NULL,
	"profile_completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teachers" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"display_name" varchar(100) NOT NULL,
	"program_id" uuid,
	"designation" varchar(150),
	"is_hod" boolean DEFAULT false NOT NULL,
	"is_faculty_incharge" boolean DEFAULT false NOT NULL,
	"is_faculty_advisor" boolean DEFAULT false NOT NULL,
	"is_advisor_head" boolean DEFAULT false NOT NULL,
	"office_node_id" uuid,
	"is_profile_completed" boolean DEFAULT false NOT NULL,
	"profile_completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" varchar(30) NOT NULL,
	"email" varchar(320),
	"password_hash" text NOT NULL,
	"mobile_number" varchar(15) NOT NULL,
	"user_type" "user_type" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"fcm_token" text,
	"last_login_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE "class_representatives" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"section" varchar(10) NOT NULL,
	"academic_year" smallint NOT NULL,
	"assigned_by" uuid NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_cr_program_section_year" UNIQUE("program_id","section","academic_year")
);
--> statement-breakpoint
CREATE TABLE "event_volunteers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"role_label" varchar(100),
	"assigned_by" uuid NOT NULL,
	"academic_year" smallint NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_event_volunteer" UNIQUE("student_id","event_id")
);
--> statement-breakpoint
CREATE TABLE "faculty_advisor_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_name" varchar(20) NOT NULL,
	"academic_year" smallint NOT NULL,
	"advisor_head_id" uuid NOT NULL,
	"faculty_advisor_id" uuid NOT NULL,
	"student_mentor_id" uuid,
	"max_students" smallint DEFAULT 15 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "faculty_advisor_groups_group_name_unique" UNIQUE("group_name"),
	CONSTRAINT "uq_fa_groups_advisor_year" UNIQUE("faculty_advisor_id","academic_year"),
	CONSTRAINT "max_students_check" CHECK ("faculty_advisor_groups"."max_students" > 0)
);
--> statement-breakpoint
CREATE TABLE "semester_advance_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_year" smallint NOT NULL,
	"from_semester" smallint NOT NULL,
	"to_semester" smallint NOT NULL,
	"program_id" uuid,
	"advanced_by" uuid NOT NULL,
	"advanced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "campus_edge_preferences" (
	"edge_id" uuid PRIMARY KEY NOT NULL,
	"preference" double precision DEFAULT 1 NOT NULL,
	"preference_floor" double precision DEFAULT 1 NOT NULL,
	"preference_locked" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campus_edge_shapes" (
	"edge_id" uuid PRIMARY KEY NOT NULL,
	"bend_points" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campus_edges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"node_a" uuid NOT NULL,
	"node_b" uuid NOT NULL,
	"directions_a_to_b" text NOT NULL,
	"directions_b_to_a" text NOT NULL,
	"transition_type" "edge_type" DEFAULT 'walking' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_accessible" boolean DEFAULT true NOT NULL,
	CONSTRAINT "canonical_ordering" CHECK ("campus_edges"."node_a"::text < "campus_edges"."node_b"::text)
);
--> statement-breakpoint
CREATE TABLE "campus_floor_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"building" text NOT NULL,
	"floor_number" smallint NOT NULL,
	"storage_type" "campus_storage_type" DEFAULT 'file-pending' NOT NULL,
	"file_path" text,
	"svg_width" double precision,
	"svg_height" double precision,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_building_floor" UNIQUE("building","floor_number")
);
--> statement-breakpoint
CREATE TABLE "campus_floor_edge_costs" (
	"floor_edge_id" uuid PRIMARY KEY NOT NULL,
	"cost_override" double precision NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campus_floor_edge_shapes" (
	"floor_edge_id" uuid PRIMARY KEY NOT NULL,
	"bend_points" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campus_floor_edges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"floor_node_a" uuid NOT NULL,
	"floor_node_b" uuid NOT NULL,
	"stairwell_node" uuid,
	"directions_a_to_b" text NOT NULL,
	"directions_b_to_a" text NOT NULL,
	"transition_type" "edge_type" DEFAULT 'walking' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_accessible" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campus_floor_nodes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campus_node_id" uuid NOT NULL,
	"floor_map_id" uuid NOT NULL,
	"name" text NOT NULL,
	"node_type" "node_type" NOT NULL,
	"is_accessible" boolean DEFAULT true NOT NULL,
	"pos_x" double precision,
	"pos_y" double precision,
	"placed" boolean GENERATED ALWAYS AS (pos_x IS NOT NULL AND pos_y IS NOT NULL) STORED,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campus_floor_permissions" (
	"floor_map_id" uuid PRIMARY KEY NOT NULL,
	"is_public" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campus_locked_routes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"path" jsonb NOT NULL,
	"is_accessible" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campus_nodes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"node_type" "node_type" NOT NULL,
	"is_accessible" boolean DEFAULT true NOT NULL,
	"building_ref" text,
	"pos_x" double precision,
	"pos_y" double precision,
	"placed" boolean GENERATED ALWAYS AS (pos_x IS NOT NULL AND pos_y IS NOT NULL) STORED,
	"is_active" boolean DEFAULT true NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campus_nodes_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "campus_resume_nav" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"session_data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone GENERATED ALWAYS AS (created_at + INTERVAL '12 hours') STORED,
	CONSTRAINT "campus_resume_nav_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "campus_route_optimizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"triggered_by" uuid NOT NULL,
	"triggered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"constraints_in" jsonb NOT NULL,
	"changes_made" integer DEFAULT 0 NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid,
	"user_id" uuid NOT NULL,
	"advisor_id" uuid,
	"is_hostelier" boolean DEFAULT false NOT NULL,
	"checked_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"checkin_method" "checkin_method" DEFAULT 'manual' NOT NULL,
	"session_id" uuid,
	"method" "attend_method" DEFAULT 'qr_scan' NOT NULL,
	"device_hash" varchar,
	"is_override" boolean DEFAULT false NOT NULL,
	"override_reason" varchar,
	"session_feedback_id" uuid
);
--> statement-breakpoint
CREATE TABLE "event_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"strapi_doc_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"released_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_speakers" (
	"event_id" uuid NOT NULL,
	"speaker_id" uuid NOT NULL,
	"role_label" varchar(100),
	CONSTRAINT "event_speakers_event_id_speaker_id_pk" PRIMARY KEY("event_id","speaker_id")
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(200) NOT NULL,
	"description" text,
	"primary_location_id" uuid,
	"club_id" uuid,
	"series_label" text,
	"mode" "event_mode" DEFAULT 'offline' NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" "event_status" DEFAULT 'draft' NOT NULL,
	"is_live_session" boolean DEFAULT false NOT NULL,
	"capacity" smallint,
	"target_batch_year" smallint,
	"auto_publish_at" timestamp with time zone,
	"reminder_mins" smallint[],
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_ends_at_check" CHECK ("events"."ends_at" > "events"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "faculty_advisor_group_rooms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"faculty_advisor_group_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"room_node_id" uuid NOT NULL,
	"allocated_by" uuid NOT NULL,
	"allocated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notes" text,
	CONSTRAINT "uq_fa_group_room_event" UNIQUE("faculty_advisor_group_id","event_id")
);
--> statement-breakpoint
CREATE TABLE "session_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"rating" smallint NOT NULL,
	"comment" text,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_session_feedback_user" UNIQUE("session_id","user_id"),
	CONSTRAINT "session_feedback_rating_check" CHECK ("session_feedback"."rating" BETWEEN 1 AND 5),
	CONSTRAINT "session_feedback_comment_check" CHECK (char_length("session_feedback"."comment") <= 1000)
);
--> statement-breakpoint
CREATE TABLE "speakers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(150) NOT NULL,
	"designation" varchar(200),
	"organisation" varchar(150),
	"bio" text,
	"avatar_url" text,
	"is_external" boolean DEFAULT true NOT NULL,
	"linkedin_url" text,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qna_boards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(200) NOT NULL,
	"board_type" "board_type" NOT NULL,
	"event_id" uuid,
	"club_id" uuid,
	"batch_year" smallint,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qna_boards_context_check" CHECK (
    (board_type = 'college' AND event_id IS NULL AND club_id IS NULL AND batch_year IS NULL) OR
    (board_type = 'event' AND event_id IS NOT NULL AND club_id IS NULL AND batch_year IS NULL) OR
    (board_type = 'club' AND club_id IS NOT NULL AND event_id IS NULL AND batch_year IS NULL) OR
    (board_type = 'batch' AND batch_year IS NOT NULL AND event_id IS NULL AND club_id IS NULL) OR
    (board_type = 'standalone' AND event_id IS NULL AND club_id IS NULL AND batch_year IS NULL)
  )
);
--> statement-breakpoint
CREATE TABLE "question_answer_votes" (
	"answer_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "question_answer_votes_answer_id_user_id_pk" PRIMARY KEY("answer_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "question_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"question_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"content" text NOT NULL,
	"is_official" boolean DEFAULT false NOT NULL,
	"upvote_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "question_answers_content_check" CHECK (char_length("question_answers"."content") BETWEEN 5 AND 1000),
	CONSTRAINT "question_answers_upvote_check" CHECK ("question_answers"."upvote_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "question_votes" (
	"question_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "question_votes_question_id_user_id_pk" PRIMARY KEY("question_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"board_id" uuid NOT NULL,
	"student_id" uuid,
	"content" text NOT NULL,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"status" "q_status" DEFAULT 'pending' NOT NULL,
	"upvote_count" integer DEFAULT 0 NOT NULL,
	"is_anonymous" boolean DEFAULT false NOT NULL,
	"is_live_session" boolean DEFAULT false NOT NULL,
	"answer" text,
	"answered_by" uuid,
	"answered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "questions_content_check" CHECK (char_length("questions"."content") BETWEEN 5 AND 500),
	CONSTRAINT "questions_upvote_check" CHECK ("questions"."upvote_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(200) NOT NULL,
	"content" text NOT NULL,
	"category" "announcement_category" DEFAULT 'general' NOT NULL,
	"is_emergency" boolean DEFAULT false NOT NULL,
	"priority" "ann_priority" DEFAULT 'normal' NOT NULL,
	"audience" "ann_audience" DEFAULT 'all' NOT NULL,
	"program_id" uuid,
	"club_id" uuid,
	"faculty_advisor_group_id" uuid,
	"created_by" uuid NOT NULL,
	"item_description" text,
	"found_location" text,
	"contact_info" text,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"is_expired" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "announcements_expires_at_check" CHECK ("announcements"."expires_at" IS NULL OR "announcements"."expires_at" > "announcements"."published_at"),
	CONSTRAINT "chk_announcement_advisory_scope" CHECK (
    ("announcements"."audience" = 'advisory_group' AND "announcements"."faculty_advisor_group_id" IS NOT NULL) OR
    ("announcements"."audience" != 'advisory_group' AND "announcements"."faculty_advisor_group_id" IS NULL)
  )
);
--> statement-breakpoint
CREATE TABLE "cms_permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"teacher_id" uuid NOT NULL,
	"content_type" "cms_content_type" NOT NULL,
	"workflow" text DEFAULT 'approval' NOT NULL,
	"granted_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_cms_permissions" UNIQUE("teacher_id","content_type"),
	CONSTRAINT "cms_permissions_workflow_check" CHECK ("cms_permissions"."workflow" IN ('direct', 'approval'))
);
--> statement-breakpoint
CREATE TABLE "cms_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"teacher_id" uuid NOT NULL,
	"content_type" "cms_content_type" NOT NULL,
	"strapi_doc_id" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"rejection_reason" text,
	CONSTRAINT "cms_submissions_status_check" CHECK ("cms_submissions"."status" IN ('pending', 'approved', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE "content_access_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"content_ref_id" text NOT NULL,
	"content_type" text NOT NULL,
	"access_type" text NOT NULL,
	"document_name" text,
	"accessed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_content_access" UNIQUE("student_id","content_ref_id","access_type"),
	CONSTRAINT "content_access_log_type_check" CHECK ("content_access_log"."content_type" IN ('strapi_module', 'document')),
	CONSTRAINT "content_access_log_access_type_check" CHECK ("content_access_log"."access_type" IN ('viewed', 'downloaded'))
);
--> statement-breakpoint
CREATE TABLE "content_progress" (
	"student_id" uuid NOT NULL,
	"content_type" text NOT NULL,
	"content_ref_id" text NOT NULL,
	"status" "progress_status" DEFAULT 'not_started' NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"score" smallint,
	"version" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_progress_student_id_content_type_content_ref_id_pk" PRIMARY KEY("student_id","content_type","content_ref_id"),
	CONSTRAINT "content_progress_type_check" CHECK ("content_progress"."content_type" IN ('strapi_module', 'quiz')),
	CONSTRAINT "content_progress_score_check" CHECK ("content_progress"."score" BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "notification_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"announcement_id" uuid,
	"channel" "notif_channel" NOT NULL,
	"status" "notif_status" DEFAULT 'pending' NOT NULL,
	"sent_at" timestamp with time zone,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"user_id" uuid NOT NULL,
	"category" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_preferences_user_id_category_pk" PRIMARY KEY("user_id","category")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"payload" jsonb,
	"priority" "ann_priority" DEFAULT 'normal' NOT NULL,
	"is_read" boolean DEFAULT false NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "static_content_versions" (
	"key" text PRIMARY KEY NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "club_members" (
	"club_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "club_role" DEFAULT 'member' NOT NULL,
	"status" "member_status" DEFAULT 'pending' NOT NULL,
	"joined_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "club_members_club_id_user_id_pk" PRIMARY KEY("club_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "clubs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(150) NOT NULL,
	"faculty_incharge" uuid,
	"description" text,
	"logo_url" text,
	"banner_url" text,
	"category" text,
	"founded_year" smallint,
	"instagram_url" text,
	"website_url" text,
	"strapi_page_id" text,
	"meeting_location_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clubs_category_check" CHECK ("clubs"."category" IN ('technical','cultural','sports','social','academic','professional','other'))
);
--> statement-breakpoint
CREATE TABLE "attendx_disputes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"teacher_note" text,
	"status" "dispute_status" DEFAULT 'pending' NOT NULL,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_attendx_dispute" UNIQUE("session_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "attendx_nonce_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"nonce" varchar NOT NULL,
	"device_hash" varchar,
	"consumed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendx_overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"faculty_id" uuid NOT NULL,
	"reason" varchar NOT NULL,
	"attendance_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendx_scan_summary" (
	"session_id" uuid PRIMARY KEY NOT NULL,
	"total_attempts" integer DEFAULT 0 NOT NULL,
	"success_count" integer DEFAULT 0 NOT NULL,
	"qr_expired" integer DEFAULT 0 NOT NULL,
	"nonce_invalid" integer DEFAULT 0 NOT NULL,
	"device_conflict" integer DEFAULT 0 NOT NULL,
	"hmac_invalid" integer DEFAULT 0 NOT NULL,
	"window_closed" integer DEFAULT 0 NOT NULL,
	"network_timeout" integer DEFAULT 0 NOT NULL,
	"other_failures" integer DEFAULT 0 NOT NULL,
	"avg_response_ms" numeric(8, 2),
	"flushed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendx_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid,
	"faculty_id" uuid NOT NULL,
	"mode" "session_mode" NOT NULL,
	"label" varchar NOT NULL,
	"qr_refresh_secs" smallint DEFAULT 10 NOT NULL,
	"window_minutes" smallint NOT NULL,
	"grace_secs" smallint DEFAULT 3 NOT NULL,
	"dispute_window_secs" smallint DEFAULT 300 NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"undo_deadline" timestamp with time zone GENERATED ALWAYS AS (started_at + INTERVAL '30 seconds') STORED,
	"dispute_deadline" timestamp with time zone GENERATED ALWAYS AS (ended_at + make_interval(secs=>dispute_window_secs)) STORED,
	"is_finalised" boolean DEFAULT false NOT NULL,
	"flush_status" "flush_status" DEFAULT 'active' NOT NULL,
	"flush_scheduled_at" timestamp with time zone,
	"flushed_at" timestamp with time zone,
	"feedback_enabled" boolean DEFAULT true NOT NULL,
	"warn_threshold" smallint,
	"session_slot" text,
	"faculty_advisor_group_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendx_sessions_warn_threshold_check" CHECK ("attendx_sessions"."warn_threshold" BETWEEN 0 AND 100),
	CONSTRAINT "attendx_sessions_slot_check" CHECK ("attendx_sessions"."session_slot" IN ('morning','evening','full_day','custom')),
	CONSTRAINT "chk_session_mode" CHECK (
    ("attendx_sessions"."mode" = 'class' AND "attendx_sessions"."event_id" IS NULL AND "attendx_sessions"."session_slot" IS NOT NULL AND "attendx_sessions"."faculty_advisor_group_id" IS NOT NULL) OR
    ("attendx_sessions"."mode" = 'event' AND "attendx_sessions"."event_id" IS NOT NULL AND "attendx_sessions"."session_slot" IS NULL)
  )
);
--> statement-breakpoint
CREATE TABLE "session_display_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"granted_to" uuid NOT NULL,
	"granted_by" uuid NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "uq_session_display_grant" UNIQUE("session_id","granted_to")
);
--> statement-breakpoint
CREATE TABLE "quiz_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"session_question_id" uuid NOT NULL,
	"student_id" uuid,
	"selected_option_id" text NOT NULL,
	"is_correct" boolean NOT NULL,
	"time_taken_ms" integer NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_quiz_session_question_student" UNIQUE("session_question_id","student_id"),
	CONSTRAINT "quiz_answers_time_taken_check" CHECK ("quiz_answers"."time_taken_ms" >= 0)
);
--> statement-breakpoint
CREATE TABLE "quiz_participants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"student_id" uuid,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"final_score" smallint,
	"final_rank" smallint,
	CONSTRAINT "uq_quiz_session_student" UNIQUE("session_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "quiz_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_id" uuid NOT NULL,
	"category" text NOT NULL,
	"event_id" uuid,
	"body" text NOT NULL,
	"options" jsonb NOT NULL,
	"correct_option_id" text NOT NULL,
	"explanation" text,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"source" "quiz_source" DEFAULT 'library' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quiz_questions_body_check" CHECK (char_length("quiz_questions"."body") >= 10),
	CONSTRAINT "quiz_questions_options_check" CHECK (jsonb_array_length("quiz_questions"."options") >= 2)
);
--> statement-breakpoint
CREATE TABLE "quiz_session_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"time_limit_secs" smallint,
	"status" "quiz_question_status" DEFAULT 'queued' NOT NULL,
	"activated_at" timestamp with time zone,
	"locked_at" timestamp with time zone,
	"revealed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_quiz_session_position" UNIQUE("session_id","position")
);
--> statement-breakpoint
CREATE TABLE "quiz_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_id" uuid NOT NULL,
	"event_id" uuid,
	"attendx_session_id" uuid,
	"event_document_id" uuid,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"session_code" varchar(6) NOT NULL,
	"allowed_program_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" "quiz_session_status" DEFAULT 'waiting' NOT NULL,
	"leaderboard_reveal_top_n" smallint DEFAULT 5 NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quiz_sessions_session_code_unique" UNIQUE("session_code"),
	CONSTRAINT "quiz_sessions_reveal_top_check" CHECK ("quiz_sessions"."leaderboard_reveal_top_n" BETWEEN 1 AND 50)
);
--> statement-breakpoint
CREATE TABLE "ai_query_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"natural_language_query" text NOT NULL,
	"generated_sql" text NOT NULL,
	"was_executed" boolean DEFAULT false NOT NULL,
	"rejection_reason" text,
	"row_count_returned" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "antiragging_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_id" uuid,
	"is_anonymous" boolean DEFAULT false NOT NULL,
	"content" text NOT NULL,
	"status" text DEFAULT 'submitted' NOT NULL,
	"handled_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "antiragging_reports_status_check" CHECK ("antiragging_reports"."status" IN ('submitted','under_review','resolved','escalated'))
);
--> statement-breakpoint
CREATE TABLE "app_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"category" "app_feedback_category" NOT NULL,
	"subject" varchar(200),
	"description" text NOT NULL,
	"screenshot_url" text,
	"screen_context" text,
	"app_version" text,
	"status" text DEFAULT 'open' NOT NULL,
	"admin_response" text,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_feedback_description_check" CHECK (char_length("app_feedback"."description") >= 10),
	CONSTRAINT "app_feedback_status_check" CHECK ("app_feedback"."status" IN ('open','in_review','resolved','wont_fix','duplicate'))
);
--> statement-breakpoint
CREATE TABLE "app_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version_code" integer NOT NULL,
	"version_name" varchar(20) NOT NULL,
	"platform" text NOT NULL,
	"min_supported" integer NOT NULL,
	"force_update" boolean DEFAULT false NOT NULL,
	"release_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_versions_version_code_unique" UNIQUE("version_code"),
	CONSTRAINT "app_versions_platform_check" CHECK ("app_versions"."platform" IN ('android','ios'))
);
--> statement-breakpoint
CREATE TABLE "data_import_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"initiated_by" uuid NOT NULL,
	"table_name" text NOT NULL,
	"file_url" text NOT NULL,
	"mode" text NOT NULL,
	"target_columns" text[],
	"status" text DEFAULT 'pending' NOT NULL,
	"total_rows" integer,
	"success_rows" integer,
	"failed_rows" integer,
	"error_log" jsonb,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "data_import_jobs_mode_check" CHECK ("data_import_jobs"."mode" IN ('import_append','import_overwrite','import_update','export','bulk_update')),
	CONSTRAINT "data_import_jobs_status_check" CHECK ("data_import_jobs"."status" IN ('pending','processing','completed','failed','partial'))
);
--> statement-breakpoint
CREATE TABLE "direct_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sender_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"subject" varchar(200),
	"body" text NOT NULL,
	"priority" "ann_priority" DEFAULT 'normal' NOT NULL,
	"is_read" boolean DEFAULT false NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "file_upload_policies" (
	"category" text PRIMARY KEY NOT NULL,
	"allowed_mime_types" text[] NOT NULL,
	"max_size_mb" integer NOT NULL,
	"storage_path_prefix" text NOT NULL,
	"requires_admin" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "induction_marks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"academic_year" smallint NOT NULL,
	"attendance_pts" smallint DEFAULT 0 NOT NULL,
	"report_pts" smallint DEFAULT 0 NOT NULL,
	"mcq_pts" smallint DEFAULT 0 NOT NULL,
	"total_pts" smallint GENERATED ALWAYS AS (attendance_pts + report_pts + mcq_pts) STORED,
	"finalized" boolean DEFAULT false NOT NULL,
	"quiz_session_id" uuid,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_induction_marks_student_year" UNIQUE("student_id","academic_year"),
	CONSTRAINT "induction_marks_attendance_check" CHECK ("induction_marks"."attendance_pts" BETWEEN 0 AND 25),
	CONSTRAINT "induction_marks_report_check" CHECK ("induction_marks"."report_pts" BETWEEN 0 AND 25),
	CONSTRAINT "induction_marks_mcq_check" CHECK ("induction_marks"."mcq_pts" BETWEEN 0 AND 50)
);
--> statement-breakpoint
CREATE TABLE "ai_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" varchar(10) NOT NULL,
	"content" text NOT NULL,
	"context_snapshot" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_conversations_role_check" CHECK ("ai_conversations"."role" IN ('user','assistant'))
);
--> statement-breakpoint
CREATE TABLE "class_attendance_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"student_sic" text NOT NULL,
	"student_id" uuid,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"method" text NOT NULL,
	CONSTRAINT "class_attendance_records_method_check" CHECK ("class_attendance_records"."method" IN ('id_entry','biometric','scan'))
);
--> statement-breakpoint
CREATE TABLE "class_attendance_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"teacher_id" uuid,
	"teacher_sic" text,
	"subject_code" text NOT NULL,
	"room_no" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"transfer_status" text DEFAULT 'pending' NOT NULL,
	"transferred_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "class_attendance_sessions_transfer_status_check" CHECK ("class_attendance_sessions"."transfer_status" IN ('pending','transferred','rejected'))
);
--> statement-breakpoint
CREATE TABLE "class_enrollment_cache" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_key" text NOT NULL,
	"subject_name" text NOT NULL,
	"room_no" text,
	"teacher_username" text,
	"time_slot" timestamp with time zone NOT NULL,
	"enrolled_rolls" jsonb NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"semester" smallint NOT NULL,
	"academic_year" smallint NOT NULL,
	CONSTRAINT "class_enrollment_cache_session_key_unique" UNIQUE("session_key")
);
--> statement-breakpoint
CREATE TABLE "floor_assistant_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sender_id" uuid NOT NULL,
	"floor_map_id" uuid NOT NULL,
	"message" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"acknowledged_by" uuid,
	"acknowledged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "floor_assistant_alerts_status_check" CHECK ("floor_assistant_alerts"."status" IN ('open','acknowledged','resolved'))
);
--> statement-breakpoint
CREATE TABLE "password_reset_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone DEFAULT NOW() + INTERVAL '15 minutes' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "password_reset_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "point_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"points_delta" integer NOT NULL,
	"reason" "point_reason" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_passkeys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"credential_id" text NOT NULL,
	"public_key" text NOT NULL,
	"device_label" text,
	"sign_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "user_passkeys_credential_id_unique" UNIQUE("credential_id")
);
--> statement-breakpoint
CREATE TABLE "user_points" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"last_activity" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_points_check" CHECK ("user_points"."points" >= 0)
);
--> statement-breakpoint
ALTER TABLE "guests" ADD CONSTRAINT "guests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_change_audit" ADD CONSTRAINT "role_change_audit_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_change_audit" ADD CONSTRAINT "role_change_audit_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff" ADD CONSTRAINT "staff_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teachers" ADD CONSTRAINT "teachers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teachers" ADD CONSTRAINT "teachers_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_representatives" ADD CONSTRAINT "class_representatives_student_id_students_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_representatives" ADD CONSTRAINT "class_representatives_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_representatives" ADD CONSTRAINT "class_representatives_assigned_by_teachers_user_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."teachers"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_volunteers" ADD CONSTRAINT "event_volunteers_student_id_students_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_volunteers" ADD CONSTRAINT "event_volunteers_assigned_by_teachers_user_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."teachers"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faculty_advisor_groups" ADD CONSTRAINT "faculty_advisor_groups_advisor_head_id_teachers_user_id_fk" FOREIGN KEY ("advisor_head_id") REFERENCES "public"."teachers"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faculty_advisor_groups" ADD CONSTRAINT "faculty_advisor_groups_faculty_advisor_id_teachers_user_id_fk" FOREIGN KEY ("faculty_advisor_id") REFERENCES "public"."teachers"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faculty_advisor_groups" ADD CONSTRAINT "faculty_advisor_groups_student_mentor_id_students_user_id_fk" FOREIGN KEY ("student_mentor_id") REFERENCES "public"."students"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "semester_advance_log" ADD CONSTRAINT "semester_advance_log_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "semester_advance_log" ADD CONSTRAINT "semester_advance_log_advanced_by_users_id_fk" FOREIGN KEY ("advanced_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_edge_preferences" ADD CONSTRAINT "campus_edge_preferences_edge_id_campus_edges_id_fk" FOREIGN KEY ("edge_id") REFERENCES "public"."campus_edges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_edge_shapes" ADD CONSTRAINT "campus_edge_shapes_edge_id_campus_edges_id_fk" FOREIGN KEY ("edge_id") REFERENCES "public"."campus_edges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_edges" ADD CONSTRAINT "campus_edges_node_a_campus_nodes_id_fk" FOREIGN KEY ("node_a") REFERENCES "public"."campus_nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_edges" ADD CONSTRAINT "campus_edges_node_b_campus_nodes_id_fk" FOREIGN KEY ("node_b") REFERENCES "public"."campus_nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_floor_edge_costs" ADD CONSTRAINT "campus_floor_edge_costs_floor_edge_id_campus_floor_edges_id_fk" FOREIGN KEY ("floor_edge_id") REFERENCES "public"."campus_floor_edges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_floor_edge_shapes" ADD CONSTRAINT "campus_floor_edge_shapes_floor_edge_id_campus_floor_edges_id_fk" FOREIGN KEY ("floor_edge_id") REFERENCES "public"."campus_floor_edges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_floor_edges" ADD CONSTRAINT "campus_floor_edges_floor_node_a_campus_floor_nodes_id_fk" FOREIGN KEY ("floor_node_a") REFERENCES "public"."campus_floor_nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_floor_edges" ADD CONSTRAINT "campus_floor_edges_floor_node_b_campus_floor_nodes_id_fk" FOREIGN KEY ("floor_node_b") REFERENCES "public"."campus_floor_nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_floor_edges" ADD CONSTRAINT "campus_floor_edges_stairwell_node_campus_nodes_id_fk" FOREIGN KEY ("stairwell_node") REFERENCES "public"."campus_nodes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_floor_nodes" ADD CONSTRAINT "campus_floor_nodes_campus_node_id_campus_nodes_id_fk" FOREIGN KEY ("campus_node_id") REFERENCES "public"."campus_nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_floor_nodes" ADD CONSTRAINT "campus_floor_nodes_floor_map_id_campus_floor_assets_id_fk" FOREIGN KEY ("floor_map_id") REFERENCES "public"."campus_floor_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_floor_permissions" ADD CONSTRAINT "campus_floor_permissions_floor_map_id_campus_floor_assets_id_fk" FOREIGN KEY ("floor_map_id") REFERENCES "public"."campus_floor_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_locked_routes" ADD CONSTRAINT "campus_locked_routes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_resume_nav" ADD CONSTRAINT "campus_resume_nav_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campus_route_optimizations" ADD CONSTRAINT "campus_route_optimizations_triggered_by_users_id_fk" FOREIGN KEY ("triggered_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_user_id_students_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."students"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_advisor_id_teachers_user_id_fk" FOREIGN KEY ("advisor_id") REFERENCES "public"."teachers"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_session_feedback_id_session_feedback_id_fk" FOREIGN KEY ("session_feedback_id") REFERENCES "public"."session_feedback"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_documents" ADD CONSTRAINT "event_documents_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_documents" ADD CONSTRAINT "event_documents_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_speakers" ADD CONSTRAINT "event_speakers_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_speakers" ADD CONSTRAINT "event_speakers_speaker_id_speakers_id_fk" FOREIGN KEY ("speaker_id") REFERENCES "public"."speakers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_primary_location_id_campus_nodes_id_fk" FOREIGN KEY ("primary_location_id") REFERENCES "public"."campus_nodes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faculty_advisor_group_rooms" ADD CONSTRAINT "faculty_advisor_group_rooms_faculty_advisor_group_id_faculty_advisor_groups_id_fk" FOREIGN KEY ("faculty_advisor_group_id") REFERENCES "public"."faculty_advisor_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faculty_advisor_group_rooms" ADD CONSTRAINT "faculty_advisor_group_rooms_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faculty_advisor_group_rooms" ADD CONSTRAINT "faculty_advisor_group_rooms_room_node_id_campus_floor_nodes_id_fk" FOREIGN KEY ("room_node_id") REFERENCES "public"."campus_floor_nodes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faculty_advisor_group_rooms" ADD CONSTRAINT "faculty_advisor_group_rooms_allocated_by_users_id_fk" FOREIGN KEY ("allocated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_feedback" ADD CONSTRAINT "session_feedback_user_id_students_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."students"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "speakers" ADD CONSTRAINT "speakers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qna_boards" ADD CONSTRAINT "qna_boards_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qna_boards" ADD CONSTRAINT "qna_boards_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_answer_votes" ADD CONSTRAINT "question_answer_votes_answer_id_question_answers_id_fk" FOREIGN KEY ("answer_id") REFERENCES "public"."question_answers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_answer_votes" ADD CONSTRAINT "question_answer_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_answers" ADD CONSTRAINT "question_answers_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_answers" ADD CONSTRAINT "question_answers_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_votes" ADD CONSTRAINT "question_votes_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_votes" ADD CONSTRAINT "question_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_board_id_qna_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."qna_boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_student_id_students_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_answered_by_teachers_user_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."teachers"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_faculty_advisor_group_id_faculty_advisor_groups_id_fk" FOREIGN KEY ("faculty_advisor_group_id") REFERENCES "public"."faculty_advisor_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_permissions" ADD CONSTRAINT "cms_permissions_teacher_id_teachers_user_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_permissions" ADD CONSTRAINT "cms_permissions_granted_by_teachers_user_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."teachers"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_submissions" ADD CONSTRAINT "cms_submissions_teacher_id_teachers_user_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_submissions" ADD CONSTRAINT "cms_submissions_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_access_log" ADD CONSTRAINT "content_access_log_student_id_students_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_progress" ADD CONSTRAINT "content_progress_student_id_students_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_log" ADD CONSTRAINT "notification_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_log" ADD CONSTRAINT "notification_log_announcement_id_announcements_id_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."announcements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_members" ADD CONSTRAINT "club_members_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_members" ADD CONSTRAINT "club_members_user_id_students_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."students"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_faculty_incharge_teachers_user_id_fk" FOREIGN KEY ("faculty_incharge") REFERENCES "public"."teachers"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_meeting_location_id_campus_nodes_id_fk" FOREIGN KEY ("meeting_location_id") REFERENCES "public"."campus_nodes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendx_disputes" ADD CONSTRAINT "attendx_disputes_session_id_attendx_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."attendx_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendx_disputes" ADD CONSTRAINT "attendx_disputes_student_id_students_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendx_disputes" ADD CONSTRAINT "attendx_disputes_resolved_by_teachers_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."teachers"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendx_nonce_log" ADD CONSTRAINT "attendx_nonce_log_session_id_attendx_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."attendx_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendx_overrides" ADD CONSTRAINT "attendx_overrides_session_id_attendx_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."attendx_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendx_overrides" ADD CONSTRAINT "attendx_overrides_student_id_students_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendx_overrides" ADD CONSTRAINT "attendx_overrides_faculty_id_users_id_fk" FOREIGN KEY ("faculty_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendx_overrides" ADD CONSTRAINT "attendx_overrides_attendance_id_attendance_id_fk" FOREIGN KEY ("attendance_id") REFERENCES "public"."attendance"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendx_scan_summary" ADD CONSTRAINT "attendx_scan_summary_session_id_attendx_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."attendx_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendx_sessions" ADD CONSTRAINT "attendx_sessions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendx_sessions" ADD CONSTRAINT "attendx_sessions_faculty_id_teachers_user_id_fk" FOREIGN KEY ("faculty_id") REFERENCES "public"."teachers"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendx_sessions" ADD CONSTRAINT "attendx_sessions_faculty_advisor_group_id_faculty_advisor_groups_id_fk" FOREIGN KEY ("faculty_advisor_group_id") REFERENCES "public"."faculty_advisor_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_display_grants" ADD CONSTRAINT "session_display_grants_session_id_attendx_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."attendx_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_display_grants" ADD CONSTRAINT "session_display_grants_granted_to_users_id_fk" FOREIGN KEY ("granted_to") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_display_grants" ADD CONSTRAINT "session_display_grants_granted_by_teachers_user_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."teachers"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_answers" ADD CONSTRAINT "quiz_answers_session_id_quiz_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."quiz_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_answers" ADD CONSTRAINT "quiz_answers_session_question_id_quiz_session_questions_id_fk" FOREIGN KEY ("session_question_id") REFERENCES "public"."quiz_session_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_answers" ADD CONSTRAINT "quiz_answers_student_id_students_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_participants" ADD CONSTRAINT "quiz_participants_session_id_quiz_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."quiz_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_participants" ADD CONSTRAINT "quiz_participants_student_id_students_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_host_id_teachers_user_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."teachers"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_session_questions" ADD CONSTRAINT "quiz_session_questions_session_id_quiz_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."quiz_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_session_questions" ADD CONSTRAINT "quiz_session_questions_question_id_quiz_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."quiz_questions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_sessions" ADD CONSTRAINT "quiz_sessions_host_id_teachers_user_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."teachers"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_sessions" ADD CONSTRAINT "quiz_sessions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_sessions" ADD CONSTRAINT "quiz_sessions_attendx_session_id_attendx_sessions_id_fk" FOREIGN KEY ("attendx_session_id") REFERENCES "public"."attendx_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_sessions" ADD CONSTRAINT "quiz_sessions_event_document_id_event_documents_id_fk" FOREIGN KEY ("event_document_id") REFERENCES "public"."event_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_query_log" ADD CONSTRAINT "ai_query_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "antiragging_reports" ADD CONSTRAINT "antiragging_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "antiragging_reports" ADD CONSTRAINT "antiragging_reports_handled_by_users_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_feedback" ADD CONSTRAINT "app_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_feedback" ADD CONSTRAINT "app_feedback_resolved_by_teachers_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."teachers"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_import_jobs" ADD CONSTRAINT "data_import_jobs_initiated_by_users_id_fk" FOREIGN KEY ("initiated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "direct_messages" ADD CONSTRAINT "direct_messages_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "direct_messages" ADD CONSTRAINT "direct_messages_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "induction_marks" ADD CONSTRAINT "induction_marks_student_id_students_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "induction_marks" ADD CONSTRAINT "induction_marks_quiz_session_id_quiz_sessions_id_fk" FOREIGN KEY ("quiz_session_id") REFERENCES "public"."quiz_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "induction_marks" ADD CONSTRAINT "induction_marks_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_attendance_records" ADD CONSTRAINT "class_attendance_records_session_id_class_attendance_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."class_attendance_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_attendance_records" ADD CONSTRAINT "class_attendance_records_student_id_students_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_attendance_sessions" ADD CONSTRAINT "class_attendance_sessions_teacher_id_teachers_user_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "floor_assistant_alerts" ADD CONSTRAINT "floor_assistant_alerts_sender_id_students_user_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."students"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "floor_assistant_alerts" ADD CONSTRAINT "floor_assistant_alerts_floor_map_id_campus_floor_assets_id_fk" FOREIGN KEY ("floor_map_id") REFERENCES "public"."campus_floor_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "floor_assistant_alerts" ADD CONSTRAINT "floor_assistant_alerts_acknowledged_by_users_id_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "point_events" ADD CONSTRAINT "point_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_passkeys" ADD CONSTRAINT "user_passkeys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_points" ADD CONSTRAINT "user_points_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_one_official_answer" ON "question_answers" USING btree ("question_id") WHERE "question_answers"."is_official" = TRUE;