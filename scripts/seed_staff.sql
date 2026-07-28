-- scripts/seed_staff.sql
-- Seeds the initial developer staff accounts

-- Users
INSERT INTO users (id, username, password_hash, mobile_number, user_type, is_active)
VALUES 
    -- placeholder UUIDs
    ('00000000-0000-7000-8000-000000000001', 'debansu_dev', '$argon2id$v=19$m=65536,t=3,p=1$placeholder$placeholder', '9999999999', 'staff', true),
    ('00000000-0000-7000-8000-000000000002', 'sarthak_dev', '$argon2id$v=19$m=65536,t=3,p=1$placeholder$placeholder', '9999999998', 'staff', true);

-- Staff Table
INSERT INTO staff (user_id, display_name, employee_id, staff_role)
VALUES 
    ('00000000-0000-7000-8000-000000000001', 'Debansu', 'DEV-001', 'developer'),
    ('00000000-0000-7000-8000-000000000002', 'Sarthak', 'DEV-002', 'developer');
