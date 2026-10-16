import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile, readdir } from 'node:fs/promises'

const dir = 'dist-cloudflare/app/confereflow'
test('Cloudflare output retains independent paths, precache and 404 policy', async () => {
  const html = await readFile(`${dir}/index.html`, 'utf8')
  const worker = await readFile(`${dir}/service-worker.js`, 'utf8')
  const manifest = JSON.parse(await readFile(`${dir}/manifest.webmanifest`, 'utf8'))
  const headers = await readFile('dist-cloudflare/_headers', 'utf8')
  const config = JSON.parse(await readFile('wrangler.jsonc', 'utf8'))
  const assets = await readdir(`${dir}/assets`)
  assert.match(html, /\/app\/confereflow\/assets\/index-[^" ]+\.js/)
  assert.match(html, /\/app\/confereflow\/manifest\.webmanifest/)
  assert.doesNotMatch(html, /\/confere-flow\//)
  assert.match(worker, /\/app\/confereflow\/manifest\.webmanifest/)
  assert.match(worker, /\/app\/confereflow\/assets\/index-/)
  assert.equal(manifest.start_url, './')
  assert.equal(manifest.scope, './')
  assert(assets.some((asset) => /^index-[A-Za-z0-9_-]{8,}\.js$/.test(asset)))
  assert.match(headers, /\/app\/confereflow\/assets\/\*/)
  assert.match(headers, /immutable/)
  assert.match(headers, /\/app\/confereflow\/service-worker\.js\n  Cache-Control: no-cache/)
  assert.equal(config.name, 'confereflow-focoemgestao')
  assert.equal(config.assets.directory, './dist-cloudflare')
  assert.equal(config.assets.not_found_handling, '404-page')
  assert.equal(config.routes, undefined)
  assert.equal(config.main, undefined)
  assert.match(await readFile('dist-cloudflare/404.html', 'utf8'), /Arquivo não encontrado/)
})
