/**
 * seedAll.ts — the canonical seed for the demo environment.
 *
 * Supersedes `src/seedAdmins.ts` (which cannot succeed — it writes
 * `user_type: 'admin'` against the pgEnum ["student","teacher","guest","staff"])
 * and `scripts/seed_admin.ts` (admin only).
 *
 * Idempotent: every insert is guarded by an existence check, so it is safe to
 * re-run after a redeploy or a `POST /api/system/db/reset`.
 *
 * Run with:  npm run db:seed
 *
 * Passwords can be overridden per-account with SEED_ADMIN_PASSWORD,
 * SEED_TEACHER_PASSWORD and SEED_STUDENT_PASSWORD. Those only apply to
 * accounts being created; to change passwords on accounts that already exist,
 * re-run once with SEED_RESET_PASSWORDS=true.
 */

import { db } from './db';
import {
  users,
  students,
  teachers,
  staff,
  programs,
} from '../db/schema/02_auth';
import { events } from '../db/schema/05_events';
import { quizQuestions } from '../db/schema/10_quiz';
import { eq, and } from 'drizzle-orm';
import * as bcrypt from 'bcryptjs';
import 'dotenv/config';

const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Admin@2026';
const TEACHER_PASSWORD = process.env.SEED_TEACHER_PASSWORD || 'Teacher@2026';
const STUDENT_PASSWORD = process.env.SEED_STUDENT_PASSWORD || 'Student@2026';

/**
 * Normally an existing account is left alone, so re-running the seed never
 * resets a password someone has since changed. But the database is usually
 * seeded *before* SEED_*_PASSWORD is configured — in which case those
 * variables would silently do nothing, leaving the published default
 * passwords live on a public URL.
 *
 * Set SEED_RESET_PASSWORDS=true for one run to force the three seeded
 * accounts back to the configured passwords. Deleting and re-inserting them
 * is not an option: events.created_by references users with ON DELETE
 * RESTRICT, so the seeded event pins the admin row in place.
 */
const RESET_PASSWORDS = process.env.SEED_RESET_PASSWORDS === 'true';

type NewUser = {
  username: string;
  email: string;
  password: string;
  mobile_number: string;
  user_type: 'student' | 'teacher' | 'guest' | 'staff';
};

/**
 * Inserts a users row if the username is free, and returns its id either way.
 * Returns `created: false` when the account already existed, so a re-run does
 * not reset a password someone has since changed — unless SEED_RESET_PASSWORDS
 * is set, in which case the stored hash is updated in place.
 */
async function upsertUser(
  u: NewUser
): Promise<{ id: string; created: boolean; reset: boolean }> {
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.username, u.username))
    .limit(1);

  if (existing) {
    if (RESET_PASSWORDS) {
      await db
        .update(users)
        .set({ password_hash: await bcrypt.hash(u.password, 10) })
        .where(eq(users.id, existing.id));
      return { id: existing.id, created: false, reset: true };
    }
    return { id: existing.id, created: false, reset: false };
  }

  const password_hash = await bcrypt.hash(u.password, 10);
  const [row] = await db
    .insert(users)
    .values({
      username: u.username,
      email: u.email,
      password_hash,
      mobile_number: u.mobile_number,
      user_type: u.user_type,
      is_active: true,
    })
    .returning({ id: users.id });

  return { id: row.id, created: true, reset: false };
}

/** Human-readable state for the run summary. */
function state(r: { created: boolean; reset: boolean }): string {
  if (r.created) return 'created';
  return r.reset ? 'password reset' : 'existed, unchanged';
}

export async function seedAll() {
  const summary: string[] = [];

  // -------------------------------------------------------------------------
  // 1. Program — students.program_id and teachers.program_id reference this.
  // -------------------------------------------------------------------------
  let [program] = await db
    .select({ id: programs.id })
    .from(programs)
    .where(and(eq(programs.degree, 'B.Tech'), eq(programs.branch, 'CSE')))
    .limit(1);

  if (!program) {
    [program] = await db
      .insert(programs)
      .values({
        degree: 'B.Tech',
        branch: 'CSE',
        program_name: 'B.Tech in Computer Science and Engineering',
        program_type: 'ug',
        duration_years: 4,
      })
      .returning({ id: programs.id });
    summary.push('program: B.Tech CSE (created)');
  } else {
    summary.push('program: B.Tech CSE (existed)');
  }

  // -------------------------------------------------------------------------
  // 2. Admin — user_type 'staff' + staff.staff_role 'admin'.
  //    Login (routes/auth.ts) derives the role from that join, which is why
  //    user_type must be 'staff' and not 'admin'.
  // -------------------------------------------------------------------------
  const admin = await upsertUser({
    username: 'head_faculty',
    email: 'head.faculty@silicon.ac.in',
    password: ADMIN_PASSWORD,
    mobile_number: '9999999997',
    user_type: 'staff',
  });

  const [existingStaff] = await db
    .select({ user_id: staff.user_id })
    .from(staff)
    .where(eq(staff.user_id, admin.id))
    .limit(1);

  if (!existingStaff) {
    await db.insert(staff).values({
      user_id: admin.id,
      display_name: 'Head Faculty',
      staff_role: 'admin',
    });
  }
  summary.push(`admin:   head_faculty (${state(admin)})`);

  // -------------------------------------------------------------------------
  // 3. Teacher — can run AttendX sessions, host quizzes, post announcements.
  // -------------------------------------------------------------------------
  const teacher = await upsertUser({
    username: 'demo_teacher',
    email: 'demo.teacher@silicon.ac.in',
    password: TEACHER_PASSWORD,
    mobile_number: '9999999996',
    user_type: 'teacher',
  });

  const [existingTeacher] = await db
    .select({ user_id: teachers.user_id })
    .from(teachers)
    .where(eq(teachers.user_id, teacher.id))
    .limit(1);

  if (!existingTeacher) {
    await db.insert(teachers).values({
      user_id: teacher.id,
      display_name: 'Dr. Demo Teacher',
      program_id: program.id,
      designation: 'Assistant Professor',
      is_faculty_advisor: true,
      is_profile_completed: true,
      profile_completed_at: new Date(),
    });
  }
  summary.push(`teacher: demo_teacher (${state(teacher)})`);

  // -------------------------------------------------------------------------
  // 4. Student — scans AttendX QRs, joins quizzes, asks questions.
  //    faculty_advisor_group_id is left null on purpose: AttendX only enforces
  //    group membership for sessions created with mode 'class' AND a group id.
  //    Default sessions are mode 'event', so this student can scan any of them.
  // -------------------------------------------------------------------------
  const student = await upsertUser({
    username: 'demo_student',
    email: 'demo.student@silicon.ac.in',
    password: STUDENT_PASSWORD,
    mobile_number: '9999999995',
    user_type: 'student',
  });

  const [existingStudent] = await db
    .select({ user_id: students.user_id })
    .from(students)
    .where(eq(students.user_id, student.id))
    .limit(1);

  if (!existingStudent) {
    await db.insert(students).values({
      user_id: student.id,
      display_name: 'Demo Student',
      batch_year: 2026,
      batch_year_end: 2030,
      section: 'A',
      roll_number: 1,
      semester: 1,
      program_id: program.id,
      gender: 'unspecified',
      is_hostelier: false,
      is_profile_completed: true,
      profile_completed_at: new Date(),
    });
  }
  summary.push(`student: demo_student (${state(student)})`);

  // -------------------------------------------------------------------------
  // 5. Demo event — required, not cosmetic: POST /api/cms/documents refuses to
  //    create a resource when no event exists ("Cannot attach doc without an
  //    event"), and the Schedule CMS renders this table.
  // -------------------------------------------------------------------------
  const [existingEvent] = await db
    .select({ id: events.id })
    .from(events)
    .limit(1);

  if (!existingEvent) {
    const startsAt = new Date();
    startsAt.setHours(startsAt.getHours() + 1, 0, 0, 0);
    const endsAt = new Date(startsAt.getTime() + 2 * 60 * 60 * 1000);

    await db.insert(events).values({
      title: 'Induction Day 1 — Orientation',
      description:
        'Welcome session for the incoming batch. Seeded for the demo environment.',
      starts_at: startsAt,
      ends_at: endsAt,
      series_label: 'Induction 2026',
      mode: 'offline',
      status: 'published',
      created_by: admin.id,
    });
    summary.push('event:   Induction Day 1 (created)');
  } else {
    summary.push('event:   already present (skipped)');
  }

  // -------------------------------------------------------------------------
  // 6. Quiz questions — so a live quiz can be hosted without typing questions
  //    in first. Authored by the teacher so they appear in their question bank.
  // -------------------------------------------------------------------------
  const [existingQuestion] = await db
    .select({ id: quizQuestions.id })
    .from(quizQuestions)
    .limit(1);

  if (!existingQuestion) {
    await db.insert(quizQuestions).values([
      {
        author_id: teacher.id,
        category: 'Induction',
        body: 'In which year was Silicon Institute of Technology founded?',
        options: [
          { id: 'a', text: '1998' },
          { id: 'b', text: '2001' },
          { id: 'c', text: '2005' },
          { id: 'd', text: '2010' },
        ],
        correct_option_id: 'b',
        explanation: 'Founded in 2001 in Bhubaneswar, Odisha.',
      },
      {
        author_id: teacher.id,
        category: 'Induction',
        body: 'Which city is the Silicon University campus located in?',
        options: [
          { id: 'a', text: 'Cuttack' },
          { id: 'b', text: 'Puri' },
          { id: 'c', text: 'Bhubaneswar' },
          { id: 'd', text: 'Rourkela' },
        ],
        correct_option_id: 'c',
        explanation: 'The campus is in Bhubaneswar.',
      },
      {
        author_id: teacher.id,
        category: 'General',
        body: 'What does the "X" in AttendX refer to?',
        options: [
          { id: 'a', text: 'The rotating QR attendance system' },
          { id: 'b', text: 'An exam module' },
          { id: 'c', text: 'The campus navigator' },
          { id: 'd', text: 'A club management tool' },
        ],
        correct_option_id: 'a',
        explanation:
          'AttendX is the HMAC-signed rotating QR attendance feature.',
      },
    ]);
    summary.push('quiz:    3 demo questions (created)');
  } else {
    summary.push('quiz:    questions already present (skipped)');
  }

  // -------------------------------------------------------------------------
  console.log('\nSeed complete:');
  for (const line of summary) console.log(`  ${line}`);
  console.log('\n  Credentials');
  console.log('  ─────────────────────────────────────────────');
  console.log(`  admin    head_faculty  / ${ADMIN_PASSWORD}`);
  console.log(`  teacher  demo_teacher  / ${TEACHER_PASSWORD}`);
  console.log(`  student  demo_student  / ${STUDENT_PASSWORD}`);
  console.log('  ─────────────────────────────────────────────');

  const stale = [admin, teacher, student].some((r) => !r.created && !r.reset);
  if (stale && !RESET_PASSWORDS) {
    console.log(
      '\n  NOTE: one or more accounts already existed, so the passwords above\n' +
      '  are what the seed WOULD use — not necessarily what is stored.\n' +
      '  Re-run with SEED_RESET_PASSWORDS=true to force them.\n'
    );
  } else {
    console.log('  Change these before sharing the URL beyond the demo.\n');
  }
}

// Run directly: `tsx src/seedAll.ts`
if (process.argv[1]?.includes('seedAll')) {
  seedAll()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
