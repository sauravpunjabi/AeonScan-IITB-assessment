import { account, expect, logInWithForm, test } from './helpers.js'

const SECTIONS = {
  ADMIN: ['Floor map', 'Shuttle', 'Dashboard', 'Users'],
  AUDITOR: ['Floor map', 'Shuttle', 'Dashboard'],
  TECHNICIAN: ['Floor map', 'Shuttle'],
}

for (const [role, links] of Object.entries(SECTIONS)) {
  test(`${role.toLowerCase()} logs in with the form and sees only their sections`, async ({ page }) => {
    await logInWithForm(page, role)

    await expect(page.getByRole('heading', { name: 'Floor map', level: 1 })).toBeVisible()
    await expect(page.getByRole('banner')).toContainText(account(role).username)
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText(links)
  })
}

test('a wrong password shows an error and stays on the login page', async ({ page }) => {
  await logInWithForm(page, 'TECHNICIAN', 'not-the-right-password')

  await expect(page.getByRole('alert')).toHaveText('Wrong username or password. Check both and try again.')
  await expect(page).toHaveURL(/\/login$/)
})

test('visitors without a session are sent to the login page', async ({ page }) => {
  await page.goto('/users')

  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible()
})
