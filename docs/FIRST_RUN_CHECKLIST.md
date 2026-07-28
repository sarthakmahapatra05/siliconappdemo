# FIRST_RUN_CHECKLIST.md

Follow these steps to initialize the database and application for the first time.

## 1. Enable pg_trgm extension
Run the following command against the `postgres` container or directly in psql:
```bash
docker exec -it postgres psql -U siapp -d silicon_app -c "CREATE EXTENSION IF NOT EXISTS pg_trgm;"
```

## 2. Run Drizzle Kit Migrations
Run the Drizzle migrations to generate the tables from the schema definitions:
```bash
cd api
bun run db:migrate
```
*Note: This relies on `drizzle-kit push:pg` or a custom migrate script in the `api/package.json`.*

## 3. Create Roles
Run the roles script to create the required database users:
```bash
docker exec -i postgres psql -U siapp -d silicon_app < scripts/create_roles.sql
```

## 4. Apply Column Privileges
Apply the restricted column-level privileges:
```bash
docker exec -i postgres psql -U siapp -d silicon_app < scripts/column_privileges.sql
```

## 5. Seed Initial Data
Seed the developer accounts (and any other static lookup data):
```bash
docker exec -i postgres psql -U siapp -d silicon_app < scripts/seed_staff.sql
```

## 6. Verify
1. List all tables to ensure 77 tables exist:
   ```bash
   docker exec -it postgres psql -U siapp -d silicon_app -c "\dt"
   ```
2. Check that all services are healthy:
   ```bash
   docker compose ps
   ```
