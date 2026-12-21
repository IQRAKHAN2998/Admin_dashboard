import { expect, test } from './fixtures'

test.describe('Dashboard overview', () => {
  test('shows the overview sections for a super admin', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard')
    await expect(superAdminPage.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible()
    await expect(superAdminPage.getByText('Recent orders', { exact: true })).toBeVisible()
    await expect(superAdminPage.getByText('Low-stock products', { exact: true })).toBeVisible()
    await expect(superAdminPage.getByText('Unread notifications', { exact: true })).toBeVisible()
  })

  test('shows the signed-in admin name and role in the top bar', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard')
    const banner = superAdminPage.getByRole('banner')
    await expect(banner.getByRole('link', { name: 'Demo Root', exact: true })).toBeVisible()
    await expect(banner.getByText('Super admin', { exact: true })).toBeVisible()
  })

  test('moves between sections from the sidebar', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard')
    const nav = superAdminPage.getByRole('navigation', { name: 'Main' })

    await nav.getByRole('link', { name: 'Products', exact: true }).click()
    await expect(superAdminPage.getByRole('heading', { name: 'Products', exact: true })).toBeVisible()

    await nav.getByRole('link', { name: 'Orders', exact: true }).click()
    await expect(superAdminPage.getByRole('heading', { name: 'Orders', exact: true })).toBeVisible()
  })
})
