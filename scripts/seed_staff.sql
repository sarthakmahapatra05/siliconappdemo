-- scripts/seed_staff.sql
-- Seeds the initial developer staff accounts

-- Users
INSERT INTO users (id, username, password_hash, mobile_number, user_type, is_active)
VALUES 
    -- placeholder UUIDs
    ('00000000-0000-7000-8000-000000000001', 'debansu_dev', '$2b$10$3lKdDCH/FXr1/opmaX1Ha.pshUJWNUW0Dm.Q4LHhF0NxB8DYWgIgW', '9999999999', 'staff', true),
    ('00000000-0000-7000-8000-000000000002', 'sarthak_dev', '$2b$10$3lKdDCH/FXr1/opmaX1Ha.pshUJWNUW0Dm.Q4LHhF0NxB8DYWgIgW', '9999999998', 'staff', true);

-- Staff Table
INSERT INTO staff (user_id, display_name, staff_role)
VALUES 
    ('00000000-0000-7000-8000-000000000001', 'Debansu', 'developer'),
    ('00000000-0000-7000-8000-000000000002', 'Sarthak', 'developer');
