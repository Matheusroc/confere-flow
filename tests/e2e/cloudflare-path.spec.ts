import { expect, test } from '@playwright/test'

test('isolated path serves its own assets, manifest and real 404s', async ({ page, request }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const response = await page.goto('./')
  expect(response?.status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  const resources = await page.evaluate(() => ({
    scripts: [...document.querySelectorAll('script[src]')].map((element) => (element as HTMLScriptElement).src),
    styles: [...document.querySelectorAll('link[rel=stylesheet]')].map((element) => (element as HTMLLinkElement).href),
    manifest: (document.querySelector('link[rel=manifest]') as HTMLLinkElement).href,
  }))
  for (const asset of [...resources.scripts, ...resources.styles]) {
    expect(new URL(asset).pathname).toMatch(/^\/app\/confereflow\/assets\//)
    const result = await request.get(asset)
    expect(result.status()).toBe(200)
    expect(result.headers()['cache-control']).toContain('immutable')
  }
  expect(new URL(resources.manifest).pathname).toBe('/app/confereflow/manifest.webmanifest')
  const manifest = await (await request.get(resources.manifest)).json()
  expect(manifest.start_url).toBe('./')
  expect(manifest.scope).toBe('./')
  const workerResponse = await request.get('/app/confereflow/service-worker.js')
  expect(workerResponse.status()).toBe(200)
  expect(workerResponse.headers()['cache-control']).toContain('no-cache')
  expect((await request.get('/app/confereflow/assets/missing.js')).status()).toBe(404)
  expect((await request.get('/app/confereflow/unknown-route')).status()).toBe(404)
  expect((await request.get('/assets/missing.js')).status()).toBe(404)
  expect((await request.get('/confereflow/')).status()).toBe(404)
  expect((await request.get('/app/confereflow-other/')).status()).toBe(404)
  expect((await request.get('/')).status()).toBe(404)
  expect(errors).toEqual([])
})

test('service worker scope, IndexedDB persistence and offline reload', async ({ page, context }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  await page.getByRole('button', { name: 'Recebimentos', exact: false }).first().click()
  await page.getByRole('row', { name: 'Abrir NF-e 004.827' }).click()
  await page.getByRole('button', { name: 'Iniciar conferência' }).click()
  await expect(page.getByText('Quantidades esperadas ocultas até a conclusão')).toBeVisible()
  const worker = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    return { scope: registration.scope, script: registration.active?.scriptURL }
  })
  expect(new URL(worker.scope).pathname).toBe('/app/confereflow/')
  expect(new URL(worker.script!).pathname).toBe('/app/confereflow/service-worker.js')
  await expect.poll(() => page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    return Boolean(registration.active && navigator.serviceWorker.controller)
  })).toBe(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  await page.getByRole('button', { name: 'Recebimentos', exact: false }).first().click()
  await page.getByRole('row', { name: 'Abrir NF-e 004.827' }).click()
  await expect(page.getByText('Quantidades esperadas ocultas até a conclusão')).toBeVisible()
  expect(await page.evaluate(async () => (await indexedDB.databases()).some((database) => database.name === 'confereflow-local'))).toBe(true)
  await context.setOffline(true)
  try {
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
    await page.getByRole('button', { name: 'Recebimentos', exact: false }).first().click()
    await page.getByRole('row', { name: 'Abrir NF-e 004.827' }).click()
    await expect(page.getByText('Quantidades esperadas ocultas até a conclusão')).toBeVisible()
  } finally {
    await context.setOffline(false)
  }
})
