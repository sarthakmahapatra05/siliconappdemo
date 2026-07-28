import { Hono } from 'hono';
import { db } from '../db';
import { users } from '../../db/schema/02_auth';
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

    const token = jwt.sign(
      { uid: user[0].id, role: user[0].user_type },
      process.env.JWT_SECRET as string,
      { expiresIn: '15m' }
    );
    const refreshToken = jwt.sign(
      { uid: user[0].id },
      process.env.JWT_REFRESH_SECRET as string,
      { expiresIn: '7d' }
    );

    await valkey.set(`auth:role:${user[0].id}`, user[0].user_type, 'EX', 15 * 60);

    return c.json({ token, refreshToken, user: { id: user[0].id, role: user[0].user_type } });
  } catch (error: any) {
    return c.json({ error: error.message }, 500);
  }
});

export default authRoutes;
