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
  const body = await c.req.json();
  const [club] = await db.insert(schema.clubs).values(body).returning();
  return c.json(club);
});

export default clubsRoutes;
