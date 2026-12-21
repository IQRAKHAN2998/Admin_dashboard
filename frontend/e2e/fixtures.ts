import fs from 'node:fs'
import path from 'node:path'
import { test as base, expect, type Page } from '@playwright/test'
import { DEMO_ACCOUNTS, E2E_BASE_URL } from './helpers/demo-data'

type AuthFixtures = {
  superAdminPage: Page
  adminPage: Page
  viewerPage: Page
}

export const test = base.extend<AuthFixtures>({
  superAdminPage: async ({ browser }, use) => {
    const authFile = DEMO_ACCOUNTS.superAdmin.authFile
    if (!fs.existsSync(authFile)) throw new Error(`Missing ${path.basename(authFile)}; global setup must run first.`)
    const context = await browser.newContext({ storageState: authFile, baseURL: E2E_BASE_URL })
    try { await use(await context.newPage()) } finally { await context.close() }
  },
  adminPage: async ({ browser }, use) => {
    const authFile = DEMO_ACCOUNTS.admin.authFile
    if (!fs.existsSync(authFile)) throw new Error(`Missing ${path.basename(authFile)}; global setup must run first.`)
    const context = await browser.newContext({ storageState: authFile, baseURL: E2E_BASE_URL })
    try { await use(await context.newPage()) } finally { await context.close() }
  },
  viewerPage: async ({ browser }, use) => {
    const authFile = DEMO_ACCOUNTS.viewer.authFile
    if (!fs.existsSync(authFile)) throw new Error(`Missing ${path.basename(authFile)}; global setup must run first.`)
    const context = await browser.newContext({ storageState: authFile, baseURL: E2E_BASE_URL })
    try { await use(await context.newPage()) } finally { await context.close() }
  },
})

export { expect }
