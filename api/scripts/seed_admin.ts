import { db } from '../src/db';
import { users, staff } from '../db/schema';
import { v4 as uuidv4 } from 'uuid';
import * as bcrypt from 'bcryptjs';

async function seedAdmin() {
  console.log('Seeding Head Faculty Admin...');
  try {
    const userId = uuidv4();
    const hashedPassword = await bcrypt.hash('admin123', 10);
    
    // Insert into users table
    await db.insert(users).values({
      id: userId,
      username: 'head_faculty',
      password_hash: hashedPassword,
      mobile_number: '9999999997', // Placeholder
      user_type: 'staff',
      is_active: true,
    });

    // Insert into staff table with 'admin' role
    await db.insert(staff).values({
      user_id: userId,
      display_name: 'Head Faculty',
      staff_role: 'admin',
    });

    console.log('Head Faculty Admin successfully seeded!');
    console.log('Username: head_faculty');
    console.log('Password: admin123');
    process.exit(0);
  } catch (error) {
    console.error('Error seeding admin:', error);
    process.exit(1);
  }
}

seedAdmin();
