-- scripts/column_privileges.sql
-- Applies column and table level privileges based on SACD.md Section 2

-- 1. fcm_token (users table)
REVOKE SELECT (fcm_token) ON users FROM app_role;
GRANT SELECT (fcm_token) ON users TO notif_service_role;

-- 2. staff_role (staff table)
REVOKE INSERT (staff_role), UPDATE (staff_role) ON staff FROM app_role;
GRANT INSERT (staff_role), UPDATE (staff_role) ON staff TO developer_role;

-- 3. student_id (questions table)
REVOKE SELECT (student_id) ON questions FROM app_role;
GRANT SELECT (student_id) ON questions TO admin_role;

-- 4. correct_option_id (quiz_questions table)
REVOKE SELECT (correct_option_id) ON quiz_questions FROM app_role;
GRANT SELECT (correct_option_id) ON quiz_questions TO admin_role;

-- 5. password_hash (users table) - Prevent import_role from overwriting passwords
REVOKE UPDATE (password_hash) ON users FROM import_role;

-- 6. antiragging_reports (antiragging_reports table) - v4.3 ADR-040/048
-- The app_role should not have any SELECT access to this sensitive table
REVOKE SELECT ON antiragging_reports FROM app_role;
