const PREFIX = '/app/confereflow/'
const ROOT_WITHOUT_SLASH = PREFIX.slice(0, -1)
const HASHED_ASSET = /^\/app\/confereflow\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.[^/]+$/
const FORWARDED_REQUEST_HEADERS = ['accept', 'if-none-match', 'if-modified-since', 'range', 'if-range']

function fixedOrigin(value) {
  const origin = new URL(value)
  if (origin.protocol !== 'https:' || !origin.hostname.endsWith('.pages.dev') ||
      origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('APP_ORIGIN must be a fixed HTTPS Pages project origin')
  }
  return origin
}

export async function routeRequest(request, env, fetchOrigin = fetch) {
  const incoming = new URL(request.url)
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } })
  }
  if (incoming.pathname === ROOT_WITHOUT_SLASH) {
    return Response.redirect(`${incoming.origin}${PREFIX}${incoming.search}`, 308)
  }
  if (!incoming.pathname.startsWith(PREFIX) || /%(?:2f|5c)/i.test(incoming.pathname)) {
    return new Response('Not found', { status: 404 })
  }
  // This value comes only from versioned Worker configuration, never from the
  // request hostname, query string or headers. Preserve the same path at Pages.
  const origin = fixedOrigin(env.APP_ORIGIN)
  const target = new URL(incoming.pathname + incoming.search, origin)
  const headers = new Headers()
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }
  const upstream = await fetchOrigin(new Request(target, { method: request.method, headers, redirect: 'manual' }))
  const responseHeaders = new Headers(upstream.headers)
  responseHeaders.delete('set-cookie')

  if (upstream.status >= 300 && upstream.status < 400) {
    const location = responseHeaders.get('location')
    if (location) {
      const redirected = new URL(location, target)
      if (redirected.origin !== origin.origin ||
          (redirected.pathname !== ROOT_WITHOUT_SLASH && !redirected.pathname.startsWith(PREFIX))) {
        return new Response('Invalid upstream redirect', { status: 502 })
      }
      responseHeaders.set('location', `${incoming.origin}${redirected.pathname}${redirected.search}${redirected.hash}`)
    }
  }

  responseHeaders.set('X-Content-Type-Options', 'nosniff')
  responseHeaders.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  responseHeaders.set('X-Frame-Options', 'DENY')
  responseHeaders.set('Cache-Control', upstream.status === 200 && HASHED_ASSET.test(incoming.pathname)
    ? 'public, max-age=31536000, immutable'
    : upstream.status === 200 || upstream.status === 304
      ? 'no-cache, max-age=0, must-revalidate'
      : 'no-store')

  return new Response(request.method === 'HEAD' ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  })
}

export default { fetch: (request, env) => routeRequest(request, env) }
