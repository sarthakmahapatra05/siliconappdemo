import { Hono } from 'hono';
import { db } from '../db';
import { students, users, teachers, staff } from '../../db/schema/02_auth';
import { facultyAdvisorGroups } from '../../db/schema/03_subroles';
import { eq, inArray, count, isNull, sql } from 'drizzle-orm';
import { jwtMiddleware, roleMiddleware } from '../middleware/auth';
import { attendxSessions } from '../../db/schema/09_attendx';
import { events, attendance } from '../../db/schema/05_events';
import { questions } from '../../db/schema/06_qna';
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

adminRoutes.post('/mentors/bulk-allot', async (c) => {
  try {
    const data: { sic_number?: string; student_mentor_id_ref?: string; group_name: string }[] = await c.req.json();
    if (!Array.isArray(data) || data.length === 0) {
      return c.json({ error: 'Invalid payload, expected array with student_mentor_id_ref/sic_number and group_name' }, 400);
    }

    const result = await db.transaction(async (tx) => {
      let successCount = 0;
      let errors: string[] = [];

      const uniqueGroupNames = [...new Set(data.map(r => r.group_name))];
      const groups = await tx.select().from(facultyAdvisorGroups).where(inArray(facultyAdvisorGroups.group_name, uniqueGroupNames));
      const groupMap = new Map(groups.map(g => [g.group_name, g.id]));

      for (const row of data) {
        const groupId = groupMap.get(row.group_name);
        const targetUsername = row.student_mentor_id_ref || row.sic_number;
        
        if (!groupId) {
          errors.push(`Row with username ${targetUsername}: Group '${row.group_name}' not found.`);
          continue;
        }

        const user = await tx.select({ id: users.id }).from(users).where(eq(users.username, targetUsername!)).limit(1);
        if (!user.length) {
          errors.push(`Row with username ${targetUsername}: User not found.`);
          continue;
        }

        const [updated] = await tx
          .update(facultyAdvisorGroups)
          .set({ student_mentor_id: user[0].id })
          .where(eq(facultyAdvisorGroups.id, groupId))
          .returning({ id: facultyAdvisorGroups.id });

        if (updated) {
          successCount++;
        } else {
          errors.push(`Row with username ${targetUsername}: Group update failed.`);
        }
      }

      return { successCount, errors };
    });

    return c.json({ 
      success: true, 
      message: `Successfully allocated ${result.successCount} student mentors.`, 
      errors: result.errors.length > 0 ? result.errors : undefined 
    });

  } catch (err: any) {
    console.error(err);
    return c.json({ error: 'Internal Server Error' }, 500);
  }
});

adminRoutes.post('/groups', async (c) => {
  try {
    const { group_name, academic_year, advisor_head_username, faculty_advisor_username, student_mentor_username, max_students } = await c.req.json();
    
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

    // Find student mentor (Optional)
    let studentMentorId = null;
    if (student_mentor_username) {
      const mentorRes = await db.select({ id: users.id })
        .from(users)
        .innerJoin(students, eq(users.id, students.user_id))
        .where(eq(users.username, student_mentor_username)).limit(1);
      
      if (!mentorRes.length) return c.json({ error: `Student not found for student mentor: ${student_mentor_username}. Ensure they have a Student profile.` }, 404);
      studentMentorId = mentorRes[0].id;
    }

    const [newGroup] = await db.insert(facultyAdvisorGroups).values({
      group_name,
      academic_year: parseInt(academic_year, 10) || new Date().getFullYear(),
      advisor_head_id: headRes[0].id,
      faculty_advisor_id: faRes[0].id,
      student_mentor_id: studentMentorId,
      max_students: parseInt(max_students, 10) || 15
    }).returning();

    return c.json({ success: true, message: `Group ${group_name} created successfully.`, group: newGroup });
  } catch (error: any) {
    console.error('Create group error:', error);
    return c.json({ error: 'Internal Server Error', details: error.message }, 500);
  }
});

adminRoutes.get('/groups', async (c) => {
  try {
    const allGroups = await db.select({
      id: facultyAdvisorGroups.id,
      group_name: facultyAdvisorGroups.group_name,
      academic_year: facultyAdvisorGroups.academic_year,
      max_students: facultyAdvisorGroups.max_students,
      advisor_head_id: facultyAdvisorGroups.advisor_head_id,
      faculty_advisor_id: facultyAdvisorGroups.faculty_advisor_id,
      student_mentor_id: facultyAdvisorGroups.student_mentor_id,
      is_active: facultyAdvisorGroups.is_active
    }).from(facultyAdvisorGroups);

    // Get student counts
    const counts = await db.select({
      group_id: students.faculty_advisor_group_id,
      count: count(students.user_id)
    }).from(students).where(sql`${students.faculty_advisor_group_id} IS NOT NULL`).groupBy(students.faculty_advisor_group_id);

    const countMap = new Map(counts.map(c => [c.group_id, Number(c.count)]));

    // Get relevant users
    const userIds = new Set<string>();
    allGroups.forEach(g => {
      if (g.advisor_head_id) userIds.add(g.advisor_head_id);
      if (g.faculty_advisor_id) userIds.add(g.faculty_advisor_id);
      if (g.student_mentor_id) userIds.add(g.student_mentor_id);
    });

    let usersData: any[] = [];
    if (userIds.size > 0) {
      usersData = await db.select({ id: users.id, username: users.username, display_name: sql`COALESCE(${students.display_name}, ${teachers.display_name}, 'Unknown')`.as('display_name') })
        .from(users)
        .leftJoin(students, eq(users.id, students.user_id))
        .leftJoin(teachers, eq(users.id, teachers.user_id))
        .where(inArray(users.id, Array.from(userIds)));
    }

    const userMap = new Map(usersData.map(u => [u.id, u]));

    const enrichedGroups = allGroups.map(g => ({
      ...g,
      student_count: countMap.get(g.id) || 0,
      advisor_head: g.advisor_head_id ? userMap.get(g.advisor_head_id) : null,
      faculty_advisor: g.faculty_advisor_id ? userMap.get(g.faculty_advisor_id) : null,
      student_mentor: g.student_mentor_id ? userMap.get(g.student_mentor_id) : null,
    }));

    return c.json(enrichedGroups);
  } catch (error: any) {
    console.error('Fetch groups error:', error);
    return c.json({ error: 'Internal Server Error' }, 500);
  }
});

adminRoutes.get('/groups/:groupId/students', async (c) => {
  try {
    const groupId = c.req.param('groupId');
    const groupStudents = await db.select({
      id: students.user_id,
      username: users.username,
      display_name: students.display_name,
      roll_number: students.roll_number,
      section: students.section
    })
    .from(students)
    .innerJoin(users, eq(students.user_id, users.id))
    .where(eq(students.faculty_advisor_group_id, groupId));

    return c.json(groupStudents);
  } catch (error: any) {
    console.error('Fetch group students error:', error);
    return c.json({ error: 'Internal Server Error' }, 500);
  }
});

adminRoutes.post('/groups/:groupId/students', async (c) => {
  try {
    const groupId = c.req.param('groupId');
    const { username } = await c.req.json();
    
    const userRes = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
    if (!userRes.length) return c.json({ error: 'User not found' }, 404);
    
    const [updated] = await db.update(students)
      .set({ faculty_advisor_group_id: groupId })
      .where(eq(students.user_id, userRes[0].id))
      .returning();
      
    if (!updated) return c.json({ error: 'Student profile not found' }, 404);
    return c.json({ success: true, message: 'Student added successfully' });
  } catch (error: any) {
    console.error('Add student error:', error);
    return c.json({ error: 'Internal Server Error' }, 500);
  }
});

adminRoutes.delete('/groups/:groupId/students/:username', async (c) => {
  try {
    const groupId = c.req.param('groupId');
    const username = c.req.param('username');
    
    const userRes = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
    if (!userRes.length) return c.json({ error: 'User not found' }, 404);
    
    const [updated] = await db.update(students)
      .set({ faculty_advisor_group_id: null })
      .where(sql`${students.user_id} = ${userRes[0].id} AND ${students.faculty_advisor_group_id} = ${groupId}`)
      .returning();
      
    if (!updated) return c.json({ error: 'Student not in this group' }, 400);
    return c.json({ success: true, message: 'Student removed successfully' });
  } catch (error: any) {
    console.error('Remove student error:', error);
    return c.json({ error: 'Internal Server Error' }, 500);
  }
});

adminRoutes.patch('/groups/:groupId', async (c) => {
  try {
    const groupId = c.req.param('groupId');
    const { advisor_head_username, faculty_advisor_username, student_mentor_username } = await c.req.json();
    
    const updates: any = {};
    
    if (advisor_head_username !== undefined) {
      if (!advisor_head_username) updates.advisor_head_id = null;
      else {
        const h = await db.select({ id: users.id }).from(users).where(eq(users.username, advisor_head_username)).limit(1);
        if (!h.length) return c.json({ error: 'Advisor head not found' }, 404);
        updates.advisor_head_id = h[0].id;
      }
    }
    if (faculty_advisor_username !== undefined) {
      if (!faculty_advisor_username) updates.faculty_advisor_id = null;
      else {
        const fa = await db.select({ id: users.id }).from(users).where(eq(users.username, faculty_advisor_username)).limit(1);
        if (!fa.length) return c.json({ error: 'Faculty advisor not found' }, 404);
        updates.faculty_advisor_id = fa[0].id;
      }
    }
    if (student_mentor_username !== undefined) {
      if (!student_mentor_username) updates.student_mentor_id = null;
      else {
        const sm = await db.select({ id: users.id }).from(users).where(eq(users.username, student_mentor_username)).limit(1);
        if (!sm.length) return c.json({ error: 'Student mentor not found' }, 404);
        updates.student_mentor_id = sm[0].id;
      }
    }
    
    if (Object.keys(updates).length > 0) {
      await db.update(facultyAdvisorGroups).set(updates).where(eq(facultyAdvisorGroups.id, groupId));
    }
    
    return c.json({ success: true, message: 'Group updated successfully' });
  } catch (error: any) {
    console.error('Update group error:', error);
    return c.json({ error: 'Internal Server Error' }, 500);
  }
});

adminRoutes.post('/bulk-allot', async (c) => {
  try {
    const data: { sic_number?: string; user_id_ref?: string; group_name?: string; faculty_advisor_group_id_ref?: string }[] = await c.req.json();
    if (!Array.isArray(data) || data.length === 0) {
      return c.json({ error: 'Invalid payload, expected array with user_id_ref/sic_number and faculty_advisor_group_id_ref/group_name' }, 400);
    }

    // Process inside a transaction
    const result = await db.transaction(async (tx) => {
      let successCount = 0;
      let errors: string[] = [];

      // Fetch all unique group names needed
      const uniqueGroupNames = [...new Set(data.map(r => r.faculty_advisor_group_id_ref || r.group_name).filter(Boolean) as string[])];
      
      const groups = await tx.select().from(facultyAdvisorGroups).where(inArray(facultyAdvisorGroups.group_name, uniqueGroupNames));
      
      const groupMap = new Map(groups.map(g => [g.group_name, g.id]));

      for (const row of data) {
        const targetGroup = row.faculty_advisor_group_id_ref || row.group_name;
        const targetUsername = row.user_id_ref || row.sic_number;

        if (!targetGroup || !targetUsername) {
           errors.push(`Row missing username or group name.`);
           continue;
        }

        const groupId = groupMap.get(targetGroup);
        
        if (!groupId) {
          errors.push(`Row with username ${targetUsername}: Group '${targetGroup}' not found.`);
          continue;
        }

        // Find user by username
        const user = await tx.select({ id: users.id }).from(users).where(eq(users.username, targetUsername)).limit(1);
        
        if (!user.length) {
          errors.push(`Row with username ${targetUsername}: User not found.`);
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
          errors.push(`Row with username ${targetUsername}: Student update failed.`);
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

// Reset User Password
adminRoutes.patch('/users/:id/reset-password', async (c) => {
  try {
    const userId = c.req.param('id');
    if (!userId) return c.json({ error: 'User ID required' }, 400);

    const targetUser = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!targetUser.length) return c.json({ error: 'User not found' }, 404);

    // Generate a secure random password (8 chars alphanumeric)
    const newPassword = Math.random().toString(36).slice(-8);
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(newPassword, salt);

    await db.update(users).set({ password_hash }).where(eq(users.id, userId));

    // Return the plaintext password so admin can share it with the user
    return c.json({ 
      success: true, 
      message: 'Password reset successfully', 
      new_password: newPassword,
      username: targetUser[0].username
    });
  } catch (err: any) {
    console.error('Reset password error:', err);
    return c.json({ error: 'Failed to reset password' }, 500);
  }
});

// --- EVENTS CRUD ---

adminRoutes.get('/events', async (c) => {
  try {
    const allEvents = await db.select().from(events);
    return c.json({ events: allEvents });
  } catch (err: any) {
    console.error('Fetch events error:', err);
    return c.json({ error: 'Failed to fetch events' }, 500);
  }
});

adminRoutes.post('/events', async (c) => {
  try {
    const user = c.get('user');
    const { title, description, starts_at, ends_at, series_label, mode } = await c.req.json();
    
    if (!title || !starts_at || !ends_at) {
      return c.json({ error: 'Missing required fields' }, 400);
    }

    const [newEvent] = await db.insert(events).values({
      title,
      description,
      starts_at: new Date(starts_at),
      ends_at: new Date(ends_at),
      series_label,
      mode: mode || 'offline',
      created_by: user.uid
    }).returning();

    return c.json({ success: true, event: newEvent });
  } catch (err: any) {
    console.error('Create event error:', err);
    return c.json({ error: 'Failed to create event' }, 500);
  }
});

adminRoutes.put('/events/:id', async (c) => {
  try {
    const id = c.req.param('id');
    const { title, description, starts_at, ends_at, series_label, mode } = await c.req.json();

    const [updatedEvent] = await db.update(events).set({
      title,
      description,
      starts_at: starts_at ? new Date(starts_at) : undefined,
      ends_at: ends_at ? new Date(ends_at) : undefined,
      series_label,
      mode,
      updated_at: new Date()
    }).where(eq(events.id, id)).returning();

    return c.json({ success: true, event: updatedEvent });
  } catch (err: any) {
    console.error('Update event error:', err);
    return c.json({ error: 'Failed to update event' }, 500);
  }
});

adminRoutes.delete('/events/:id', async (c) => {
  try {
    const id = c.req.param('id');
    await db.delete(events).where(eq(events.id, id));
    return c.json({ success: true });
  } catch (err: any) {
    console.error('Delete event error:', err);
    return c.json({ error: 'Failed to delete event' }, 500);
  }
});

// --- Q&A CRUD ---

adminRoutes.get('/qa', async (c) => {
  try {
    const allQuestions = await db.select().from(questions);
    return c.json({ questions: allQuestions });
  } catch (err: any) {
    console.error('Fetch QA error:', err);
    return c.json({ error: 'Failed to fetch questions' }, 500);
  }
});

adminRoutes.put('/qa/:id', async (c) => {
  try {
    const id = c.req.param('id');
    const { status } = await c.req.json(); // 'approved' or 'rejected'
    
    if (!status || !['approved', 'rejected', 'pending'].includes(status)) {
      return c.json({ error: 'Invalid status' }, 400);
    }

    const [updatedQ] = await db.update(questions).set({
      status
    }).where(eq(questions.id, id)).returning();

    return c.json({ success: true, question: updatedQ });
  } catch (err: any) {
    console.error('Update QA error:', err);
    return c.json({ error: 'Failed to update question' }, 500);
  }
});

// --- ATTENDANCE CRUD ---
// (Moved to cms.ts for shared access across roles)
// --- MASTER USER PROVISIONING ---
adminRoutes.post('/users/master-upload', async (c) => {
  try {
    const data = await c.req.json();
    if (!Array.isArray(data)) return c.json({ error: 'Expected an array of users' }, 400);

    const result = await db.transaction(async (tx) => {
      let successCount = 0;
      let errors: string[] = [];

      // Fetch groups cache to link users to groups by name
      const allGroups = await tx.select().from(facultyAdvisorGroups);
      const groupMap = new Map(allGroups.map(g => [g.group_name.toLowerCase(), g.id]));

      for (let i = 0; i < data.length; i++) {
        const row = data[i];
        const { username, full_name, role, mother_name, dob, email, mobile_number, group_name, batch_year } = row;
        
        if (!username || !full_name || !role) {
          errors.push(`Row ${i + 1}: Missing username, full_name, or role.`);
          continue;
        }

        // Determine password
        let rawPassword = '';
        if (role === 'student' && mother_name && dob) {
           // lowercase mother's first name
           const motherFirst = mother_name.trim().split(' ')[0].toLowerCase();
           rawPassword = `${motherFirst}@${dob}`; // dob expected in ddmmyy
        } else if (['teacher', 'student_mentor', 'staff'].includes(role)) {
           const firstName = full_name.trim().split(' ')[0].toLowerCase();
           rawPassword = `${firstName}@${username}`;
        } else {
           rawPassword = 'Induction@2026'; // fallback
        }

        const password_hash = await bcrypt.hash(rawPassword, 10);
        
        // Insert User
        let userId;
        try {
          const [newUser] = await tx.insert(users).values({
            username,
            email: email || null,
            password_hash,
            mobile_number: mobile_number || '0000000000',
            user_type: role as any,
          }).onConflictDoNothing({ target: users.username }).returning({ id: users.id });
          
          if (!newUser) {
            // User exists, grab their ID
            const existing = await tx.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
            userId = existing[0].id;
          } else {
            userId = newUser.id;
          }
        } catch(e:any) {
           errors.push(`Row ${i + 1}: Failed to create user ${username}.`);
           continue;
        }

        let groupId = group_name ? groupMap.get(group_name.toLowerCase()) : null;

        // Route Profile Creation
        try {
          if (role === 'student' || role === 'student_mentor') {
            await tx.insert(students).values({
              user_id: userId,
              display_name: full_name,
              batch_year: parseInt(batch_year) || new Date().getFullYear(),
              batch_year_end: (parseInt(batch_year) || new Date().getFullYear()) + 4,
              semester: 1,
              faculty_advisor_group_id: groupId || null
            }).onConflictDoUpdate({
              target: students.user_id,
              set: {
                 display_name: full_name,
                 faculty_advisor_group_id: groupId || null
              }
            });
          } else if (role === 'teacher') {
            await tx.insert(teachers).values({
              user_id: userId,
              display_name: full_name,
            }).onConflictDoUpdate({
              target: teachers.user_id,
              set: { display_name: full_name }
            });
          } else if (role === 'staff') {
            await tx.insert(staff).values({
              user_id: userId,
              display_name: full_name,
            }).onConflictDoUpdate({
              target: staff.user_id,
              set: { display_name: full_name }
            });
          }
          successCount++;
        } catch(e:any) {
           errors.push(`Row ${i + 1}: Failed to create profile for ${username}.`);
        }
      }

      return { successCount, errors };
    });

    return c.json({ success: true, message: `Processed ${result.successCount} users.`, errors: result.errors });

  } catch (error: any) {
    console.error('Master upload error:', error);
    return c.json({ error: 'Internal Server Error' }, 500);
  }
});

export default adminRoutes;
