import { cell, expect, freeLocation, occupiedLocation, test, unique } from './helpers.js'

/** The "Occupied N of 24" figure above the floor map. */
const occupiedCount = async (page) => Number((await page.locator('dl').first().innerText()).match(/Occupied\s+(\d+)/)[1])

test('a technician loads a pallet, another session sees it within 5 seconds, then the technician unloads it', async ({ openAs, apiAs }) => {
  const code = await freeLocation(apiAs)
  const palletNumber = unique('PW')
  const technician = await openAs('TECHNICIAN', `/locations/${code}`)
  const watcher = await openAs('AUDITOR') // a second session looking at the same floor
  await expect(watcher.getByRole('table').getByRole('button')).toHaveCount(25)
  const before = await occupiedCount(watcher)

  try {
    await technician.getByRole('button', { name: `Load pallet into ${code}` }).click()
    const dialog = technician.getByRole('dialog')
    await expect(dialog.getByLabel('Destination')).toHaveValue(code)
    await dialog.getByLabel('Pallet number').fill(palletNumber)
    await dialog.getByLabel('Barcode').fill(unique('BC'))
    await dialog.getByLabel('Product name').fill('Playwright test crate')
    await dialog.getByLabel('Quantity').fill('12')
    await dialog.getByRole('button', { name: 'Load pallet' }).click()

    await expect(technician.getByText(`Pallet ${palletNumber} loaded into ${code}.`)).toBeVisible()
    await expect(cell(technician, code)).toHaveAccessibleName(`${code}, occupied by pallet ${palletNumber}`)
    // The other session refreshes every 3 seconds; the brief allows 5.
    await expect(cell(watcher, code)).toHaveAccessibleName(`${code}, occupied by pallet ${palletNumber}`, { timeout: 5_000 })
    await expect.poll(() => occupiedCount(watcher), { timeout: 5_000 }).toBe(before + 1)

    await technician.getByRole('button', { name: 'Unload pallet' }).click()
    await expect(technician.getByRole('dialog')).toContainText(`Unload pallet ${palletNumber}?`)
    await technician.getByRole('dialog').getByRole('button', { name: 'Unload pallet' }).click()

    await expect(technician.getByText(`Pallet ${palletNumber} unloaded from ${code}.`)).toBeVisible()
    await expect(cell(technician, code)).toHaveAccessibleName(`${code}, free`)
    await expect(cell(watcher, code)).toHaveAccessibleName(`${code}, free`, { timeout: 5_000 })
    await expect.poll(() => occupiedCount(watcher), { timeout: 5_000 }).toBe(before)
  } finally {
    // If a step failed half-way, unload the test pallet so the next run starts from the same floor.
    const { body } = await apiAs('TECHNICIAN', 'GET', '/api/locations/')
    const left = body.find((location) => location.code === code)?.pallet
    if (left?.pallet_number === palletNumber) await apiAs('TECHNICIAN', 'POST', `/api/pallets/${left.id}/unload/`)
  }
})

test('a pallet number already in stock is rejected next to its field', async ({ openAs, apiAs }) => {
  const occupied = await occupiedLocation(apiAs)
  const code = await freeLocation(apiAs)
  const technician = await openAs('TECHNICIAN')

  await technician.getByRole('button', { name: 'Load pallet', exact: true }).click()
  const dialog = technician.getByRole('dialog')
  await dialog.getByLabel('Pallet number').fill(occupied.pallet.pallet_number)
  await dialog.getByLabel('Barcode').fill(unique('BC'))
  await dialog.getByLabel('Product name').fill('Duplicate check')
  await dialog.getByLabel('Quantity').fill('1')
  await dialog.getByLabel('Destination').selectOption(code)
  await dialog.getByRole('button', { name: 'Load pallet' }).click()

  await expect(dialog.locator('#load-pallet_number-error')).toHaveText(
    `Pallet ${occupied.pallet.pallet_number} is already in stock at ${occupied.code}.`,
  )
  await expect(cell(technician, code)).toHaveAccessibleName(`${code}, free`)
})
