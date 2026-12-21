import { expect, test } from './fixtures'
import { DEMO_ACCOUNTS } from './helpers/demo-data'
import { seedPassword, signInThroughForm } from './helpers/ui'

test.describe('Authentication', () => {
  test('shows the sign-in form', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByRole('heading', { name: 'Sign in', level: 1 })).toBeVisible()
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  })

  test('shows field errors when the form is submitted empty', async ({ page }) => {
    await page.goto('/login')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByText('Enter your email address.')).toBeVisible()
    await expect(page.getByText('Enter your password.')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
  })

  test('rejects a wrong password with a generic message', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Email', { exact: true }).fill(DEMO_ACCOUNTS.superAdmin.email)
    await page.getByLabel('Password', { exact: true }).fill('not-the-right-password-1')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('Invalid email or password')
    await expect(page).toHaveURL(/\/login$/)
  })

  test('signs in a super admin and opens the overview', async ({ page }) => {
    await signInThroughForm(page, DEMO_ACCOUNTS.superAdmin.email, seedPassword())
    await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible()
  })

  test('sends anonymous visitors from the dashboard to sign in', async ({ page }) => {
    await page.goto('/dashboard/users')
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible()
  })

  test('logging out ends the session', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard')
    await expect(superAdminPage.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible()
    await superAdminPage.getByRole('button', { name: 'Log out', exact: true }).click()
    await expect(superAdminPage).toHaveURL(/\/login/)

    await superAdminPage.goto('/dashboard/users')
    await expect(superAdminPage).toHaveURL(/\/login/)
  })
})
