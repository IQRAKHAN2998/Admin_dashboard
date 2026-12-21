import { expect, test } from './fixtures'
import { apiWrite, assertOk } from './helpers/api'
import { E2E_BASE_URL, uniqueName } from './helpers/demo-data'
import { createTestAdmin } from './helpers/admins'
import { newTestPassword, signInThroughForm } from './helpers/ui'

test.describe('Settings', () => {
  test('super admin saves a system setting and the original value is restored', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/settings')
    await expect(superAdminPage.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()

    const threshold = superAdminPage.getByLabel('Low-stock threshold', { exact: true })
    await expect(threshold).toHaveValue(/^\d+$/)
    const original = Number(await threshold.inputValue())
    const changed = original + 1

    try {
      await threshold.fill(String(changed))
      await superAdminPage.getByRole('button', { name: 'Save settings', exact: true }).click()
      await expect(superAdminPage.getByText('Settings saved.', { exact: true })).toBeVisible()
      await expect(superAdminPage.getByLabel('Low-stock threshold', { exact: true })).toHaveValue(String(changed))
    } finally {
      // Restore the seeded value so other tests see the same settings.
      const restore = await apiWrite(superAdminPage.context(), 'PATCH', '/settings', { low_stock_threshold: original })
      await assertOk(restore, 'Restoring the low-stock threshold')
    }
  })
})

test.describe('Profile', () => {
  test('super admin sees their own account details', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/profile')
    await expect(superAdminPage.getByRole('heading', { name: 'Profile', exact: true })).toBeVisible()
    const main = superAdminPage.getByRole('main')
    await expect(main.getByText('root@example.com', { exact: true })).toBeVisible()
    await expect(main.getByText('Super admin', { exact: true })).toBeVisible()
  })

  test('a wrong current password is rejected', async ({ superAdminPage }) => {
    // Safe: the server rejects the request, so the seeded password never changes.
    const replacement = newTestPassword()
    await superAdminPage.goto('/dashboard/profile')
    await superAdminPage.getByLabel('Current password', { exact: true }).fill('WrongPassword1')
    await superAdminPage.getByLabel('New password', { exact: true }).fill(replacement)
    await superAdminPage.getByLabel('Confirm new password', { exact: true }).fill(replacement)
    await superAdminPage.getByRole('button', { name: 'Change password', exact: true }).click()
    await expect(superAdminPage.getByRole('alert')).toContainText('Current password is incorrect')
  })

  test('an admin changes their display name and password, then signs in with the new password', async ({
    superAdminPage,
    browser,
  }) => {
    // A throwaway admin, so the seeded accounts keep their passwords and names.
    const account = await createTestAdmin(superAdminPage.context(), 'admin')
    const newName = uniqueName('E2E Renamed')
    const newPassword = newTestPassword()

    const context = await browser.newContext({ baseURL: E2E_BASE_URL })
    try {
      const page = await context.newPage()
      await signInThroughForm(page, account.email, account.password)

      await page.goto('/dashboard/profile')
      await page.getByLabel('Display name', { exact: true }).fill(newName)
      await page.getByRole('button', { name: 'Save name', exact: true }).click()
      await expect(page.getByText('Name saved.', { exact: true })).toBeVisible()
      await expect(page.getByRole('banner').getByRole('link', { name: newName, exact: true })).toBeVisible()

      await page.getByLabel('Current password', { exact: true }).fill(account.password)
      await page.getByLabel('New password', { exact: true }).fill(newPassword)
      await page.getByLabel('Confirm new password', { exact: true }).fill(newPassword)
      await page.getByRole('button', { name: 'Change password', exact: true }).click()
      await expect(page.getByText(/Password changed/)).toBeVisible()

      await page.getByRole('button', { name: 'Log out', exact: true }).click()
      await expect(page).toHaveURL(/\/login/)

      await signInThroughForm(page, account.email, newPassword)
      await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible()
    } finally {
      await context.close()
    }
  })
})
