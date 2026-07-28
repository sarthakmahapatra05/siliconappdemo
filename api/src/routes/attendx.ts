import { Hono } from 'hono';
import { db } from '../db';
import * as schema from '../../db/schema/09_attendx';
import { eq, and } from 'drizzle-orm';
import * as crypto from 'crypto';
import { valkey } from '../valkey';
import { jwtMiddleware } from '../middleware/auth';

const attendxRoutes = new Hono();

// Generate dynamic QR Code payload (Faculty/Admin)
attendxRoutes.get('/generate/:sessionId', jwtMiddleware(), async (c) => {
  const sessionId = c.req.param('sessionId');
  const user = c.get('user');

  // Verify session ownership
  const [session] = await db.select().from(schema.attendxSessions).where(eq(schema.attendxSessions.id, sessionId));
  if (!session) return c.notFound();
  
  // Note: Skipping strict faculty auth check for demo simplicity
  
  const timestamp = Math.floor(Date.now() / 1000);
  const nonce = crypto.randomUUID();
  
  // Create HMAC (Check 1)
  const secret = process.env.ATTENDX_HMAC_SECRET || 'secret';
  const hmac = crypto.createHmac('sha256', secret)
    .update(`${sessionId}:${timestamp}:${nonce}`)
    .digest('hex');

  const payload = { sessionId, timestamp, nonce, hmac };
  
  // Store nonce in Valkey to prevent reuse (Check 3 - 30s TTL)
  await valkey.set(`attendx:nonce:${nonce}`, '1', 'EX', 30);
  
  return c.json(payload);
});

// Scan QR Code (Student)
attendxRoutes.post('/scan', jwtMiddleware(), async (c) => {
  const { sessionId, timestamp, nonce, hmac } = await c.req.json();
  const user = c.get('user');
  
  // 1. Validate HMAC
  const secret = process.env.ATTENDX_HMAC_SECRET || 'secret';
  const expectedHmac = crypto.createHmac('sha256', secret)
    .update(`${sessionId}:${timestamp}:${nonce}`)
    .digest('hex');
    
  if (hmac !== expectedHmac) {
    return c.json({ error: 'Invalid QR signature (Spoofing detected)' }, 403);
  }

  // 2. Validate Timestamp (Max 15 seconds old)
  const now = Math.floor(Date.now() / 1000);
  if (now - timestamp > 15) {
    return c.json({ error: 'QR Code expired' }, 400);
  }

  // 3. Validate Nonce (Check Valkey and delete atomically)
  const nonceKey = `attendx:nonce:${nonce}`;
  const validNonce = await valkey.getdel(nonceKey);
  if (!validNonce) {
    return c.json({ error: 'QR Code already used (Replay attack detected)' }, 403);
  }

  // 4. Validate Session Window
  const [session] = await db.select().from(schema.attendxSessions).where(eq(schema.attendxSessions.id, sessionId));
  if (!session || (session.ended_at && new Date() > new Date(session.ended_at))) {
    return c.json({ error: 'Attendance session is closed' }, 400);
  }

  // 5. Device deduplication (Mocking this check by checking if user already checked in)
  const [existing] = await db.select().from(schema.attendxScanSummary)
    .where(and(eq(schema.attendxScanSummary.session_id, sessionId), eq(schema.attendxScanSummary.user_id, user.uid)));
    
  if (existing) {
    return c.json({ error: 'You have already checked in for this session' }, 409);
  }

  // Success: Log the scan
  await db.insert(schema.attendxScanSummary).values({
    session_id: sessionId,
    user_id: user.uid,
  });

  return c.json({ success: true, message: 'Check-in successful!' });
});

export default attendxRoutes;
