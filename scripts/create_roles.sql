-- scripts/create_roles.sql
-- Creates required database roles for SiliconInduction

-- Revoke default public privileges
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON DATABASE silicon_app FROM PUBLIC;

-- 1. app_role: The role used by the Bun backend (via PgBouncer)
DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'app_role') THEN
        CREATE ROLE app_role WITH LOGIN PASSWORD 'SET_PASSWORD_HERE';
    END IF;
END $$;
GRANT CONNECT ON DATABASE silicon_app TO app_role;
GRANT USAGE ON SCHEMA public TO app_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_role;

-- 2. admin_role: Read-only access to sensitive data (e.g. Q&A student_id, quiz correct_option_id)
DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'admin_role') THEN
        CREATE ROLE admin_role WITH LOGIN PASSWORD 'SET_PASSWORD_HERE';
    END IF;
END $$;
GRANT CONNECT ON DATABASE silicon_app TO admin_role;
GRANT USAGE ON SCHEMA public TO admin_role;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO admin_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO admin_role;

-- 3. developer_role: Full access, used for schema migrations and DB administration
DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'developer_role') THEN
        CREATE ROLE developer_role WITH LOGIN PASSWORD 'SET_PASSWORD_HERE';
    END IF;
END $$;
GRANT CONNECT ON DATABASE silicon_app TO developer_role;
GRANT ALL PRIVILEGES ON DATABASE silicon_app TO developer_role;
GRANT ALL PRIVILEGES ON SCHEMA public TO developer_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO developer_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL PRIVILEGES ON TABLES TO developer_role;

-- 4. notif_service_role: Dedicated role for sending push notifications
DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'notif_service_role') THEN
        CREATE ROLE notif_service_role WITH LOGIN PASSWORD 'SET_PASSWORD_HERE';
    END IF;
END $$;
GRANT CONNECT ON DATABASE silicon_app TO notif_service_role;
GRANT USAGE ON SCHEMA public TO notif_service_role;
-- Only grant necessary tables; explicitly grant to specific columns later.
GRANT SELECT ON users TO notif_service_role;
GRANT SELECT, INSERT, UPDATE ON notification_log TO notif_service_role;

-- 5. import_role: Narrow role for bulk-import workers
DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'import_role') THEN
        CREATE ROLE import_role WITH LOGIN PASSWORD 'SET_PASSWORD_HERE';
    END IF;
END $$;
GRANT CONNECT ON DATABASE silicon_app TO import_role;
GRANT USAGE ON SCHEMA public TO import_role;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO import_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE ON TABLES TO import_role;
