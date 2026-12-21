import { expect, test } from './fixtures'

test.describe('Notifications', () => {
  test('shows the notifications page with its filters and the top-bar bell', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/notifications')
    await expect(superAdminPage.getByRole('heading', { name: 'Notifications', exact: true })).toBeVisible()
    await expect(superAdminPage.getByLabel('Type', { exact: true })).toBeVisible()
    await expect(superAdminPage.getByLabel('Show', { exact: true })).toBeVisible()
    // The bell lives in the top bar; scope to the banner so the sidebar link is not matched too.
    await expect(superAdminPage.getByRole('banner').getByRole('link', { name: /^Notifications/ })).toBeVisible()
  })

  test('filters to unread notifications', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/notifications')
    await superAdminPage.getByLabel('Show', { exact: true }).selectOption('unread')
    await expect(superAdminPage.getByLabel('Show', { exact: true })).toHaveValue('unread')
    await expect(superAdminPage).toHaveURL(/read=unread/)
  })
})

test.describe('Analytics', () => {
  test('shows the report for the default date range', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/analytics')
    await expect(superAdminPage.getByRole('heading', { name: 'Analytics', exact: true })).toBeVisible()
    await expect(superAdminPage.getByText('Revenue over time', { exact: true })).toBeVisible()
    await expect(superAdminPage.getByText('Top products by revenue', { exact: true })).toBeVisible()
    await expect(superAdminPage.getByText('Orders by status', { exact: true })).toBeVisible()
    await expect(superAdminPage.getByLabel('Start date', { exact: true })).toHaveValue(/^\d{4}-\d{2}-\d{2}$/)
    await expect(superAdminPage.getByLabel('End date', { exact: true })).toHaveValue(/^\d{4}-\d{2}-\d{2}$/)
  })

  test('rejects a reversed date range', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/analytics')
    await superAdminPage.getByLabel('Start date', { exact: true }).fill('2030-01-10')
    await superAdminPage.getByLabel('End date', { exact: true }).fill('2030-01-01')
    await expect(superAdminPage.getByRole('alert')).toContainText('The end date must be on or after the start date.')
  })

  test('viewer can read analytics', async ({ viewerPage }) => {
    await viewerPage.goto('/dashboard/analytics')
    await expect(viewerPage.getByText('Revenue over time', { exact: true })).toBeVisible()
  })
})
