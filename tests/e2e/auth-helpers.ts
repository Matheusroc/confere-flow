import { expect, type Page } from '@playwright/test'

const authOrigin = 'https://auth.confereflow.test'
const testEmail = 'operador@confereflow.test'

function accessToken() {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: 'test-user-id', email: testEmail, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.test-signature`
}

export async function mockSupabaseAuth(page: Page) {
  await page.route(`${authOrigin}/auth/v1/**`, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname.endsWith('/token')) {
      const body = request.postDataJSON() as { password?: string }
      if (body.password === 'senha-incorreta') {
        await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials' }) })
        return
      }
      const now = new Date().toISOString()
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: accessToken(),
          token_type: 'bearer',
          expires_in: 3600,
          refresh_token: 'test-refresh-token',
          user: {
            id: 'test-user-id', aud: 'authenticated', role: 'authenticated', email: testEmail,
            email_confirmed_at: now, confirmed_at: now, last_sign_in_at: now,
            app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [],
            created_at: now, updated_at: now, is_anonymous: false,
          },
        }),
      })
      return
    }
    if (url.pathname.endsWith('/logout')) {
      await route.fulfill({ status: 204, body: '' })
      return
    }
    await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' })
  })
}

export async function login(page: Page) {
  await expect(page.getByRole('heading', { name: 'Acesse o ConfereFlow' })).toBeVisible()
  await page.getByLabel('E-mail').fill(testEmail)
  await page.getByLabel('Senha').fill('credencial-de-teste')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
}
