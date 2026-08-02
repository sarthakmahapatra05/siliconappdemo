import { Context, Next } from 'hono';
import { verify } from 'jsonwebtoken';
import { valkey } from '../valkey';
import 'dotenv/config';

export const jwtMiddleware = () => {
  return async (c: Context, next: Next) => {
    let token = '';
    const authHeader = c.req.header('Authorization');
    
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    } else if (c.req.query('token')) {
      token = c.req.query('token') as string;
    }

    if (!token) {
      console.error('Missing Authorization header or token query parameter');
      return c.json({ error: 'Unauthorized' }, 401);
    }
    try {
      const decoded = verify(token, process.env.JWT_SECRET as string) as any;
      const { uid, role, username } = decoded;

      // Verify against Valkey cache — fallback to db if cache miss
      const cachedRole = await valkey.get(`auth:role:${uid}`);
      if (cachedRole && cachedRole !== role) {
        console.error('Role mismatch', { cachedRole, role });
        return c.json({ error: 'Invalid or expired session' }, 401);
      }

      c.set('user', { uid, role, username });
      await next();
    } catch (err) {
      console.error('JWT Verify error:', err);
      return c.json({ error: 'Invalid Token' }, 401);
    }
  };
};

export const roleMiddleware = (allowedRoles: string[]) => {
  return async (c: Context, next: Next) => {
    const user = c.get('user');
    if (!user || !allowedRoles.includes(user.role)) {
      return c.json({ error: 'Forbidden: Insufficient Permissions' }, 403);
    }
    await next();
  };
};
