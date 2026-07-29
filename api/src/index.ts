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
import { setupWebSocketServer } from './websockets';

const app = new Hono();

// Middleware
app.use('*', logger());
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
