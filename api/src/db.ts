import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../db/schema';
import 'dotenv/config';

const isProduction = process.env.NODE_ENV === 'production';

// In production a missing DATABASE_URL must fail loudly — silently falling back
// to a local socket makes every query fail with a confusing connection error
// instead of the actual misconfiguration.
if (isProduction && !process.env.DATABASE_URL) {
  throw new Error(
    'DATABASE_URL is required when NODE_ENV=production. ' +
    'Set it to the managed Postgres connection string (Neon/Render/Supabase).'
  );
}

const connectionString =
  process.env.DATABASE_URL || 'postgresql://siapp:password@localhost:5433/silicon_app';

// Transaction-mode poolers (Neon's -pooler endpoint, PgBouncer, Supabase's
// port 6543) cannot serve named prepared statements.
const isPooled = /-pooler|pgbouncer|:6543/i.test(connectionString);

const queryClient = postgres(connectionString, {
  max: Number(process.env.DB_POOL_MAX) || (isProduction ? 8 : 10),
  idle_timeout: 20,
  connect_timeout: 15,
  prepare: !isPooled,
});

export const db = drizzle(queryClient, { schema });
