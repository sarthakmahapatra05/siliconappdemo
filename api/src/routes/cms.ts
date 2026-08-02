import { Hono } from 'hono';
import { db } from '../db';
import { announcements } from '../../db/schema/07_content';
import { eventDocuments } from '../../db/schema/05_events';
import { desc, eq } from 'drizzle-orm';
import { valkey } from '../valkey';
import { jwtMiddleware, roleMiddleware } from '../middleware/auth';
import { attendance } from '../../db/schema/05_events';
import { students } from '../../db/schema/02_auth';

const cmsRoutes = new Hono();

const DEFAULT_INTRO = "Silicon University (formerly known as Silicon Institute of Technology, Bhubaneswar) combines a commitment to providing the best engineering education with supporting India’s development in science and technology through rigorous academic programs, promoting fundamental and applied research, and fostering innovation and entrepreneurship.\n\nFounded in 2001 in the eastern state of Odisha, India, SiliconTech, the engineering institute of Silicon University, is known for its community of reputed and dedicated faculty, bright and talented students, and effective administration and support staff.";

// Fetch Home Intro
cmsRoutes.get('/home-intro', async (c) => {
  try {
    const text = await valkey.get('cms:home-intro');
    return c.json({ text: text || DEFAULT_INTRO });
  } catch (error) {
    console.error(error);
    return c.json({ text: DEFAULT_INTRO }); // Fallback on error
  }
});

// Update Home Intro (Admin/Developer only)
cmsRoutes.post('/home-intro', jwtMiddleware(), roleMiddleware(['admin', 'developer']), async (c) => {
  try {
    const { text } = await c.req.json();
    if (!text) {
      return c.json({ error: 'Text is required' }, 400);
    }
    await valkey.set('cms:home-intro', text);
    return c.json({ success: true, text });
  } catch (error) {
    console.error(error);
    return c.json({ error: 'Failed to update home intro' }, 500);
  }
});

// Fetch Announcements
cmsRoutes.get('/announcements', async (c) => {
  try {
    const data = await db.select().from(announcements).orderBy(desc(announcements.created_at)).limit(50);
    return c.json({ data });
  } catch (err: any) {
    console.error('Failed to fetch announcements:', err);
    return c.json({ error: 'Failed to fetch announcements' }, 500);
  }
});

// Create Announcement
cmsRoutes.post('/announcements', jwtMiddleware(), roleMiddleware(['admin', 'developer', 'teacher']), async (c) => {
  try {
    const user = c.get('user');
    const body = await c.req.json();
    const { title, content, category, audience, faculty_advisor_group_id } = body;
    
    if (!title || !content) return c.json({ error: 'Title and content are required' }, 400);

    const [newAnn] = await db.insert(announcements).values({
      title,
      content,
      category: category || 'general',
      audience: audience || 'all',
      faculty_advisor_group_id: faculty_advisor_group_id || null,
      created_by: user.uid,
      published_at: new Date()
    }).returning();

    return c.json({ success: true, announcement: newAnn });
  } catch (err: any) {
    console.error('Failed to create announcement:', err);
    return c.json({ error: 'Failed to create announcement' }, 500);
  }
});

// --- DOCUMENTS CRUD ---

cmsRoutes.get('/documents', async (c) => {
  try {
    const docs = await db.select().from(eventDocuments).orderBy(desc(eventDocuments.created_at));
    return c.json({ documents: docs });
  } catch (err: any) {
    console.error('Fetch documents error:', err);
    return c.json({ error: 'Failed to fetch documents' }, 500);
  }
});

cmsRoutes.post('/documents', jwtMiddleware(), roleMiddleware(['admin', 'developer', 'teacher']), async (c) => {
  try {
    const user = c.get('user');
    const { title, description } = await c.req.json();
    
    if (!title) return c.json({ error: 'Title is required' }, 400);

    // Mocking an event ID for now, since schema requires it.
    // Real implementation would pass actual event_id or schema would allow null.
    // For demo, we just try to fetch a default event, or we might fail if none exists.
    const { events } = require('../../db/schema/05_events');
    const eventResult = await db.select({ id: events.id }).from(events).limit(1);
    if (!eventResult.length) return c.json({ error: 'Cannot attach doc without an event' }, 400);

    const [newDoc] = await db.insert(eventDocuments).values({
      title,
      description,
      strapi_doc_id: `doc-${Date.now()}`,
      event_id: eventResult[0].id,
      created_by: user.uid
    }).returning();

    return c.json({ success: true, document: newDoc });
  } catch (err: any) {
    console.error('Create document error:', err);
    return c.json({ error: 'Failed to create document' }, 500);
  }
});

cmsRoutes.put('/documents/:id', jwtMiddleware(), roleMiddleware(['admin', 'developer', 'teacher']), async (c) => {
  try {
    const id = c.req.param('id');
    const { title, description } = await c.req.json();

    const [updatedDoc] = await db.update(eventDocuments).set({
      title,
      description
    }).where(eq(eventDocuments.id, id)).returning();

    return c.json({ success: true, document: updatedDoc });
  } catch (err: any) {
    console.error('Update document error:', err);
    return c.json({ error: 'Failed to update document' }, 500);
  }
});

cmsRoutes.delete('/documents/:id', jwtMiddleware(), roleMiddleware(['admin', 'developer', 'teacher']), async (c) => {
  try {
    const id = c.req.param('id');
    await db.delete(eventDocuments).where(eq(eventDocuments.id, id));
    return c.json({ success: true });
  } catch (err: any) {
    console.error('Delete document error:', err);
    return c.json({ error: 'Failed to delete document' }, 500);
  }
});

// --- ATTENDANCE CRUD ---

cmsRoutes.get('/attendance', jwtMiddleware(), roleMiddleware(['superadmin', 'admin', 'developer', 'teacher', 'staff']), async (c) => {
  try {
    // We need events table for the join
    const { events } = require('../../db/schema/05_events');
    const logs = await db.select({
      id: attendance.id,
      student: students.display_name,
      session: events.title,
      time: attendance.checked_in_at,
      method: attendance.method
    })
    .from(attendance)
    .leftJoin(students, eq(attendance.user_id, students.user_id))
    .leftJoin(events, eq(attendance.event_id, events.id))
    .limit(100);

    return c.json({ logs });
  } catch (err: any) {
    console.error('Fetch attendance error:', err);
    return c.json({ error: 'Failed to fetch attendance' }, 500);
  }
});

cmsRoutes.delete('/attendance/revoke/:id', jwtMiddleware(), roleMiddleware(['superadmin', 'admin', 'developer', 'teacher', 'staff']), async (c) => {
  try {
    const id = c.req.param('id');
    await db.delete(attendance).where(eq(attendance.id, id));
    return c.json({ success: true });
  } catch (err: any) {
    console.error('Revoke attendance error:', err);
    return c.json({ error: 'Failed to revoke attendance' }, 500);
  }
});

export default cmsRoutes;
