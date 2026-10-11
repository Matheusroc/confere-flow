import { expect, test, type Page } from '@playwright/test'
import { login, mockSupabaseAuth } from './auth-helpers'

async function expectHealthyPage(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await mockSupabaseAuth(page)
  await page.goto('./')
  await login(page)
  return errors
}

async function openReceipt(page: Page, invoice: string) {
  await page.getByRole('button', { name: 'Recebimentos', exact: false }).first().click()
  await page.getByRole('row', { name: `Abrir ${invoice}` }).click()
  await expect(page.getByRole('heading', { name: invoice })).toBeVisible()
}

async function fillCounts(page: Page, values: Record<string, string>) {
  for (const [product, value] of Object.entries(values)) {
    await page.getByRole('spinbutton', { name: `Quantidade recebida de ${product}` }).fill(value)
  }
}

test('conferência cega bloqueia divergência, preserva recontagem e permite aprovação', async ({ page }) => {
  const errors = await expectHealthyPage(page)
  await openReceipt(page, 'NF-e 004.827')

  await page.getByRole('button', { name: 'Iniciar conferência' }).click()
  await expect(page.getByText('Quantidades esperadas ocultas até a conclusão')).toBeVisible()
  await expect(page.locator('.expected-quantity')).toHaveCount(0)

  await fillCounts(page, {
    'Café torrado premium': '23',
    'Açúcar refinado': '36',
    'Leite integral UHT': '48',
  })
  await page.getByRole('button', { name: 'Concluir conferência' }).click()

  await expect(page.getByText('1 produto precisa de atenção')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Aprovação bloqueada' })).toBeDisabled()
  await page.getByRole('button', { name: 'Recontar produtos' }).click()
  await expect(page.getByText('1ª recontagem')).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: 'Quantidade recebida de Café torrado premium' })).toHaveValue('')

  await fillCounts(page, {
    'Café torrado premium': '24',
    'Açúcar refinado': '36',
    'Leite integral UHT': '48',
  })
  await page.getByRole('button', { name: 'Concluir conferência' }).click()
  await expect(page.getByRole('button', { name: 'Aprovar recebimento' })).toBeVisible()
  await expect(page.getByText('Recontagem 1 iniciada')).toBeVisible()
  await page.getByRole('button', { name: 'Aprovar recebimento' }).click()
  await expect(page.locator('.section-title', { hasText: 'Recebimento aprovado' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  await openReceipt(page, 'NF-e 004.827')
  await expect(page.locator('.section-title', { hasText: 'Recebimento aprovado' })).toBeVisible()
  expect(errors).toEqual([])
})

test('conferência aberta mostra esperado e controles de quantidade funcionam', async ({ page }) => {
  const errors = await expectHealthyPage(page)
  await page.getByRole('button', { name: 'Políticas' }).click()
  await page.getByRole('radio', { name: 'Conferência aberta' }).check()
  await page.getByRole('button', { name: 'Salvar políticas' }).click()

  await openReceipt(page, 'NF-e 004.824')
  await page.getByRole('button', { name: 'Iniciar conferência' }).click()
  await expect(page.getByText('Pedido / NF: 60 / 60 un')).toBeVisible()

  const water = page.getByRole('spinbutton', { name: 'Quantidade recebida de Água mineral sem gás' })
  await page.getByRole('button', { name: 'Aumentar Água mineral sem gás' }).click()
  await expect(water).toHaveValue('1')
  await page.getByRole('button', { name: 'Diminuir Água mineral sem gás' }).click()
  await expect(water).toHaveValue('0')
  await water.fill('60')
  await page.getByRole('spinbutton', { name: 'Quantidade recebida de Suco de uva integral' }).fill('18')
  await page.getByRole('button', { name: 'Concluir conferência' }).click()
  await page.getByRole('button', { name: 'Aprovar recebimento' }).click()
  await expect(page.locator('.section-title', { hasText: 'Recebimento aprovado' })).toBeVisible()
  expect(errors).toEqual([])
})

test('filtros, navegação e restauração recuperam a demonstração inicial', async ({ page }) => {
  const errors = await expectHealthyPage(page)
  await page.getByRole('button', { name: 'Recebimentos', exact: false }).first().click()

  await page.getByLabel('Filtrar por status').selectOption('approved')
  await expect(page.getByRole('row', { name: 'Abrir NF-e 004.825' })).toBeVisible()
  await expect(page.getByRole('row', { name: 'Abrir NF-e 004.827' })).toHaveCount(0)

  await page.getByLabel('Buscar documentos').fill('Comercial Atlântico')
  await expect(page.getByText('Nenhum recebimento encontrado')).toBeVisible()
  await page.getByRole('button', { name: 'Limpar filtros' }).click()
  await expect(page.getByRole('row', { name: 'Abrir NF-e 004.827' })).toBeVisible()

  await page.getByRole('row', { name: 'Abrir NF-e 004.827' }).click()
  await page.getByRole('button', { name: 'Iniciar conferência' }).click()
  await expect(page.getByText('Conferência cega', { exact: false }).first()).toBeVisible()

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Restaurar demonstração' }).click()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  await expect(page.getByText('Dados da demonstração restaurados.')).toBeVisible()
  await openReceipt(page, 'NF-e 004.827')
  await expect(page.getByRole('button', { name: 'Iniciar conferência' })).toBeVisible()
  expect(errors).toEqual([])
})
