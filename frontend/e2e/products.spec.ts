import { expect, test } from './fixtures'
import { uniqueName } from './helpers/demo-data'

test.describe('Products', () => {
  // Searching first keeps seeded products visible even after many test runs add more rows.
  test('finds seeded products and marks low stock', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/products')
    await expect(superAdminPage.getByRole('heading', { name: 'Products', exact: true })).toBeVisible()

    await superAdminPage.getByLabel('Search by name', { exact: true }).fill('Wireless Mouse')
    await expect(superAdminPage.getByRole('link', { name: 'Wireless Mouse', exact: true })).toBeVisible()

    // Webcam HD is seeded with zero stock, so it is always low.
    await superAdminPage.getByLabel('Search by name', { exact: true }).fill('Webcam HD')
    await expect(superAdminPage.getByRole('row', { name: /Webcam HD/ })).toContainText('Low')
  })

  test('filters to low-stock products', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/products')
    await superAdminPage.getByLabel('Stock', { exact: true }).selectOption('low')
    await expect(superAdminPage.getByRole('link', { name: 'Webcam HD', exact: true })).toBeVisible()
    await expect(superAdminPage.getByRole('link', { name: 'Mechanical Keyboard', exact: true })).toHaveCount(0)
  })

  test('creates a product from the new product dialog', async ({ superAdminPage }) => {
    const name = uniqueName('E2E Product')

    await superAdminPage.goto('/dashboard/products')
    await superAdminPage.getByRole('button', { name: 'New product', exact: true }).click()

    const dialog = superAdminPage.getByRole('dialog', { name: 'New product' })
    await dialog.getByLabel('Name', { exact: true }).fill(name)
    await dialog.getByLabel('Category', { exact: true }).fill('E2E Category')
    await dialog.getByLabel('Price (PKR)', { exact: true }).fill('1250.50')
    await dialog.getByLabel('Stock', { exact: true }).fill('12')
    await dialog.getByRole('button', { name: 'Create product', exact: true }).click()

    await expect(superAdminPage).toHaveURL(/\/dashboard\/products\/\d+$/)
    await expect(superAdminPage.getByText(name).first()).toBeVisible()
  })

  test('shows a price error for an invalid price', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/products')
    await superAdminPage.getByRole('button', { name: 'New product', exact: true }).click()

    const dialog = superAdminPage.getByRole('dialog', { name: 'New product' })
    await dialog.getByLabel('Name', { exact: true }).fill('E2E Invalid Price')
    await dialog.getByLabel('Category', { exact: true }).fill('E2E Category')
    await dialog.getByLabel('Price (PKR)', { exact: true }).fill('abc')
    await dialog.getByLabel('Stock', { exact: true }).fill('1')
    await dialog.getByRole('button', { name: 'Create product', exact: true }).click()

    await expect(dialog.getByText('Enter a price with up to two decimals, such as 1250.50.')).toBeVisible()
    await expect(superAdminPage).toHaveURL(/\/dashboard\/products$/)
  })
})
