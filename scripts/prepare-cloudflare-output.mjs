import { mkdir, writeFile } from 'node:fs/promises'

// A top-level 404.html disables Pages' implicit SPA fallback. Missing JS/CSS
// must return a real 404, not index.html with an incorrect MIME type.
await mkdir('dist-cloudflare', { recursive: true })
await writeFile('dist-cloudflare/404.html', '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Não encontrado</title><h1>Arquivo não encontrado</h1></html>\n')
await writeFile('dist-cloudflare/_headers', `/app/confereflow/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
/app/confereflow/
  Cache-Control: no-cache, max-age=0, must-revalidate
/app/confereflow/index.html
  Cache-Control: no-cache, max-age=0, must-revalidate
/app/confereflow/service-worker.js
  Cache-Control: no-cache, max-age=0, must-revalidate
/app/confereflow/manifest.webmanifest
  Cache-Control: no-cache, max-age=0, must-revalidate
/app/confereflow/assets/*
  Cache-Control: public, max-age=31536000, immutable
`)
