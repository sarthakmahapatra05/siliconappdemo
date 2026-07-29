import { Hono } from 'hono';
import { db } from '../db';
import { users, staff } from '../../db/schema/02_auth';
import { eq } from 'drizzle-orm';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { valkey } from '../valkey';

const authRoutes = new Hono();

authRoutes.post('/register', async (c) => {
  const body = await c.req.json();
  const { username, email, password, mobile_number, user_type } = body;

  try {
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    const [newUser] = await db.insert(users).values({
      username,
      email,
      password_hash,
      mobile_number,
      user_type
    }).returning();

    return c.json({ message: 'User registered successfully', user: { id: newUser.id, username: newUser.username } });
  } catch (error: any) {
    return c.json({ error: error.message }, 400);
  }
});

authRoutes.post('/login', async (c) => {
  const body = await c.req.json();
  const { username, password } = body;

  try {
    const user = await db.select().from(users).where(eq(users.username, username)).limit(1);
    if (!user.length) return c.json({ error: 'Invalid credentials' }, 401);

    const validPassword = await bcrypt.compare(password, user[0].password_hash);
    if (!validPassword) return c.json({ error: 'Invalid credentials' }, 401);

    let userRole = user[0].user_type;
    if (userRole === 'staff') {
      const staffRecord = await db.select().from(staff).where(eq(staff.user_id, user[0].id)).limit(1);
      if (staffRecord.length) {
        userRole = staffRecord[0].staff_role;
      }
    }

    const token = jwt.sign(
      { uid: user[0].id, role: userRole },
      process.env.JWT_SECRET as string,
      { expiresIn: '15m' }
    );
    const refreshToken = jwt.sign(
      { uid: user[0].id },
      process.env.JWT_REFRESH_SECRET as string,
      { expiresIn: '7d' }
    );

    await valkey.set(`auth:role:${user[0].id}`, userRole, 'EX', 15 * 60);

    return c.json({ token, refreshToken, user: { id: user[0].id, role: userRole } });
  } catch (error: any) {
    return c.json({ error: error.message }, 500);
  }
});

authRoutes.post('/change-password', async (c) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader) return c.json({ error: 'Unauthorized' }, 401);
  
  const token = authHeader.split(' ')[1];
  try {
    const decoded: any = jwt.verify(token, process.env.JWT_SECRET as string);
    const body = await c.req.json();
    const { old_password, new_password } = body;
    
    const user = await db.select().from(users).where(eq(users.id, decoded.uid)).limit(1);
    if (!user.length) return c.json({ error: 'User not found' }, 404);
    
    const validPassword = await bcrypt.compare(old_password, user[0].password_hash);
    if (!validPassword) return c.json({ error: 'Invalid current password' }, 401);
    
    const salt = await bcrypt.genSalt(10);
    const new_password_hash = await bcrypt.hash(new_password, salt);
    
    await db.update(users).set({ password_hash: new_password_hash }).where(eq(users.id, decoded.uid));
    
    return c.json({ message: 'Password updated successfully' });
  } catch (error: any) {
    return c.json({ error: 'Unauthorized or error changing password' }, 401);
  }
});

export default authRoutes;
