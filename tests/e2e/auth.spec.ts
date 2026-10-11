import { expect, test } from '@playwright/test'
import { login, mockSupabaseAuth } from './auth-helpers'

test('protege o aplicativo, autentica, mantém a sessão offline e encerra o acesso', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await mockSupabaseAuth(page)
  await page.goto('./')

  await expect(page.getByRole('heading', { name: 'Acesse o ConfereFlow' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toHaveCount(0)
  await page.getByLabel('E-mail').fill('operador@confereflow.test')
  await page.getByLabel('Senha').fill('senha-incorreta')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.')

  await page.getByLabel('Senha').fill('credencial-de-teste')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()

  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  await context.setOffline(false)

  await page.getByRole('button', { name: 'Sair da conta' }).click()
  await expect(page.getByRole('heading', { name: 'Acesse o ConfereFlow' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Acesse o ConfereFlow' })).toBeVisible()
  const unexpectedErrors = errors.filter((message) => !message.includes('400 (Bad Request)'))
  expect(unexpectedErrors).toEqual([])
})

test('permite um novo login depois do logout', async ({ page }) => {
  await mockSupabaseAuth(page)
  await page.goto('./')
  await login(page)
  await page.getByRole('button', { name: 'Sair da conta' }).click()
  await login(page)
})
