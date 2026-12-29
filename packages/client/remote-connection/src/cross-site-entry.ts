/** Same-origin restart for application visits that arrive from another site. */
import type { IncomingMessage } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-host-webserver'

const DOCUMENT = '<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=./"><title>HARNESS</title></head><body></body></html>'

/**
 * Whether a request opens the bare application root as a top-level page from another site.
 * @param request - incoming request before route admission.
 * @returns true only for GET navigations that carry no query, so no credential exchange qualifies.
 */
function opensRootFromAnotherSite(request: IncomingMessage): boolean {
  const { headers } = request
  return request.method === 'GET' && request.url === '/'
    && headers['sec-fetch-site'] === 'cross-site'
    && headers['sec-fetch-mode'] === 'navigate'
    && headers['sec-fetch-dest'] === 'document'
}

/**
 * Answer cross-site visits to the application root with a fixed page that reopens the root.
 * Browsers withhold SameSite=Strict login Cookies from such visits, including the return from an
 * identity proxy, and source admission refuses them. The reopened request is same-origin, so it
 * passes the ordinary admission with its Cookies. The page depends on no login state, and every other
 * cross-site request keeps its refusal.
 * @param ctx - plugin scope carrying the HTTP listener and source policy.
 * @returns disposer withdrawing the listener.
 */
export function registerCrossSiteEntry(ctx: Context): () => void {
  return ctx.on('webserver/request', async (request, response, next) => {
    if (!opensRootFromAnotherSite(request)) {
      await next()
      return
    }
    const { 'sec-fetch-site': _initiator, ...headers } = request.headers
    const admission = ctx.bail(ctx.webServer, 'webserver/authorize', {
      headers, method: request.method, url: new URL('/', 'http://dsh.invalid'), transport: 'http', socket: request.socket,
    }, 'anonymous')
    if (admission?.kind !== 'allow') {
      await next()
      return
    }
    response.writeHead(200, {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    })
    response.end(DOCUMENT)
  })
}
