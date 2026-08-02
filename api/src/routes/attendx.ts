import { Hono } from 'hono';
import { db } from '../db';
import * as schema from '../../db/schema/09_attendx';
import { attendance } from '../../db/schema/05_events';
import { students, users } from '../../db/schema/02_auth';
import { eq, and } from 'drizzle-orm';
import { facultyAdvisorGroups } from '../../db/schema/03_subroles';
import * as crypto from 'crypto';
import { valkey } from '../valkey';
import { jwtMiddleware } from '../middleware/auth';
import { streamSSE } from 'hono/streaming';
import Redis from 'ioredis';
import { sql } from 'drizzle-orm';

const attendxRoutes = new Hono();

attendxRoutes.post('/sessions', jwtMiddleware(), async (c) => {
  const body = await c.req.json();
  const user = c.get('user');

  if (user.role !== 'admin' && user.role !== 'teacher' && user.role !== 'developer') {
    return c.json({ error: 'Unauthorized' }, 403);
  }

  const [session] = await db.insert(schema.attendxSessions).values({
    label: body.label || 'New Session',
    mode: body.mode || 'event',
    window_minutes: body.window_minutes || 60,
    grace_secs: body.grace_secs || 3,
    dispute_window_secs: body.dispute_window_secs || 300,
    feedback_enabled: body.feedback_enabled ?? true,
    faculty_id: user.uid,
    event_id: body.event_id || null,
    session_slot: body.session_slot || null,
    faculty_advisor_group_id: body.faculty_advisor_group_id || null
  }).returning();

  await db.insert(schema.attendxScanSummary).values({
    session_id: session.id
  });

  return c.json({ success: true, session });
});

attendxRoutes.patch('/sessions/:id/close', jwtMiddleware(), async (c) => {
  const sessionId = c.req.param('id');
  
  await db.update(schema.attendxSessions)
    .set({ ended_at: sql`now()` })
    .where(eq(schema.attendxSessions.id, sessionId));

  valkey.publish(`attendx:session:${sessionId}`, JSON.stringify({ type: 'session_closed' }));

  return c.json({ success: true });
});

attendxRoutes.get('/sessions/:id/stream', jwtMiddleware(), async (c) => {
  const sessionId = c.req.param('id');
  const user = c.get('user');

  const [session] = await db.select().from(schema.attendxSessions).where(eq(schema.attendxSessions.id, sessionId));
  if (!session) return c.notFound();
  
  if (session.faculty_id !== user.uid && user.role !== 'admin' && user.role !== 'developer') {
    if (user.role === 'student_mentor') {
      const group = await db.select().from(facultyAdvisorGroups).where(eq(facultyAdvisorGroups.student_mentor_id, user.uid)).limit(1);
      if (!group.length || group[0].faculty_advisor_id !== session.faculty_id) {
        return c.json({ error: 'Unauthorized' }, 403);
      }
    } else {
      return c.json({ error: 'Unauthorized' }, 403);
    }
  }

  const subscriber = new Redis({
    host: process.env.VALKEY_HOST || '127.0.0.1',
    port: parseInt(process.env.VALKEY_PORT || '6379'),
  });

  return streamSSE(c, async (stream) => {
    subscriber.subscribe(`attendx:session:${sessionId}`);
    
    subscriber.on('message', (channel, message) => {
      if (channel === `attendx:session:${sessionId}`) {
        stream.writeSSE({
          data: message,
          event: 'update',
        });
      }
    });

    c.req.raw.signal.addEventListener('abort', () => {
      subscriber.quit();
    });
    
    while (true) {
      if (c.req.raw.signal.aborted) break;
      await stream.writeSSE({ event: 'ping', data: '1' });
      await new Promise(r => setTimeout(r, 20000));
    }
  });
});

attendxRoutes.get('/generate/:sessionId', jwtMiddleware(), async (c) => {
  const sessionId = c.req.param('sessionId');
  
  const [session] = await db.select().from(schema.attendxSessions).where(eq(schema.attendxSessions.id, sessionId));
  if (!session) return c.notFound();
  
  const user = c.get('user');
  if (session.faculty_id !== user.uid && user.role !== 'admin' && user.role !== 'developer') {
    if (user.role === 'student_mentor') {
      const group = await db.select().from(facultyAdvisorGroups).where(eq(facultyAdvisorGroups.student_mentor_id, user.uid)).limit(1);
      if (!group.length || group[0].faculty_advisor_id !== session.faculty_id) {
        return c.json({ error: 'Unauthorized' }, 403);
      }
    } else {
      return c.json({ error: 'Unauthorized' }, 403);
    }
  }
  
  const timestamp = Math.floor(Date.now() / 1000);
  const nonce = crypto.randomUUID();
  
  const secret = process.env.ATTENDX_HMAC_SECRET || 'secret';
  const hmac = crypto.createHmac('sha256', secret)
    .update(`${sessionId}:${timestamp}:${nonce}`)
    .digest('hex');

  const payload = { sessionId, timestamp, nonce, hmac };
  
  await valkey.set(`attendx:nonce:${nonce}`, '1', 'EX', 30);
  
  return c.json(payload);
});

attendxRoutes.post('/scan', jwtMiddleware(), async (c) => {
  const { sessionId, timestamp, nonce, hmac, deviceHash } = await c.req.json();
  const user = c.get('user');
  
  await db.update(schema.attendxScanSummary)
    .set({ total_attempts: sql`total_attempts + 1` })
    .where(eq(schema.attendxScanSummary.session_id, sessionId));

  const secret = process.env.ATTENDX_HMAC_SECRET || 'secret';
  const expectedHmac = crypto.createHmac('sha256', secret)
    .update(`${sessionId}:${timestamp}:${nonce}`)
    .digest('hex');
    
  if (hmac !== expectedHmac) {
    await db.update(schema.attendxScanSummary).set({ hmac_invalid: sql`hmac_invalid + 1` }).where(eq(schema.attendxScanSummary.session_id, sessionId));
    return c.json({ error: 'Invalid QR signature (Spoofing detected)' }, 403);
  }

  const now = Math.floor(Date.now() / 1000);
  if (now - timestamp > 15) {
    await db.update(schema.attendxScanSummary).set({ qr_expired: sql`qr_expired + 1` }).where(eq(schema.attendxScanSummary.session_id, sessionId));
    return c.json({ error: 'QR Code expired' }, 400);
  }

  const nonceKey = `attendx:nonce:${nonce}`;
  const validNonce = await valkey.getdel(nonceKey);
  if (!validNonce) {
    await db.update(schema.attendxScanSummary).set({ nonce_invalid: sql`nonce_invalid + 1` }).where(eq(schema.attendxScanSummary.session_id, sessionId));
    return c.json({ error: 'QR Code already used (Replay attack detected)' }, 403);
  }

  const [session] = await db.select().from(schema.attendxSessions).where(eq(schema.attendxSessions.id, sessionId));
  if (!session || (session.ended_at && new Date() > new Date(session.ended_at))) {
    await db.update(schema.attendxScanSummary).set({ window_closed: sql`window_closed + 1` }).where(eq(schema.attendxScanSummary.session_id, sessionId));
    return c.json({ error: 'Attendance session is closed' }, 400);
  }

  // Verify that student belongs to the FA group if this is a class/FA session
  if (session.mode === 'class' && session.faculty_advisor_group_id) {
    if (user.role !== 'student') {
      return c.json({ error: 'Unauthorized: Only students can scan this QR code' }, 403);
    }
    const [studentRec] = await db.select().from(students).where(eq(students.user_id, user.uid));
    if (!studentRec || studentRec.faculty_advisor_group_id !== session.faculty_advisor_group_id) {
      await db.update(schema.attendxScanSummary).set({ other_failures: sql`other_failures + 1` }).where(eq(schema.attendxScanSummary.session_id, sessionId));
      return c.json({ error: 'Unauthorized: You can only scan attendance for your assigned Faculty Advisor group.' }, 403);
    }
  }

  const [existing] = await db.select().from(attendance)
    .where(and(eq(attendance.session_id, sessionId), eq(attendance.user_id, user.uid)));
    
  if (existing) {
    return c.json({ error: 'You have already checked in for this session' }, 409);
  }

  // Insert attendance
  await db.insert(attendance).values({
    session_id: sessionId,
    event_id: session.event_id, // can be null for class mode
    user_id: user.uid,
    device_hash: deviceHash || 'unknown',
    method: 'qr_scan'
  });

  await db.update(schema.attendxScanSummary)
    .set({ success_count: sql`success_count + 1` })
    .where(eq(schema.attendxScanSummary.session_id, sessionId));

  // Publish to SSE
  valkey.publish(`attendx:session:${sessionId}`, JSON.stringify({ 
    type: 'scan_success', 
    user_id: user.uid,
    username: user.username 
  }));

  return c.json({ success: true, message: 'Check-in successful!' });
});

attendxRoutes.get('/history', jwtMiddleware(), async (c) => {
  const user = c.get('user');
  
  try {
    const history = await db.select({
      id: attendance.id,
      session_title: schema.attendxSessions.label,
      time: attendance.checked_in_at,
      method: attendance.method
    })
    .from(attendance)
    .leftJoin(schema.attendxSessions, eq(attendance.session_id, schema.attendxSessions.id))
    .where(eq(attendance.user_id, user.uid))
    .orderBy(sql`${attendance.checked_in_at} DESC`)
    .limit(50);
    
    return c.json({ history });
  } catch (err) {
    return c.json({ error: 'Failed to fetch history' }, 500);
  }
});

attendxRoutes.post('/sessions/:id/override', jwtMiddleware(), async (c) => {
  const sessionId = c.req.param('id');
  const body = await c.req.json();
  const reqUser = c.get('user');

  if (reqUser.role !== 'admin' && reqUser.role !== 'teacher' && reqUser.role !== 'developer') {
    return c.json({ error: 'Unauthorized' }, 403);
  }

  const username = body.username?.trim();
  if (!username) {
    return c.json({ error: 'Username is required' }, 400);
  }

  const [session] = await db.select().from(schema.attendxSessions).where(eq(schema.attendxSessions.id, sessionId));
  if (!session) {
    return c.json({ error: 'Session not found' }, 404);
  }

  // Find user by username
  const [studentUser] = await db.select().from(users).where(eq(users.username, username));
  if (!studentUser) {
    return c.json({ error: 'Student not found with that username or SIC' }, 404);
  }

  // Check if already checked in
  const [existing] = await db.select().from(attendance)
    .where(and(eq(attendance.session_id, sessionId), eq(attendance.user_id, studentUser.id)));

  if (existing) {
    return c.json({ error: 'Student is already checked in' }, 409);
  }

  // Insert attendance override
  await db.insert(attendance).values({
    session_id: sessionId,
    event_id: session.event_id,
    user_id: studentUser.id,
    device_hash: 'manual_override',
    method: 'manual_override'
  });

  // Also publish SSE so UI updates immediately
  valkey.publish(`attendx:session:${sessionId}`, JSON.stringify({ 
    type: 'scan_success', 
    user_id: studentUser.id,
    username: studentUser.username 
  }));

  return c.json({ success: true, message: `Successfully marked ${studentUser.username} as present.` });
});

export default attendxRoutes;
