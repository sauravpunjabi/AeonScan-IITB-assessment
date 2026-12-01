import { expect, freeLocation, occupiedLocation, test, unique } from './helpers.js'

test('auditors can inspect stock but cannot load or unload, in the UI or through the API', async ({ openAs, apiAs }) => {
  const occupied = await occupiedLocation(apiAs)
  const code = await freeLocation(apiAs)
  const auditor = await openAs('AUDITOR', `/locations/${occupied.code}`)

  await expect(auditor.getByRole('region', { name: occupied.code })).toContainText(occupied.pallet.pallet_number)
  await expect(auditor.getByRole('button', { name: 'Load pallet' })).toHaveCount(0)
  await expect(auditor.getByRole('button', { name: 'Unload pallet' })).toHaveCount(0)

  // Hiding the buttons is not the protection: the API refuses the auditor as well.
  const load = await apiAs('AUDITOR', 'POST', '/api/pallets/', {
    pallet_number: unique('AU'),
    barcode: unique('BC'),
    product_name: 'Should not load',
    quantity: 1,
    location: code,
  })
  expect(load.status).toBe(403)
  expect((await apiAs('AUDITOR', 'POST', `/api/pallets/${occupied.pallet.id}/unload/`)).status).toBe(403)
  const { body } = await apiAs('AUDITOR', 'GET', '/api/locations/')
  expect(body.find((location) => location.code === occupied.code).pallet?.id).toBe(occupied.pallet.id)
  expect(body.find((location) => location.code === code).pallet).toBeNull()
})

test('technicians cannot open the dashboard or user administration, in the UI or through the API', async ({ openAs, apiAs }) => {
  const technician = await openAs('TECHNICIAN', '/dashboard')
  await expect(technician.getByRole('heading', { level: 1 })).toHaveText('No access to Dashboard')

  await technician.goto('/users')
  await expect(technician.getByRole('heading', { level: 1 })).toHaveText('No access to Users')

  expect((await apiAs('TECHNICIAN', 'GET', '/api/dashboard/')).status).toBe(403)
  expect((await apiAs('TECHNICIAN', 'GET', '/api/users/')).status).toBe(403)
})
