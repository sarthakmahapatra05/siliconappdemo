import { Hono } from 'hono';
import { jwtMiddleware } from '../middleware/auth';
import { db } from '../db';
import { students } from '../../db/schema/02_auth';
import { eq } from 'drizzle-orm';

const usersRoutes = new Hono();

// Apply auth middleware
usersRoutes.use('*', jwtMiddleware());

usersRoutes.get('/me/notifications', async (c) => {
  try {
    // Return an empty array for now to prevent 404 errors in the dashboard
    return c.json([]);
  } catch (error: any) {
    return c.json({ error: 'Internal Server Error' }, 500);
  }
});

usersRoutes.post('/me/antiragging', async (c) => {
  try {
    const user = c.get('user');
    if (!user || !user.id) return c.json({ error: 'Unauthorized' }, 401);
    
    const body = await c.req.json();
    const { formNumber } = body;
    
    if (!formNumber || typeof formNumber !== 'string' || formNumber.trim() === '') {
      return c.json({ error: 'Form number is required' }, 400);
    }
    
    await db.update(students)
      .set({ antiragging_form_number: formNumber.trim() })
      .where(eq(students.user_id, user.id));
      
    return c.json({ success: true, message: 'Anti-ragging form number saved successfully' });
  } catch (error: any) {
    console.error('Failed to save anti-ragging form number:', error);
    return c.json({ error: 'Internal Server Error' }, 500);
  }
});

export default usersRoutes;
