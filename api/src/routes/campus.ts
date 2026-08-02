import { Hono } from 'hono';
import { db } from '../db';
import * as schema from '../../db/schema/04_campus';
import { eq } from 'drizzle-orm';

const campusRoutes = new Hono();

// 1. Campus Nodes
campusRoutes.get('/nodes', async (c) => {
  const nodes = await db.select().from(schema.campusNodes);
  return c.json(nodes);
});

campusRoutes.post('/nodes', async (c) => {
  const body = await c.req.json();
  const [node] = await db.insert(schema.campusNodes).values(body).returning();
  return c.json(node);
});

campusRoutes.put('/nodes/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const [node] = await db.update(schema.campusNodes).set(body).where(eq(schema.campusNodes.id, id)).returning();
  return c.json(node);
});

campusRoutes.delete('/nodes/:id', async (c) => {
  const id = c.req.param('id');
  await db.delete(schema.campusNodes).where(eq(schema.campusNodes.id, id));
  return c.json({ success: true });
});

// 2. Campus Edges
campusRoutes.get('/edges', async (c) => {
  const edges = await db.select().from(schema.campusEdges);
  return c.json(edges.map(e => [e.node_a, e.node_b]));
});

campusRoutes.put('/edges', async (c) => {
  const body = await c.req.json();
  // Bulk replace (simplified for now)
  await db.delete(schema.campusEdges);
  if (body.length > 0) {
    const formatted = body.map((e: any[]) => ({ node_a: e[0], node_b: e[1] }));
    await db.insert(schema.campusEdges).values(formatted);
  }
  return c.json({ success: true });
});

// 3. Edge Shapes
campusRoutes.get('/edge-shapes', async (c) => {
  const shapes = await db.select().from(schema.campusEdgeShapes);
  const result: any = {};
  for (const s of shapes) {
    result[s.edge_key] = s.shape_data;
  }
  return c.json(result);
});

// 4. Edge Preferences
campusRoutes.get('/edge-prefs', async (c) => {
  const prefs = await db.select().from(schema.campusEdgePreferences);
  const result: any = {};
  for (const p of prefs) {
    result[p.edge_key] = { preference: p.preference, preference_floor: p.preference_floor };
  }
  return c.json(result);
});

// 5. Locked Routes
campusRoutes.get('/locked-routes', async (c) => {
  const locked = await db.select().from(schema.campusLockedRoutes);
  return c.json(locked);
});

// 7. Floor Nodes
campusRoutes.get('/floor-nodes', async (c) => {
  const floorNodes = await db.select().from(schema.campusFloorNodes);
  return c.json(floorNodes);
});

// 8. Floor Edges
campusRoutes.get('/floor-edges', async (c) => {
  const floorEdges = await db.select().from(schema.campusFloorEdges);
  return c.json(floorEdges.map(e => [e.node_a, e.node_b]));
});

// 12. Resume Navigation
campusRoutes.get('/resume/:userId', async (c) => {
  const userId = c.req.param('userId');
  const res = await db.select().from(schema.campusResumeNav).where(eq(schema.campusResumeNav.user_id, userId)).limit(1);
  if (!res.length) return c.notFound();
  return c.json(res[0].session_data);
});

campusRoutes.put('/resume/:userId', async (c) => {
  const userId = c.req.param('userId');
  const body = await c.req.json();
  const [updated] = await db.insert(schema.campusResumeNav).values({
    user_id: userId,
    session_data: body,
  }).onConflictDoUpdate({
    target: schema.campusResumeNav.user_id,
    set: { session_data: body }
  }).returning();
  return c.json(updated);
});

export default campusRoutes;
