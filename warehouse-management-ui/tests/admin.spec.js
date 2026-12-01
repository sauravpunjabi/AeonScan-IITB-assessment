import { account, api, expect, test, unique } from './helpers.js'

test('admins manage users: add a technician, change the role, deactivate with confirmation', async ({ openAs, request }) => {
  const username = unique('pw.user').toLowerCase()
  const password = `${unique('Pw')}-${unique('x')}` // throwaway, longer than 12 characters
  const admin = await openAs('ADMIN', '/users')
  const list = admin.getByRole('list', { name: 'Users' })
  const row = list.getByRole('listitem').filter({ hasText: username })

  await expect(list.getByRole('listitem').filter({ hasText: account('ADMIN').username })).toContainText("Protected: can't be changed here")

  await admin.getByRole('button', { name: 'Add user' }).click()
  await admin.getByRole('dialog').getByLabel('Username').fill(username)
  await admin.getByRole('dialog').getByLabel('Password', { exact: true }).fill(password)
  await admin.getByRole('dialog').getByRole('button', { name: 'Add user' }).click()
  await expect(admin.getByText(`Added ${username} as technician.`)).toBeVisible()
  await expect(row).toContainText('Technician')
  const firstLogin = await api(request, null, 'POST', '/api/auth/login/', { username, password })
  expect(firstLogin.body?.user?.role).toBe('TECHNICIAN')

  await admin.getByRole('button', { name: `Edit ${username}` }).click()
  await admin.getByRole('dialog').getByLabel('Role').selectOption('AUDITOR')
  await admin.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click()
  await expect(row).toContainText('Auditor')

  await admin.getByRole('button', { name: `Deactivate ${username}` }).click()
  await expect(admin.getByRole('dialog')).toContainText(`Deactivate ${username}?`)
  await admin.getByRole('dialog').getByRole('button', { name: 'Deactivate' }).click()
  await expect(row).toContainText('Deactivated')
  expect((await api(request, null, 'POST', '/api/auth/login/', { username, password })).status).toBe(400)
})

test('admins and auditors see the dashboard with 7 days of history', async ({ openAs }) => {
  for (const role of ['ADMIN', 'AUDITOR']) {
    const page = await openAs(role, '/dashboard')
    await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible()
    await expect(page.getByRole('img', { name: /Occupied storage locations per day/ }).locator('li')).toHaveCount(7)
    await expect(page.getByText('at midnight (IST) at the end of that day')).toBeVisible()
  }
})

test('every role can see the shuttle status', async ({ openAs }) => {
  for (const role of ['ADMIN', 'AUDITOR', 'TECHNICIAN']) {
    const page = await openAs(role, '/shuttle')
    const shuttle = page.getByRole('region').first()
    await expect(shuttle).toContainText('Status')
    await expect(shuttle).toContainText('Battery')
    await expect(shuttle).toContainText('%')
  }
})
