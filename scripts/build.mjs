import { spawnSync } from 'node:child_process'

// Workers Builds already runs `npm run build`. Keep that command usable for
// its connected Git repository, while the existing Pages workflow explicitly
// supplies GITHUB_PAGES=true to retain its repository base path.
const script = process.env.GITHUB_PAGES === 'true' ? 'build:github' : 'build:cloudflare'
const result = spawnSync('npm', ['run', script], { stdio: 'inherit', env: process.env, shell: process.platform === 'win32' })
if (result.error) throw result.error
process.exit(result.status ?? 1)
