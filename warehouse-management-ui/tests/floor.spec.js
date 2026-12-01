import { cell, expect, occupiedLocation, test } from './helpers.js'

test('the floor map shows all 25 locations, A1 as the transfer point, and a legend', async ({ openAs }) => {
  const page = await openAs('AUDITOR')

  await expect(page.getByRole('table').getByRole('button')).toHaveCount(25)
  await expect(cell(page, 'A1')).toHaveAccessibleName('A1, transfer point')
  await expect(cell(page, 'A1')).toContainText('Transfer')
  const legend = page.getByRole('list', { name: 'Legend' })
  await expect(legend).toContainText('Free storage location')
  await expect(legend).toContainText('Occupied storage location')
  await expect(legend).toContainText('A1 transfer point')
})

test('selecting an occupied location shows its pallet details', async ({ openAs, apiAs }) => {
  const { code, pallet } = await occupiedLocation(apiAs)
  const page = await openAs('AUDITOR')

  await cell(page, code).click()

  await expect(page).toHaveURL(new RegExp(`/locations/${code}$`))
  const details = page.getByRole('region', { name: code })
  await expect(details).toContainText(pallet.pallet_number)
  await expect(details).toContainText(pallet.barcode)
  await expect(details).toContainText(pallet.product_name)
})
