import { Hono } from 'hono';
import { db } from '../db';
import { facultyAdvisorGroups } from '../../db/schema/03_subroles';
import { students, users, teachers } from '../../db/schema/02_auth';
import { attendxSessions } from '../../db/schema/09_attendx';
import { attendance } from '../../db/schema/05_events';
import { eq, or, inArray } from 'drizzle-orm';
import { jwtMiddleware, roleMiddleware } from '../middleware/auth';

const facultyRoutes = new Hono();
facultyRoutes.use('*', jwtMiddleware(), roleMiddleware(['teacher']));

facultyRoutes.get('/sessions', async (c) => {
  const user = c.get('user');
  
  const group = await db.select().from(facultyAdvisorGroups).where(
    or(eq(facultyAdvisorGroups.faculty_advisor_id, user.uid), eq(facultyAdvisorGroups.advisor_head_id, user.uid))
  ).limit(1);

  if (!group.length) return c.json({ sessions: [] });

  const sessions = await db.select().from(attendxSessions).where(eq(attendxSessions.faculty_advisor_group_id, group[0].id));
  return c.json({ sessions });
});

facultyRoutes.get('/attendance/session/:id', async (c) => {
  const user = c.get('user');
  const sessionId = c.req.param('id');
  
  const group = await db.select().from(facultyAdvisorGroups).where(
    or(eq(facultyAdvisorGroups.faculty_advisor_id, user.uid), eq(facultyAdvisorGroups.advisor_head_id, user.uid))
  ).limit(1);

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
  
  const group = await db.select().from(facultyAdvisorGroups).where(
    or(eq(facultyAdvisorGroups.faculty_advisor_id, user.uid), eq(facultyAdvisorGroups.advisor_head_id, user.uid))
  ).limit(1);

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
