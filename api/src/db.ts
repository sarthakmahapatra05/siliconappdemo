import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../db/schema';
import 'dotenv/config';

// The fallback ensures local dev works even without the env file loaded perfectly
const connectionString = process.env.DATABASE_URL || 'postgresql://siapp:password@localhost:5433/silicon_app';

const queryClient = postgres(connectionString);
export const db = drizzle(queryClient, { schema });
