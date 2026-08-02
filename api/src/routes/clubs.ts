import { Hono } from 'hono';
import { db } from '../db';
import * as schema from '../../db/schema/08_community';
import { eq } from 'drizzle-orm';

const clubsRoutes = new Hono();

clubsRoutes.get('/', async (c) => {
  const allClubs = await db.select().from(schema.clubs);
  return c.json(allClubs);
});

clubsRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const [club] = await db.select().from(schema.clubs).where(eq(schema.clubs.id, id)).limit(1);
  if (!club) return c.notFound();
  
  const members = await db.select().from(schema.clubMembers).where(eq(schema.clubMembers.club_id, id));
  return c.json({ ...club, members });
});

clubsRoutes.post('/', async (c) => {
  try {
    const body = await c.req.json();
    const [club] = await db.insert(schema.clubs).values({
      name: body.name,
      category: body.category?.toLowerCase() || 'other',
      description: body.description,
      is_active: body.accepting !== false
    }).returning();
    return c.json({ success: true, club });
  } catch (err: any) {
    console.error('Create club error:', err);
    return c.json({ error: 'Failed to create club' }, 500);
  }
});

clubsRoutes.put('/:id', async (c) => {
  try {
    const id = c.req.param('id');
    const body = await c.req.json();
    const [club] = await db.update(schema.clubs).set({
      name: body.name,
      category: body.category?.toLowerCase() || 'other',
      description: body.description,
      is_active: body.accepting !== false,
      updated_at: new Date()
    }).where(eq(schema.clubs.id, id)).returning();
    return c.json({ success: true, club });
  } catch (err: any) {
    console.error('Update club error:', err);
    return c.json({ error: 'Failed to update club' }, 500);
  }
});

clubsRoutes.delete('/:id', async (c) => {
  try {
    const id = c.req.param('id');
    await db.delete(schema.clubs).where(eq(schema.clubs.id, id));
    return c.json({ success: true });
  } catch (err: any) {
    console.error('Delete club error:', err);
    return c.json({ error: 'Failed to delete club' }, 500);
  }
});

export default clubsRoutes;
