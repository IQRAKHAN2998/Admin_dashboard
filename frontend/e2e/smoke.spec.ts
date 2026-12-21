import { test, expect } from './fixtures'

test('super admin can open the dashboard', async ({ superAdminPage }) => {
  await superAdminPage.goto('/dashboard')
  await expect(superAdminPage).toHaveURL(/\/dashboard\/?(?:\?.*)?$/)
  await expect(superAdminPage.getByRole('main')).toBeVisible()
  await expect(superAdminPage.getByRole('navigation').first()).toBeVisible()
})
