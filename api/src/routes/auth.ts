import { Hono } from 'hono';
import { db } from '../db';
import { users, staff, students, teachers } from '../../db/schema/02_auth';
import { facultyAdvisorGroups } from '../../db/schema/03_subroles';
import { eq } from 'drizzle-orm';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { valkey } from '../valkey';
import { jwtMiddleware } from '../middleware/auth';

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
    } else if (userRole === 'student') {
      const isMentor = await db.select().from(facultyAdvisorGroups).where(eq(facultyAdvisorGroups.student_mentor_id, user[0].id)).limit(1);
      if (isMentor.length) {
        userRole = 'student_mentor' as any;
      }
    }

    const token = jwt.sign(
      { uid: user[0].id, role: userRole, username: user[0].username },
      process.env.JWT_SECRET as string,
      { expiresIn: '7d' } // 7 days for 'remember me' (short-lived sessions are handled client-side)
    );
    const refreshToken = jwt.sign(
      { uid: user[0].id },
      process.env.JWT_REFRESH_SECRET as string,
      { expiresIn: '7d' }
    );

    await valkey.set(`auth:role:${user[0].id}`, userRole, 'EX', 7 * 24 * 3600);

    return c.json({ token, user: { id: user[0].id, role: userRole, username: user[0].username, display_name: user[0].display_name, email: user[0].email } });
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

authRoutes.get('/profile', jwtMiddleware(), async (c) => {
  const user = c.get('user');
  try {
    const [u] = await db.select().from(users).where(eq(users.id, user.uid));
    if (!u) return c.json({ error: 'User not found' }, 404);
    
    // Fetch sub-role details
    let extraData: Record<string, any> = {};
    if (u.user_type === 'student') {
      const [s] = await db.select().from(students).where(eq(students.user_id, u.id));
      if (s) extraData = { roll_number: s.roll_number, branch: s.branch, batch_year: s.batch_year };
    } else if (u.user_type === 'teacher') {
      const [t] = await db.select().from(teachers).where(eq(teachers.user_id, u.id));
      if (t) extraData = { department: t.department, designation: t.designation };
    }
    
    return c.json({
      id: u.id,
      username: u.username,
      display_name: u.display_name,
      email: u.email,
      role: user.role,
      user_type: u.user_type,
      ...extraData
    });
  } catch (error: any) {
    return c.json({ error: error.message }, 500);
  }
});

export default authRoutes;
