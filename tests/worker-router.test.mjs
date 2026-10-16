import assert from 'node:assert/strict'
import test from 'node:test'
import { routeRequest } from '../worker/src/index.js'

const env = { APP_ORIGIN: 'https://confereflow-focoemgestao.pages.dev' }
const url = (path) => `https://focoemgestao.online${path}`

test('routes only the app path to a fixed Pages origin without credentials', async () => {
  let upstreamRequest
  const request = new Request(url('/app/confereflow/assets/index-AbCd1234.js?url=https://evil.test'), {
    headers: { Cookie: 'session=private', Authorization: 'Bearer private', Accept: '*/*', Range: 'bytes=0-10' },
  })
  const response = await routeRequest(request, env, async (forwarded) => {
    upstreamRequest = forwarded
    return new Response('asset', { headers: { 'Content-Type': 'application/javascript', 'Set-Cookie': 'origin=secret' } })
  })
  assert.equal(upstreamRequest.url, 'https://confereflow-focoemgestao.pages.dev/app/confereflow/assets/index-AbCd1234.js?url=https://evil.test')
  assert.equal(upstreamRequest.headers.get('cookie'), null)
  assert.equal(upstreamRequest.headers.get('authorization'), null)
  assert.equal(upstreamRequest.headers.get('range'), 'bytes=0-10')
  assert.equal(response.headers.get('set-cookie'), null)
  assert.equal(response.headers.get('content-type'), 'application/javascript')
  assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable')
})

test('HTML, worker and manifest revalidate; upstream 404 stays 404', async () => {
  for (const path of ['/app/confereflow/', '/app/confereflow/service-worker.js', '/app/confereflow/manifest.webmanifest']) {
    const result = await routeRequest(new Request(url(path)), env, async () => new Response('ok'))
    assert.match(result.headers.get('cache-control'), /no-cache/)
  }
  const missing = await routeRequest(new Request(url('/app/confereflow/assets/missing.js')), env,
    async () => new Response('missing', { status: 404, headers: { 'Content-Type': 'text/html' } }))
  assert.equal(missing.status, 404)
  assert.equal(missing.headers.get('cache-control'), 'no-store')
  assert.equal(await missing.text(), 'missing')
})

test('normalizes the app root and keeps redirects on the public host', async () => {
  const root = await routeRequest(new Request(url('/app/confereflow?preview=1')), env, () => { throw Error('must not fetch') })
  assert.equal(root.status, 308)
  assert.equal(root.headers.get('location'), url('/app/confereflow/?preview=1'))
  const redirect = await routeRequest(new Request(url('/app/confereflow/index.html')), env,
    async () => new Response(null, { status: 301, headers: { Location: '/app/confereflow/' } }))
  assert.equal(redirect.headers.get('location'), url('/app/confereflow/'))
  const bad = await routeRequest(new Request(url('/app/confereflow/index.html')), env,
    async () => new Response(null, { status: 302, headers: { Location: 'https://evil.test/' } }))
  assert.equal(bad.status, 502)
})

test('rejects unrelated routes, methods and invalid origins', async () => {
  const unused = () => { throw Error('must not fetch') }
  for (const path of ['/confereflow/', '/', '/app/conserva-gestao/', '/app/confereflow-other/', '/app/confereflow/%2fsecret']) {
    assert.equal((await routeRequest(new Request(url(path)), env, unused)).status, 404)
  }
  assert.equal((await routeRequest(new Request(url('/app/confereflow/'), { method: 'POST' }), env, unused)).status, 405)
  await assert.rejects(routeRequest(new Request(url('/app/confereflow/')), { APP_ORIGIN: 'https://evil.test' }, unused))
})

test('HEAD and 304 retain HTTP semantics', async () => {
  const result = await routeRequest(new Request(url('/app/confereflow/assets/index-AbCd1234.js'), { method: 'HEAD' }), env,
    async () => new Response(null, { status: 304, headers: { ETag: '"abc"' } }))
  assert.equal(result.status, 304)
  assert.equal(result.headers.get('etag'), '"abc"')
  assert.equal(await result.text(), '')
})
