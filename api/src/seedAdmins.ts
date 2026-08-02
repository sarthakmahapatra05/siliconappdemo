import { db } from './db';
import { users } from '../db/schema/02_auth';
import { eq } from 'drizzle-orm';
import * as bcrypt from 'bcryptjs';
import 'dotenv/config';

const admins = [
  { username: 'admin', email: 'admin@silicon.ac.in', password: 'admin@silicon', mobile_number: '0000000000', user_type: 'admin' },
  { username: 'admin_debanshu', email: 'debanshu@silicon.ac.in', password: 'admin@debanshu', mobile_number: '0000000001', user_type: 'admin' },
  { username: 'admin_sarthak', email: 'sarthak@silicon.ac.in', password: 'admin@sarthak', mobile_number: '0000000002', user_type: 'admin' }
] as const;

export async function runSeedAdmins() {
  console.log('Seeding fixed admins...');
  for (const admin of admins) {
    const existing = await db.select().from(users).where(eq(users.username, admin.username)).limit(1);
    
    if (existing.length === 0) {
      const salt = await bcrypt.genSalt(10);
      const password_hash = await bcrypt.hash(admin.password, salt);
      
      await db.insert(users).values({
        username: admin.username,
        email: admin.email,
        password_hash,
        mobile_number: admin.mobile_number,
        user_type: admin.user_type as any
      });
      console.log(`Created admin: ${admin.username}`);
    } else {
      console.log(`Admin already exists: ${admin.username}`);
    }
  }
  console.log('Done!');
}

// If run directly via CLI
if (process.argv[1]?.includes('seedAdmins.ts')) {
  runSeedAdmins().then(() => process.exit(0)).catch(err => {
    console.error(err);
    process.exit(1);
  });
}
