import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { sql } from 'drizzle-orm';

const queryClient = postgres('postgresql://siapp:password@localhost:5433/silicon_app');
const db = drizzle(queryClient);

async function main() {
  const result = await db.execute(sql.raw(`
    SELECT tablename 
    FROM pg_catalog.pg_tables 
    WHERE schemaname = 'public' 
    ORDER BY tablename ASC;
  `));
  console.log('Result type:', typeof result);
  console.log('Is Array?', Array.isArray(result));
  console.log('Result keys:', Object.keys(result));
  console.log('Result:', result);
  process.exit(0);
}
main();
