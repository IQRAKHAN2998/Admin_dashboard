import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

const TARGET_DB_NAME = 'admin_dashboard_e2e'
const suppliedDbName = process.env.E2E_DB_NAME

// Do not allow an environment variable to redirect E2E tests to another database.
if (suppliedDbName !== undefined && suppliedDbName !== TARGET_DB_NAME) {
  throw new Error(`Refusing E2E database "${suppliedDbName}". Only "${TARGET_DB_NAME}" is permitted.`)
}

const FRONTEND_DIR = path.dirname(fileURLToPath(import.meta.url))
const BACKEND_DIR = path.resolve(FRONTEND_DIR, '..', 'backend')

/** The backend virtual environment's Python on Windows or Linux/macOS, or plain `python` when no venv exists. */
function backendPython(): string {
  const windowsPython = path.join(BACKEND_DIR, 'venv', 'Scripts', 'python.exe')
  const posixPython = path.join(BACKEND_DIR, 'venv', 'bin', 'python')
  if (fs.existsSync(windowsPython)) return `"${windowsPython}"`
  if (fs.existsSync(posixPython)) return `"${posixPython}"`
  return 'python'
}

// Keep every existing environment variable (DB credentials, SEED_ADMIN_PASSWORD, JWT secret).
// Only the database name and environment are fixed here.
const backendEnv: Record<string, string> = {}
for (const [key, value] of Object.entries(process.env)) {
  if (value !== undefined) backendEnv[key] = value
}
backendEnv.ENVIRONMENT = 'development'
backendEnv.DB_NAME = TARGET_DB_NAME

const python = backendPython()

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 2 : 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // Preparation runs first. The && ensures Uvicorn starts only if preparation succeeds.
      command: `${python} -m scripts.prepare_e2e_database && ${python} -m uvicorn app.main:app --host 127.0.0.1 --port 8000`,
      cwd: BACKEND_DIR,
      url: 'http://127.0.0.1:8000/health',
      env: backendEnv,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: 'npm run dev -- --strictPort',
      cwd: FRONTEND_DIR,
      url: 'http://localhost:5173',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
})
