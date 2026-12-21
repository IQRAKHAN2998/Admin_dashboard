import { expect, test } from './fixtures'
import { apiWrite } from './helpers/api'
import { uniqueEmail, uniqueName } from './helpers/demo-data'
import { newTestPassword } from './helpers/ui'

test.describe('Permissions by role', () => {
  test('viewer sees only read-only sections in the sidebar', async ({ viewerPage }) => {
    await viewerPage.goto('/dashboard')
    const nav = viewerPage.getByRole('navigation', { name: 'Main' })
    await expect(nav.getByRole('link', { name: 'Users', exact: true })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Orders', exact: true })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Admins', exact: true })).toHaveCount(0)
    await expect(nav.getByRole('link', { name: 'Settings', exact: true })).toHaveCount(0)
  })

  test('viewer cannot open admin-only or write pages', async ({ viewerPage }) => {
    for (const path of ['/dashboard/admins', '/dashboard/settings', '/dashboard/users/new', '/dashboard/orders/new']) {
      await viewerPage.goto(path)
      await expect(viewerPage.getByText('Access restricted', { exact: true })).toBeVisible()
    }
  })

  test('viewer sees no create buttons on list pages', async ({ viewerPage }) => {
    await viewerPage.goto('/dashboard/users')
    await expect(viewerPage.getByRole('heading', { name: 'Users', exact: true })).toBeVisible()
    await expect(viewerPage.getByRole('button', { name: 'New customer', exact: true })).toHaveCount(0)

    await viewerPage.goto('/dashboard/products')
    await expect(viewerPage.getByRole('heading', { name: 'Products', exact: true })).toBeVisible()
    await expect(viewerPage.getByRole('button', { name: 'New product', exact: true })).toHaveCount(0)

    await viewerPage.goto('/dashboard/orders')
    await expect(viewerPage.getByRole('heading', { name: 'Orders', exact: true })).toBeVisible()
    await expect(viewerPage.getByRole('button', { name: 'New order', exact: true })).toHaveCount(0)
  })

  test('the API rejects a write from a viewer', async ({ viewerPage }) => {
    const response = await apiWrite(viewerPage.context(), 'POST', '/users', {
      name: 'Viewer Should Not Create',
      email: uniqueEmail('e2e.blocked'),
      phone: null,
      status: 'active',
    })
    expect(response.status()).toBe(403)
  })

  test('admin can create customers and orders but not manage admins or settings', async ({ adminPage }) => {
    await adminPage.goto('/dashboard')
    const nav = adminPage.getByRole('navigation', { name: 'Main' })
    await expect(nav.getByRole('link', { name: 'Admins', exact: true })).toHaveCount(0)
    await expect(nav.getByRole('link', { name: 'Settings', exact: true })).toHaveCount(0)

    await adminPage.goto('/dashboard/users')
    await expect(adminPage.getByRole('button', { name: 'New customer', exact: true })).toBeVisible()

    await adminPage.goto('/dashboard/admins')
    await expect(adminPage.getByText('Access restricted', { exact: true })).toBeVisible()
    await adminPage.goto('/dashboard/settings')
    await expect(adminPage.getByText('Access restricted', { exact: true })).toBeVisible()
  })

  test('super admin sees admin and settings sections', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard')
    const nav = superAdminPage.getByRole('navigation', { name: 'Main' })
    await expect(nav.getByRole('link', { name: 'Admins', exact: true })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Settings', exact: true })).toBeVisible()
  })

  test('viewer can open the read-only analytics page', async ({ viewerPage }) => {
    await viewerPage.goto('/dashboard/analytics')
    await expect(viewerPage.getByRole('heading', { name: 'Analytics', exact: true })).toBeVisible()
  })
})

test.describe('Admin management (super admin)', () => {
  test('creates an admin, changes the role and deactivates them', async ({ superAdminPage }) => {
    const name = uniqueName('E2E Managed')
    const email = uniqueEmail('e2e.managed')

    await superAdminPage.goto('/dashboard/admins')
    await expect(superAdminPage.getByRole('heading', { name: 'Admins', exact: true })).toBeVisible()
    await superAdminPage.getByRole('button', { name: 'New admin', exact: true }).click()

    const dialog = superAdminPage.getByRole('dialog', { name: 'New admin' })
    await dialog.getByLabel('Name', { exact: true }).fill(name)
    await dialog.getByLabel('Email', { exact: true }).fill(email)
    await dialog.getByLabel('Temporary password', { exact: true }).fill(newTestPassword())
    await dialog.getByRole('button', { name: 'Create admin', exact: true }).click()
    await expect(superAdminPage.getByRole('dialog', { name: 'New admin' })).toHaveCount(0)

    await superAdminPage.getByLabel('Search', { exact: true }).fill(email)
    const row = superAdminPage.getByRole('row', { name: new RegExp(name) })
    await expect(row).toBeVisible()
    await expect(row.getByText(email)).toBeVisible()

    await superAdminPage.getByLabel(`Role for ${name}`, { exact: true }).selectOption('admin')
    await expect(superAdminPage.getByLabel(`Role for ${name}`, { exact: true })).toHaveValue('admin')

    await row.getByRole('button', { name: `Deactivate ${name}`, exact: true }).click()
    await expect(row.getByText('Inactive', { exact: true })).toBeVisible()
  })
})
