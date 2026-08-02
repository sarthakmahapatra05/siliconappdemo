import { Hono } from 'hono';
import { db } from '../db';
import { facultyAdvisorGroups } from '../../db/schema/03_subroles';
import { students, users, teachers } from '../../db/schema/02_auth';
import { attendxSessions } from '../../db/schema/09_attendx';
import { attendance } from '../../db/schema/05_events';
import { eq, or, inArray } from 'drizzle-orm';
import { jwtMiddleware, roleMiddleware } from '../middleware/auth';

const facultyRoutes = new Hono();
facultyRoutes.use('*', jwtMiddleware(), roleMiddleware(['teacher', 'admin', 'developer', 'student_mentor']));

facultyRoutes.get('/sessions', async (c) => {
  const user = c.get('user');
  
  let group;
  if (user.role === 'student_mentor') {
    group = await db.select().from(facultyAdvisorGroups).where(
      eq(facultyAdvisorGroups.student_mentor_id, user.uid)
    ).limit(1);
  } else {
    group = await db.select().from(facultyAdvisorGroups).where(
      or(eq(facultyAdvisorGroups.faculty_advisor_id, user.uid), eq(facultyAdvisorGroups.advisor_head_id, user.uid))
    ).limit(1);
  }

  if (!group.length) {
    if (user.role === 'student_mentor') return c.json({ sessions: [] });
    // Return all sessions for testing if no group assigned
    const sessions = await db.select().from(attendxSessions).where(eq(attendxSessions.faculty_id, user.uid));
    return c.json({ sessions });
  }

  const sessions = await db.select().from(attendxSessions).where(eq(attendxSessions.faculty_advisor_group_id, group[0].id));
  return c.json({ sessions });
});

facultyRoutes.post('/sessions', async (c) => {
  try {
    const user = c.get('user');
    if (user.role === 'student_mentor') {
      return c.json({ error: 'Student mentors cannot create sessions' }, 403);
    }
    const { label, expected_headcount, type, room } = await c.req.json();
    
    // Find fa group for user
    const group = await db.select().from(facultyAdvisorGroups).where(
      or(eq(facultyAdvisorGroups.faculty_advisor_id, user.uid), eq(facultyAdvisorGroups.advisor_head_id, user.uid))
    ).limit(1);

    const [newSession] = await db.insert(attendxSessions).values({
      faculty_id: user.uid,
      mode: 'class',
      label: label || room || 'Session',
      window_minutes: 60,
      session_slot: 'morning',
      faculty_advisor_group_id: group.length ? group[0].id : null,
      warn_threshold: expected_headcount || 50
    }).returning();

    return c.json({ success: true, session: newSession });
  } catch (err: any) {
    console.error('Create session error:', err);
    return c.json({ error: 'Failed to create session' }, 500);
  }
});

facultyRoutes.put('/sessions/:id', async (c) => {
  try {
    const user = c.get('user');
    if (user.role === 'student_mentor') {
      return c.json({ error: 'Student mentors cannot update sessions' }, 403);
    }
    const id = c.req.param('id');
    const { label, expected_headcount, room } = await c.req.json();

    const [updated] = await db.update(attendxSessions).set({
      label: label || room || 'Session',
      warn_threshold: expected_headcount || 50,
      updated_at: new Date()
    }).where(eq(attendxSessions.id, id)).returning();

    return c.json({ success: true, session: updated });
  } catch (err: any) {
    console.error('Update session error:', err);
    return c.json({ error: 'Failed to update session' }, 500);
  }
});

facultyRoutes.delete('/sessions/:id', async (c) => {
  try {
    const user = c.get('user');
    if (user.role === 'student_mentor') {
      return c.json({ error: 'Student mentors cannot delete sessions' }, 403);
    }
    const id = c.req.param('id');
    await db.delete(attendxSessions).where(eq(attendxSessions.id, id));
    return c.json({ success: true });
  } catch (err: any) {
    console.error('Delete session error:', err);
    return c.json({ error: 'Failed to delete session' }, 500);
  }
});

facultyRoutes.get('/attendance/session/:id', async (c) => {
  const user = c.get('user');
  const sessionId = c.req.param('id');
  
  let group;
  if (user.role === 'student_mentor') {
    group = await db.select().from(facultyAdvisorGroups).where(
      eq(facultyAdvisorGroups.student_mentor_id, user.uid)
    ).limit(1);
  } else {
    group = await db.select().from(facultyAdvisorGroups).where(
      or(eq(facultyAdvisorGroups.faculty_advisor_id, user.uid), eq(facultyAdvisorGroups.advisor_head_id, user.uid))
    ).limit(1);
  }

  if (!group.length) return c.json({ error: 'No group assigned' }, 403);

  const groupStudents = await db.select({
    id: students.user_id,
    display_name: students.display_name,
    sic_number: users.username
  }).from(students)
    .innerJoin(users, eq(users.id, students.user_id))
    .where(eq(students.faculty_advisor_group_id, group[0].id));

  const sessionAttendance = await db.select().from(attendance)
    .where(eq(attendance.session_id, sessionId));
  
  const attendedStudentIds = new Set(sessionAttendance.map(a => a.user_id));

  const results = groupStudents.map(s => ({
    ...s,
    present: attendedStudentIds.has(s.id)
  }));
  return c.json({ students: results });
});

facultyRoutes.get('/attendance/aggregate', async (c) => {
  const user = c.get('user');
  
  let group;
  if (user.role === 'student_mentor') {
    group = await db.select().from(facultyAdvisorGroups).where(
      eq(facultyAdvisorGroups.student_mentor_id, user.uid)
    ).limit(1);
  } else {
    group = await db.select().from(facultyAdvisorGroups).where(
      or(eq(facultyAdvisorGroups.faculty_advisor_id, user.uid), eq(facultyAdvisorGroups.advisor_head_id, user.uid))
    ).limit(1);
  }

  if (!group.length) return c.json({ error: 'No group assigned' }, 403);

  const sessions = await db.select().from(attendxSessions).where(eq(attendxSessions.faculty_advisor_group_id, group[0].id));
  
  const groupStudents = await db.select({
    id: students.user_id,
    display_name: students.display_name,
    sic_number: users.username
  }).from(students)
    .innerJoin(users, eq(users.id, students.user_id))
    .where(eq(students.faculty_advisor_group_id, group[0].id));

  const sessionIds = sessions.map(s => s.id);
  const allAttendance = sessionIds.length > 0 ? await db.select().from(attendance).where(inArray(attendance.session_id, sessionIds)) : [];

  const studentMap = new Map();
  groupStudents.forEach(s => studentMap.set(s.id, { ...s, totalAttended: 0 }));

  allAttendance.forEach(a => {
    if (studentMap.has(a.user_id)) {
      studentMap.get(a.user_id).totalAttended++;
    }
  });

  return c.json({
    totalSessionsHeld: sessions.length,
    students: Array.from(studentMap.values())
  });
});

export default facultyRoutes;
