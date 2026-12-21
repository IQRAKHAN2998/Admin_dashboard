# Admin Dashboard

A full-stack admin dashboard.

- **Frontend:** React, Vite, TypeScript, Tailwind CSS
- **Backend:** Python, FastAPI
- **Database:** PostgreSQL

## Project structure

```
admin-dashboard/
├── backend/
│   ├── app/
│   │   ├── api/          # Route handlers (routers)
│   │   ├── core/         # Configuration and app-wide settings
│   │   ├── db/           # Engine, sessions, base model, connection check
│   │   ├── models/       # SQLAlchemy ORM models
│   │   ├── schemas/      # Pydantic request/response schemas
│   │   ├── services/     # Business logic
│   │   └── main.py       # FastAPI application entry point
│   ├── alembic/          # Database migrations
│   ├── alembic.ini
│   ├── tests/
│   └── requirements.txt
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/   # Reusable UI components
│   │   ├── pages/        # Dashboard pages
│   │   ├── lib/          # API client and helpers
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── index.css
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── .env.example
├── .gitignore
└── README.md
```

## Prerequisites

- Node.js 18 or newer and npm
- Python 3.11 or newer
- PostgreSQL 14 or newer

## 1. Database setup

The easiest option is Docker Compose, which starts PostgreSQL 16 and creates both the development database (`admin_dashboard`) and the test database (`admin_dashboard_test`). Docker Desktop must be running. Create `.env` first (section 2), because the database password is read from `DB_PASSWORD`. Then, from the project root:

```bash
docker compose up -d
```

The script that creates the test database runs only when the `pgdata` volume is first created. If you started the database before this change, create the test database once:

```bash
docker compose exec db psql -U postgres -c "CREATE DATABASE admin_dashboard_test;"
```

Without Docker, create the database that the backend will use:

```bash
createdb admin_dashboard
```

Or, from `psql`:

```sql
CREATE DATABASE admin_dashboard;
```

## 2. Environment variables

From the project root:

```bash
cp .env.example .env
```

Set `DB_PASSWORD` in `.env` to your PostgreSQL password, and set `JWT_SECRET_KEY` to a random string of at least 32 characters. Both values are required, and the backend will not start without them. Generate a secret with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Adjust the other `DB_*` values if they differ from the defaults. Never commit `.env`.

## 3. Backend setup

```bash
cd backend
python -m venv .venv

# macOS / Linux
source .venv/bin/activate
# Windows (PowerShell)
# .venv\Scripts\Activate.ps1

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Once running:

- API root: http://localhost:8000/
- Health check: http://localhost:8000/health
- Database check: http://localhost:8000/health/db (returns 503 if PostgreSQL is unreachable)
- Interactive API docs: http://localhost:8000/docs

## 4. Frontend setup

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

The app runs at http://localhost:5173. Requests from the frontend to `/api/*` are proxied to the backend on port 8000 (see `frontend/vite.config.ts`). The home page shows the backend health status as a quick connectivity check.

## Database migrations

Run these from the `backend/` folder with the virtual environment active:

```bash
alembic upgrade head                                  # apply all migrations
alembic revision --autogenerate -m "describe change"  # create a migration after editing models
alembic downgrade -1                                  # roll back the most recent migration
```

## Demo data

After `alembic upgrade head`, load sample data into the database from your `.env` (run from `backend/`):

```bash
python -m scripts.seed_demo
```

This creates three demo admins (`root@example.com` as `super_admin`, `admin@example.com` as `admin`, and `viewer@example.com` as `viewer`), five customers, six products, and three orders with payments. Set `SEED_ADMIN_PASSWORD` (at least 8 characters) to choose the demo admin password. If you don't set it, a random password is generated and printed once. The script is safe to run again: existing rows are left unchanged, and demo orders are added only to customers who have none. It refuses to run when `ENVIRONMENT=production`.

If the demo admins already existed, the generated password is not applied to them, so set `SEED_ADMIN_PASSWORD` when you want a known password.

## Timestamps

`created_at` is set by the database when a row is inserted. `updated_at` exists on `admins`, `users`, `products`, and `orders`. The ORM refreshes it on every update made through a session. Raw SQL `UPDATE` statements do not change it, so set `updated_at` yourself in any SQL you write by hand.

## Running tests

The test suite uses an in-memory SQLite database and dummy test-only settings, so it runs without `.env` and without PostgreSQL.

```bash
cd backend
pytest                                   # config tests and the health endpoint
RUN_DB_TESTS=1 pytest tests/test_database.py   # also checks a live PostgreSQL connection
RUN_DB_TESTS=1 pytest tests/test_migrations.py   # migrations and updated_at against the test database
```

The migration tests drop and recreate the `public` schema of the database named by `TEST_DB_NAME` (default `admin_dashboard_test`). They refuse to run unless that name ends in `_test`, and they never touch `DB_NAME`. The offline migration and `updated_at` checks run without the flag.

## Authentication

Admin accounts are stored in the `admins` table. Passwords are hashed with bcrypt, and sessions use short-lived JWT bearer tokens.

| Method | Path | Who can call it | Purpose |
| ------ | ---- | --------------- | ------- |
| POST | `/auth/register` | Anyone, only while no admin exists | Creates the first account, which becomes a `super_admin` |
| POST | `/auth/login` | Anyone | Returns `access_token` and `expires_in` |
| GET | `/auth/me` | Any active admin | Returns the current admin |
| POST | `/admins` | `super_admin` | Creates an admin with a chosen role |

Roles are `super_admin`, `admin`, and `viewer`. Accounts created through `POST /admins` default to `viewer`.

Example:

```bash
curl -X POST http://localhost:8000/auth/register -H "Content-Type: application/json" \
  -d '{"name": "Root", "email": "root@example.com", "password": "Correct-horse-1"}'

curl -X POST http://localhost:8000/auth/login -H "Content-Type: application/json" \
  -d '{"email": "root@example.com", "password": "Correct-horse-1"}'

curl http://localhost:8000/auth/me -H "Authorization: Bearer <access_token>"
```

Send the token as `Authorization: Bearer <token>`. The role and active status are read from the database on each request, so disabling an account takes effect immediately.

## Available scripts

| Location   | Command           | Purpose                              |
| ---------- | ----------------- | ------------------------------------ |
| frontend   | `npm run dev`     | Start the Vite dev server            |
| frontend   | `npm run build`   | Type-check and build for production  |
| frontend   | `npm run preview` | Preview the production build         |
| backend    | `uvicorn app.main:app --reload` | Start the API with auto-reload |
| backend    | `python -m scripts.seed_demo`   | Load demo data into the development database |
