import { expect, test } from './fixtures'

test.describe('Orders', () => {
  test('filters the order list by status', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/orders')
    await expect(superAdminPage.getByRole('heading', { name: 'Orders', exact: true })).toBeVisible()

    // Seeded: Alice's order is delivered, Bob's is shipped.
    await superAdminPage.getByLabel('Status', { exact: true }).selectOption('delivered')
    await expect(superAdminPage.getByRole('link', { name: 'Alice Adams', exact: true }).first()).toBeVisible()
    await expect(superAdminPage.getByRole('link', { name: 'Bob Brown', exact: true })).toHaveCount(0)
  })

  test('creates an order, marks it paid and records a partial payment', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/orders/new')
    await expect(superAdminPage.getByRole('heading', { name: 'New order', exact: true })).toBeVisible()

    // Customer: Alice Adams is seeded and active.
    await superAdminPage.getByLabel('Search by name or email', { exact: true }).fill('Alice Adams')
    await superAdminPage.getByRole('button', { name: /Alice Adams/ }).first().click()
    await expect(superAdminPage.getByRole('button', { name: 'Clear', exact: true })).toBeVisible()

    // Product: USB-C Cable is seeded with plenty of stock.
    await superAdminPage.getByLabel('Search products', { exact: true }).fill('USB-C Cable')
    await superAdminPage.getByRole('button', { name: 'Add USB-C Cable', exact: true }).click()

    const placeOrder = superAdminPage.getByRole('button', { name: 'Place order', exact: true })
    await expect(placeOrder).toBeEnabled()
    await placeOrder.click()

    await expect(superAdminPage).toHaveURL(/\/dashboard\/orders\/\d+$/)
    await expect(superAdminPage.getByRole('heading', { name: /^Order #\d+$/ })).toBeVisible()

    // Status change: a new order can move to paid, then to shipped.
    await superAdminPage.getByRole('button', { name: 'Mark as paid', exact: true }).click()
    await expect(superAdminPage.getByRole('button', { name: 'Mark as shipped', exact: true })).toBeVisible()

    // Payment: record 1.00 against the order total of 9.99.
    await superAdminPage.getByLabel('Amount (PKR)', { exact: true }).fill('1.00')
    await superAdminPage.getByRole('button', { name: 'Record payment', exact: true }).click()
    await expect(superAdminPage.getByText('Payment recorded.', { exact: true })).toBeVisible()
    await expect(superAdminPage.getByRole('table', { name: 'Payment history' })).toBeVisible()
  })
})
