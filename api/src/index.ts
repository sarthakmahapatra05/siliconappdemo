import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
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

const app = new Hono();

// Middleware
import * as fs from 'fs';
import * as path from 'path';

const logFilePath = path.join(process.cwd(), 'app.log');

// Custom logger middleware
app.use('*', async (c, next) => {
  const start = Date.now();
  await next();
  const ms = Date.now() - start;
  
  const timestamp = new Date().toISOString();
  const status = c.res.status;
  const level = status >= 500 ? 'ERROR' : status >= 400 ? 'WARN' : 'INFO';
  const method = c.req.method;
  const url = c.req.url;
  
  const logMessage = `[${timestamp}] [${level}] ${method} ${url} - ${status} (${ms}ms)\n`;
  console.log(logMessage.trim());
  try {
    fs.appendFileSync(logFilePath, logMessage);
  } catch(e) {}
});
app.use('*', cors({ origin: '*' })); // Allow all for dev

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

// Health check
app.get('/health', (c) => {
  return c.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.notFound((c) => {
  return c.json({ error: 'Not Found' }, 404);
});

const port = Number(process.env.PORT) || 3000;

const server = serve({
  fetch: app.fetch,
  port
}, (info) => {
  console.log(`Server is running on http://localhost:${info.port}`);
});

setupWebSocketServer(server as any);
