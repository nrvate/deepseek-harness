/** Anonymous username and password exchange admitted by the WebServer's source policy. */
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { z } from 'zod'
import { readBody, send } from './pairing-routes.ts'
import type { PasswordLogin } from './password-login.ts'
import type { IssueRemoteCookie } from './remote-sessions.ts'

const loginInput = z.strictObject({ username: z.string(), password: z.string() })

/**
 * Register the public sign-in route and join in-flight attempts during plugin disposal.
 * @param ctx - plugin scope carrying the HTTP listener.
 * @param login - stored password verifier and attempt limiter.
 * @param lifetime - plugin lifetime; an aborted lifetime issues no further credentials.
 * @param issueCookie - Remote-owned issuer that also records the login for later revocation.
 * @returns disposer that withdraws the route after its attempts settle.
 */
export function registerPasswordRoute(
  ctx: Context, login: PasswordLogin, lifetime: AbortSignal, issueCookie: IssueRemoteCookie,
): () => Promise<void> {
  const pending = new Set<Promise<void>>()
  return ctx.effect(function* () {
    yield async () => { await Promise.allSettled([...pending]) }
    yield ctx.webServer.register({
      kind: 'exact', path: '/password/login', auth: 'anonymous',
      async handler(request, response) {
        const task = handle(ctx, login, lifetime, issueCookie, request, response)
        pending.add(task)
        try { await task } finally { pending.delete(task) }
      },
    })
  }, 'remote-connection: password route')
}

async function handle(
  ctx: Context, login: PasswordLogin, lifetime: AbortSignal, issueCookie: IssueRemoteCookie,
  request: IncomingMessage, response: ServerResponse,
): Promise<void> {
  if (request.method !== 'POST') {
    send(response, 405, { status: 'invalid' }, { allow: 'POST' })
    return
  }
  if (request.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') {
    send(response, 400, { status: 'invalid' })
    return
  }
  const disconnected = new AbortController()
  const onClose = (): void => { disconnected.abort() }
  response.once('close', onClose)
  const signal = AbortSignal.any([lifetime, disconnected.signal])
  try {
    const body = await readBody(request, signal)
    if (body.status === 'too-large') {
      send(response, 413, { status: 'invalid' }, { connection: 'close' })
      request.destroy()
      return
    }
    const input = body.status === 'body' ? parse(body.text) : undefined
    if (input === undefined) {
      send(response, 400, { status: 'invalid' })
      return
    }
    const result = await login.attempt(input.username, input.password, async () =>
      signal.aborted ? undefined : issueCookie(request))
    switch (result.status) {
      case 'accepted':
        if (result.value === undefined || signal.aborted) send(response, 503, { status: 'unavailable' })
        else send(response, 200, { status: 'completed' }, { 'set-cookie': secured(result.value, request) })
        return
      case 'slow-down':
        send(response, 429, { status: 'slow-down' }, { 'retry-after': String(Math.ceil(result.retryAfterMs / 1000)) })
        return
      case 'refused':
      case 'not-configured':
        send(response, 401, { status: 'refused' })
    }
  } catch (error) {
    ctx.logger.warn('Password sign-in could not complete', error)
    send(response, 503, { status: 'unavailable' })
  } finally {
    response.off('close', onClose)
  }
}

function parse(text: string): z.infer<typeof loginInput> | undefined {
  let value: unknown
  try { value = JSON.parse(text) } catch (_invalidJson) { return undefined }
  return loginInput.safeParse(value).data
}

/**
 * Add Secure when the browser reports an HTTPS page. TLS may end at a tunnel before this HTTP listener.
 * Source admission has already matched Origin to this Host.
 */
function secured(cookie: string, request: IncomingMessage): string {
  return request.headers.origin?.startsWith('https://') && !cookie.includes('; Secure') ? `${cookie}; Secure` : cookie
}
