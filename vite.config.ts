import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'

const base = process.env.GITHUB_PAGES === 'true' ? '/confere-flow/' : '/'
const offlineWorker = (base: string) => ({
  name: 'confereflow-offline-worker',
  apply: 'build' as const,
  generateBundle(_: unknown, bundle: Record<string, { type: string }>) {
    const builtAssets = Object.keys(bundle).filter((file) => /\.(?:js|css|svg|woff2?)$/i.test(file))
    const urls = [base, `${base}manifest.webmanifest`, `${base}favicon.svg`, ...builtAssets.map((file) => `${base}${file}`)]
    const template = readFileSync(new URL('./scripts/service-worker.js', import.meta.url), 'utf8')
    const source = template.replace('__BUILD_ID__', String(Date.now())).replace('__PRECACHE_URLS__', JSON.stringify(urls))
    this.emitFile({ type: 'asset', fileName: 'service-worker.js', source })
  },
})

export default defineConfig(({ mode }) => {
  const cloudflare = mode === 'cloudflare'
  const appBase = cloudflare ? '/app/confereflow/' : base
  return {
    base: appBase,
    build: cloudflare ? { outDir: 'dist-cloudflare/app/confereflow' } : undefined,
    plugins: [react(), tailwindcss(), offlineWorker(appBase)],
  }
})

