import { Context, Next } from 'hono';
import { verify } from 'jsonwebtoken';
import { valkey } from '../valkey';
import 'dotenv/config';

export const jwtMiddleware = () => {
  return async (c: Context, next: Next) => {
    const authHeader = c.req.header('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const token = authHeader.split(' ')[1];
    try {
      const decoded = verify(token, process.env.JWT_SECRET as string) as any;
      const { uid, role } = decoded;

      // Verify against Valkey cache
      const cachedRole = await valkey.get(`auth:role:${uid}`);
      if (!cachedRole || cachedRole !== role) {
        return c.json({ error: 'Invalid or expired session' }, 401);
      }

      c.set('user', decoded);
      await next();
    } catch (err) {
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
