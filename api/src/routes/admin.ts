import { Hono } from 'hono';
import { db } from '../db';
import { students, users, teachers, staff } from '../../db/schema/02_auth';
import { facultyAdvisorGroups } from '../../db/schema/03_subroles';
import { eq, inArray, count, isNull, sql } from 'drizzle-orm';
import { jwtMiddleware, roleMiddleware } from '../middleware/auth';
import { attendxSessions } from '../../db/schema/09_attendx';
import { valkey } from '../valkey';
import * as bcrypt from 'bcryptjs';

const adminRoutes = new Hono();

// Apply auth and RBAC globally for this route group
adminRoutes.use('*', jwtMiddleware(), roleMiddleware(['superadmin', 'admin', 'developer']));

adminRoutes.get('/metrics', async (c) => {
  try {
    const [userCountResult] = await db.select({ value: count() }).from(users);
    const [activeSessionsResult] = await db.select({ value: count() }).from(attendxSessions).where(isNull(attendxSessions.ended_at));
    
    let cacheHitsStr = "0.0%";
    try {
      const info = await valkey.info('stats');
      const hitsMatch = info.match(/keyspace_hits:(\d+)/);
      const missesMatch = info.match(/keyspace_misses:(\d+)/);
      if (hitsMatch && missesMatch) {
        const hits = parseInt(hitsMatch[1]);
        const misses = parseInt(missesMatch[1]);
        const total = hits + misses;
        if (total > 0) {
          cacheHitsStr = ((hits / total) * 100).toFixed(1) + "%";
        } else {
          cacheHitsStr = "100.0%";
        }
      }
    } catch (e) {
      console.error('Valkey stats error:', e);
    }

    return c.json({
      totalUsers: userCountResult.value,
      activeSessions: activeSessionsResult.value,
      cacheHits: cacheHitsStr
    });
  } catch (error: any) {
    console.error('Metrics error:', error);
    return c.json({ error: 'Internal Server Error' }, 500);
  }
});

adminRoutes.post('/groups', async (c) => {
  try {
    const { group_name, academic_year, advisor_head_username, faculty_advisor_username, max_students } = await c.req.json();
    
    // Find advisor head
    const headRes = await db.select({ id: users.id })
      .from(users)
      .innerJoin(teachers, eq(users.id, teachers.user_id))
      .where(eq(users.username, advisor_head_username)).limit(1);
      
    if (!headRes.length) return c.json({ error: `Teacher not found for advisor head: ${advisor_head_username}. Ensure they have a Teacher profile.` }, 404);

    // Find faculty advisor
    const faRes = await db.select({ id: users.id })
      .from(users)
      .innerJoin(teachers, eq(users.id, teachers.user_id))
      .where(eq(users.username, faculty_advisor_username)).limit(1);
      
    if (!faRes.length) return c.json({ error: `Teacher not found for faculty advisor: ${faculty_advisor_username}. Ensure they have a Teacher profile.` }, 404);

    const [newGroup] = await db.insert(facultyAdvisorGroups).values({
      group_name,
      academic_year: parseInt(academic_year, 10) || new Date().getFullYear(),
      advisor_head_id: headRes[0].id,
      faculty_advisor_id: faRes[0].id,
      max_students: parseInt(max_students, 10) || 15
    }).returning();

    return c.json({ success: true, message: `Group ${group_name} created successfully.`, group: newGroup });
  } catch (error: any) {
    console.error('Create group error:', error);
    return c.json({ error: 'Internal Server Error', details: error.message }, 500);
  }
});

adminRoutes.post('/bulk-allot', async (c) => {
  try {
    const data: { sic_number: string; group_name: string }[] = await c.req.json();
    if (!Array.isArray(data) || data.length === 0) {
      return c.json({ error: 'Invalid payload, expected array of { sic_number, group_name }' }, 400);
    }

    // Process inside a transaction
    const result = await db.transaction(async (tx) => {
      let successCount = 0;
      let errors: string[] = [];

      // Fetch all unique group names needed
      const uniqueGroupNames = [...new Set(data.map(r => r.group_name))];
      
      const groups = await tx.select().from(facultyAdvisorGroups).where(inArray(facultyAdvisorGroups.group_name, uniqueGroupNames));
      
      const groupMap = new Map(groups.map(g => [g.group_name, g.id]));

      for (const row of data) {
        const groupId = groupMap.get(row.group_name);
        
        if (!groupId) {
          errors.push(`Row with sic_number ${row.sic_number}: Group '${row.group_name}' not found.`);
          continue;
        }

        // Find user by sic_number (username)
        const user = await tx.select({ id: users.id }).from(users).where(eq(users.username, row.sic_number)).limit(1);
        
        if (!user.length) {
          errors.push(`Row with sic_number ${row.sic_number}: User not found.`);
          continue;
        }

        // Try updating the student
        const [updated] = await tx
          .update(students)
          .set({ faculty_advisor_group_id: groupId })
          .where(eq(students.user_id, user[0].id))
          .returning({ user_id: students.user_id });

        if (updated) {
          successCount++;
        } else {
          errors.push(`Row with sic_number ${row.sic_number}: Student profile not found.`);
        }
      }

      // If we want strict all-or-nothing, we could throw if errors.length > 0.
      // For now, we commit what succeeded and report what failed.
      return { successCount, errors };
    });

    return c.json({
      success: true,
      message: `Successfully allotted ${result.successCount} students.`,
      errors: result.errors
    });
    
  } catch (error: any) {
    console.error('Bulk allot error:', error);
    return c.json({ error: 'Internal Server Error', details: error.message }, 500);
  }
});

adminRoutes.get('/users/search', async (c) => {
  const query = c.req.query('q');
  if (!query) return c.json({ users: [] });

  try {
    const searchPattern = `%${query}%`;
    const results = await db.select({
      id: users.id,
      username: users.username,
      user_type: users.user_type,
      student_name: students.display_name,
      teacher_name: teachers.display_name,
      staff_name: staff.display_name,
      staff_role: staff.staff_role,
      teacher_is_hod: teachers.is_hod
    })
    .from(users)
    .leftJoin(students, eq(students.user_id, users.id))
    .leftJoin(teachers, eq(teachers.user_id, users.id))
    .leftJoin(staff, eq(staff.user_id, users.id))
    .where(sql`${users.username} ILIKE ${searchPattern} OR ${students.display_name} ILIKE ${searchPattern} OR ${teachers.display_name} ILIKE ${searchPattern} OR ${staff.display_name} ILIKE ${searchPattern}`)
    .limit(20);
    
    // Format the response
    const formatted = results.map(r => ({
      id: r.id,
      username: r.username,
      user_type: r.user_type,
      display_name: r.student_name || r.teacher_name || r.staff_name || r.username,
      sub_role: r.user_type === 'staff' ? r.staff_role : (r.user_type === 'teacher' ? (r.teacher_is_hod ? 'HOD' : 'Teacher') : null)
    }));
    return c.json({ users: formatted });
  } catch (err: any) {
    console.error('Search error:', err);
    return c.json({ error: 'Search failed' }, 500);
  }
});

adminRoutes.post('/roles/assign', async (c) => {
  try {
    const { target_user_id, new_role } = await c.req.json();
    if (!target_user_id || !new_role) return c.json({ error: 'Missing parameters' }, 400);

    const targetUser = await db.select().from(users).where(eq(users.id, target_user_id)).limit(1);
    if (!targetUser.length) return c.json({ error: 'User not found' }, 404);

    if (targetUser[0].user_type === 'staff') {
      const existingStaff = await db.select().from(staff).where(eq(staff.user_id, target_user_id)).limit(1);
      if (existingStaff.length && ['admin', 'developer'].includes(existingStaff[0].staff_role)) {
        return c.json({ error: 'Cannot modify admin or developer roles' }, 403);
      }
    }

    const displayName = targetUser[0].username;

    let newUserType = 'student';
    if (new_role === 'teacher') newUserType = 'teacher';
    else if (['admin', 'developer', 'it_support', 'staff'].includes(new_role)) newUserType = 'staff';
    else if (new_role === 'student') newUserType = 'student';
    else return c.json({ error: 'Invalid role' }, 400);

    await db.transaction(async (tx) => {
      // 1. Update users table
      // @ts-ignore
      await tx.update(users).set({ user_type: newUserType }).where(eq(users.id, target_user_id));

      // 2. Upsert into corresponding table
      if (newUserType === 'staff') {
        const staffRole = new_role === 'staff' ? 'admin' : new_role;
        const existing = await tx.select().from(staff).where(eq(staff.user_id, target_user_id)).limit(1);
        if (existing.length) {
          await tx.update(staff).set({ staff_role: staffRole }).where(eq(staff.user_id, target_user_id));
        } else {
          await tx.insert(staff).values({ user_id: target_user_id, display_name: displayName, staff_role: staffRole });
        }
      } else if (newUserType === 'teacher') {
        const existing = await tx.select().from(teachers).where(eq(teachers.user_id, target_user_id)).limit(1);
        if (!existing.length) {
          await tx.insert(teachers).values({ user_id: target_user_id, display_name: displayName });
        }
      } else if (newUserType === 'student') {
        const existing = await tx.select().from(students).where(eq(students.user_id, target_user_id)).limit(1);
        if (!existing.length) {
          // student requires batch_year and batch_year_end
          const currentYear = new Date().getFullYear();
          await tx.insert(students).values({ user_id: target_user_id, display_name: displayName, batch_year: currentYear, batch_year_end: currentYear + 4 });
        }
      }
    });

    return c.json({ success: true, message: 'Role updated successfully' });
  } catch (err: any) {
    console.error('Role assign error:', err);
    return c.json({ error: 'Role assignment failed' }, 500);
  }
});

// Create User
adminRoutes.post('/users', async (c) => {
  try {
    const { username, name, password, user_type, mobile_number } = await c.req.json();
    if (!username || !name || !password || !user_type) return c.json({ error: 'Missing required fields' }, 400);

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    let baseType = 'student';
    if (user_type === 'teacher') baseType = 'teacher';
    else if (['admin', 'developer', 'it_support', 'staff'].includes(user_type)) baseType = 'staff';
    else if (user_type === 'student') baseType = 'student';
    else return c.json({ error: 'Invalid user type' }, 400);

    const result = await db.transaction(async (tx) => {
      // Create root user
      const [newUser] = await tx.insert(users).values({
        username,
        email: `${username}@silicon.ac.in`, // default email format
        password_hash,
        mobile_number,
        user_type: baseType
      }).returning();

      // Create profile based on type
      if (baseType === 'staff') {
        const staffRole = user_type === 'staff' ? 'admin' : user_type;
        await tx.insert(staff).values({ user_id: newUser.id, display_name: name, staff_role: staffRole });
      } else if (baseType === 'teacher') {
        await tx.insert(teachers).values({ user_id: newUser.id, display_name: name });
      } else if (baseType === 'student') {
        const currentYear = new Date().getFullYear();
        await tx.insert(students).values({ user_id: newUser.id, display_name: name, batch_year: currentYear, batch_year_end: currentYear + 4 });
      }

      return newUser;
    });

    return c.json({ success: true, message: 'User created successfully', user: { id: result.id, username: result.username } });
  } catch (err: any) {
    console.error('Create user error:', err);
    if (err.message?.includes('unique constraint')) {
       return c.json({ error: 'Username already exists' }, 400);
    }
    return c.json({ error: 'Failed to create user' }, 500);
  }
});

// Delete User
adminRoutes.delete('/users/:id', async (c) => {
  try {
    const userId = c.req.param('id');
    if (!userId) return c.json({ error: 'User ID required' }, 400);

    const targetUser = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!targetUser.length) return c.json({ error: 'User not found' }, 404);

    if (targetUser[0].user_type === 'staff') {
      const existingStaff = await db.select().from(staff).where(eq(staff.user_id, userId)).limit(1);
      if (existingStaff.length && ['admin', 'developer'].includes(existingStaff[0].staff_role)) {
        return c.json({ error: 'Cannot delete admin or developer accounts' }, 403);
      }
    }

    const deletedUser = await db.delete(users).where(eq(users.id, userId)).returning();
    if (!deletedUser.length) return c.json({ error: 'User not found' }, 404);

    return c.json({ success: true, message: 'User deleted successfully' });
  } catch (err: any) {
    console.error('Delete user error:', err);
    return c.json({ error: 'Failed to delete user' }, 500);
  }
});

export default adminRoutes;
