-- Creates the database used by the migration tests (backend/tests/test_migrations.py).
-- Docker runs this file only when the pgdata volume is first created.
-- If the volume already exists, create the database manually instead:
--   docker compose exec db psql -U postgres -c "CREATE DATABASE admin_dashboard_test;"
CREATE DATABASE admin_dashboard_test;
