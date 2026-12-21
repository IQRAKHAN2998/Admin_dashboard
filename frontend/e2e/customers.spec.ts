import { expect, test } from './fixtures'
import { uniqueEmail, uniqueName } from './helpers/demo-data'

test.describe('Customers', () => {
  // Searching first keeps seeded customers visible even after many test runs add more rows.
  test('finds seeded customers by name', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/users')
    await expect(superAdminPage.getByRole('heading', { name: 'Users', exact: true })).toBeVisible()

    await superAdminPage.getByLabel('Search by name or email', { exact: true }).fill('Alice Adams')
    await expect(superAdminPage.getByRole('link', { name: 'Alice Adams', exact: true })).toBeVisible()
  })

  test('searches customers by email', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/users')
    await superAdminPage.getByLabel('Search by name or email', { exact: true }).fill('bob@example.com')
    await expect(superAdminPage.getByRole('link', { name: 'Bob Brown', exact: true })).toBeVisible()
    await expect(superAdminPage.getByRole('link', { name: 'Alice Adams', exact: true })).toHaveCount(0)
  })

  test('shows validation errors for an empty customer form', async ({ superAdminPage }) => {
    await superAdminPage.goto('/dashboard/users/new')
    await expect(superAdminPage.getByRole('heading', { name: 'New customer', exact: true })).toBeVisible()
    await superAdminPage.getByRole('button', { name: 'Create customer', exact: true }).click()
    await expect(superAdminPage.getByText("Enter the customer's name.")).toBeVisible()
    await expect(superAdminPage.getByText('Enter an email address.')).toBeVisible()
    await expect(superAdminPage).toHaveURL(/\/dashboard\/users\/new$/)
  })

  test('creates a customer, opens the new record and finds it in the list', async ({ superAdminPage }) => {
    const name = uniqueName('E2E Customer')
    const email = uniqueEmail('e2e.customer')

    await superAdminPage.goto('/dashboard/users/new')
    await superAdminPage.getByLabel('Name', { exact: true }).fill(name)
    await superAdminPage.getByLabel('Email', { exact: true }).fill(email)
    await superAdminPage.getByLabel('Phone', { exact: true }).fill('+1-555-0199')
    await superAdminPage.getByRole('button', { name: 'Create customer', exact: true }).click()

    await expect(superAdminPage).toHaveURL(/\/dashboard\/users\/\d+$/)
    await expect(superAdminPage.getByText(name).first()).toBeVisible()

    await superAdminPage.goto('/dashboard/users')
    await superAdminPage.getByLabel('Search by name or email', { exact: true }).fill(email)
    await expect(superAdminPage.getByRole('link', { name, exact: true })).toBeVisible()
  })
})
