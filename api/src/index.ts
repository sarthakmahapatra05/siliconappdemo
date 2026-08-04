import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import 'dotenv/config';
import authRoutes from './routes/auth';
import campusRoutes from './routes/campus';
import clubsRoutes from './routes/clubs';
import attendxRoutes from './routes/attendx';
import cmsRoutes from './routes/cms';
import adminRoutes from './routes/admin';
import facultyRoutes from './routes/faculty';
import systemRoutes from './routes/system';
import qnaRoutes from './routes/qna';
import quizRoutes from './routes/quiz';
import usersRoutes from './routes/users';
import { setupWebSocketServer } from './websockets';
import { pushLog } from './logBuffer';

const app = new Hono();

// ---------------------------------------------------------------------------
// Request logging
// ---------------------------------------------------------------------------
app.use('*', async (c, next) => {
  const start = Date.now();
  await next();
  const ms = Date.now() - start;

  const status = c.res.status;
  const level = status >= 500 ? 'ERROR' : status >= 400 ? 'WARN' : 'INFO';
  const entry = pushLog(level, `${c.req.method} ${c.req.url} - ${status} (${ms}ms)`);

  // stdout is what Render/Fly/Docker actually capture and retain.
  console.log(`[${entry.timestamp}] [${level}] ${entry.message}`);
});

// ---------------------------------------------------------------------------
// CORS
//
// CORS_ORIGINS is a comma-separated allowlist. Entries may contain a leading
// wildcard label (`https://*.vercel.app`) so Vercel preview deployments work
// without listing every generated URL. Empty/unset means allow-all, which is
// only appropriate for local development.
// ---------------------------------------------------------------------------
const allowedOrigins = (process.env.CORS_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function originMatches(origin: string, pattern: string): boolean {
  if (!pattern.includes('*')) return origin === pattern;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^.]*');
  return new RegExp(`^${escaped}$`).test(origin);
}

if (allowedOrigins.length === 0 && process.env.NODE_ENV === 'production') {
  console.warn('[cors] CORS_ORIGINS is not set — every origin will be allowed.');
}

app.use(
  '*',
  cors({
    origin: (origin) => {
      // Non-browser callers (the Flutter app, curl, health checks) send no Origin.
      if (!origin) return origin;
      if (allowedOrigins.length === 0) return origin;
      return allowedOrigins.some((p) => originMatches(origin, p)) ? origin : null;
    },
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 86400,
  })
);

// Routes
app.route('/api/auth', authRoutes);
app.route('/api/campus', campusRoutes);
app.route('/api/clubs', clubsRoutes);
app.route('/api/attendx', attendxRoutes);
app.route('/api/cms', cmsRoutes);
app.route('/api/admin', adminRoutes);
app.route('/api/faculty', facultyRoutes);
app.route('/api/system', systemRoutes);
app.route('/api/qna', qnaRoutes);
app.route('/api/quiz', quizRoutes);
app.route('/api/users', usersRoutes);

// Health check — must stay dependency-free so Render's probe reports the
// process itself, not Postgres/Valkey availability.
app.get('/health', (c) => {
  return c.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.notFound((c) => {
  return c.json({ error: 'Not Found' }, 404);
});

const port = Number(process.env.PORT) || 3000;

const server = serve(
  {
    fetch: app.fetch,
    port,
    hostname: '0.0.0.0', // required by Render/Fly — localhost-only binds fail the port scan
  },
  (info) => {
    console.log(`Server is running on http://0.0.0.0:${info.port}`);
    pushLog('INFO', `API started on port ${info.port}`);
  }
);

setupWebSocketServer(server as any);
