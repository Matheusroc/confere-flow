import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

const template = await readFile(new URL('../scripts/service-worker.js', import.meta.url), 'utf8')

function loadWorker({ cacheNames = [], buildId = '500', fetchImpl = async () => new Response('ok') } = {}) {
  const listeners = new Map()
  const deleted = []
  const opened = []
  let claimed = false
  const cache = { put: async () => {}, match: async () => undefined, addAll: async () => {} }
  const caches = {
    keys: async () => [...cacheNames],
    delete: async (name) => { deleted.push(name); return true },
    open: async (name) => { opened.push(name); return cache },
    match: async () => undefined,
  }
  const self = {
    registration: { scope: 'https://example.test/confere-flow/' },
    location: { origin: 'https://example.test' },
    clients: { claim: async () => { claimed = true } },
    skipWaiting: async () => {},
    addEventListener: (type, listener) => listeners.set(type, listener),
  }
  const source = template
    .replace('__BUILD_ID__', buildId)
    .replace('__PRECACHE_URLS__', JSON.stringify(['/confere-flow/']))
  vm.runInNewContext(source, { self, caches, URL, Response, fetch: fetchImpl })
  return { listeners, deleted, opened, wasClaimed: () => claimed, caches }
}

test('activation keeps the current shell and two previous versions despite clock order', async () => {
  const worker = loadWorker({ buildId: '150', cacheNames: [
    'confereflow-shell-100', 'confereflow-shell-150', 'confereflow-shell-200',
    'confereflow-shell-300', 'confereflow-shell-400', 'unrelated-cache',
  ] })
  let completion
  worker.listeners.get('activate')({ waitUntil: (promise) => { completion = promise } })
  await completion
  assert.deepEqual(worker.deleted, ['confereflow-shell-100', 'confereflow-shell-200'])
  assert.equal(worker.wasClaimed(), true)
})

test('navigation bypasses the HTTP cache so stale HTML cannot be reused', async () => {
  let fetchOptions
  const worker = loadWorker({ fetchImpl: async (_request, options) => {
    fetchOptions = options
    return new Response('current production html', { status: 200 })
  } })
  let responsePromise
  worker.listeners.get('fetch')({
    request: { method: 'GET', url: 'https://example.test/confere-flow/', mode: 'navigate' },
    respondWith: (promise) => { responsePromise = promise },
  })
  const response = await responsePromise
  assert.equal(fetchOptions.cache, 'no-store')
  assert.equal(await response.text(), 'current production html')
  assert.deepEqual(worker.opened, ['confereflow-shell-500'])
})
