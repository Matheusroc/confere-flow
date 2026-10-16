import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

const root = resolve('dist-cloudflare')
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' }
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname
  let decoded
  try { decoded = decodeURIComponent(pathname) } catch { response.writeHead(400).end(); return }
  let path = resolve(root, `.${decoded.endsWith('/') ? `${decoded}index.html` : decoded}`)
  if (!path.startsWith(root + sep)) { response.writeHead(404).end(); return }
  try {
    if (!(await stat(path)).isFile()) throw new Error('Not a file')
  } catch {
    path = resolve(root, '404.html')
    response.statusCode = 404
  }
  const body = await readFile(path)
  const extension = path.slice(path.lastIndexOf('.'))
  response.setHeader('Content-Type', `${mime[extension] ?? 'application/octet-stream'}; charset=utf-8`)
  response.setHeader('Cache-Control', /\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\./.test(path)
    ? 'public, max-age=31536000, immutable' : 'no-cache, max-age=0, must-revalidate')
  response.end(request.method === 'HEAD' ? undefined : body)
})
server.listen(5173, '127.0.0.1')
