import { Hono } from 'hono';
import { db } from '../db';
import { students } from '../../db/schema/02_auth';
import { facultyAdvisorGroups } from '../../db/schema/03_subroles';
import { eq, inArray } from 'drizzle-orm';
import { jwtMiddleware, roleMiddleware } from '../middleware/auth';

const adminRoutes = new Hono();

// Apply auth and RBAC globally for this route group
adminRoutes.use('*', jwtMiddleware(), roleMiddleware(['superadmin', 'admin', 'developer']));

adminRoutes.post('/bulk-allot', async (c) => {
  try {
    const data: { roll_number: number; group_name: string }[] = await c.req.json();
    if (!Array.isArray(data) || data.length === 0) {
      return c.json({ error: 'Invalid payload, expected array of { roll_number, group_name }' }, 400);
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
          errors.push(`Row with roll_number ${row.roll_number}: Group '${row.group_name}' not found.`);
          continue;
        }

        // Try updating the student
        const [updated] = await tx
          .update(students)
          .set({ faculty_advisor_group_id: groupId })
          .where(eq(students.roll_number, row.roll_number))
          .returning({ user_id: students.user_id });

        if (updated) {
          successCount++;
        } else {
          errors.push(`Row with roll_number ${row.roll_number}: Student not found.`);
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

export default adminRoutes;
