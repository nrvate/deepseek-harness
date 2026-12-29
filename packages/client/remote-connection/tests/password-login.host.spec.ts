/** Password sign-in, changes, and cross-site entry over real HTTP admission. */
import { Context } from '@deepseek-ai/cordis'
import * as Connection from '@deepseek-ai/dsh-client-connection'
import { credentialKey, type CredentialRecord } from '@deepseek-ai/dsh-credentials'
import * as Token from '@deepseek-ai/dsh-host-authentication-token'
import WebServer from '@deepseek-ai/dsh-host-webserver'
import type { PeerScope, RemoteInvocation } from '@deepseek-ai/dsh-typert-protocol'
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http'
import { expect, it, onTestFinished } from 'vitest'
import { MemoryCredentials } from '../../../credentials/credentials/tests/memory.ts'
import RemoteConnection from '../src/index.ts'
import type { PasswordConfig } from '../src/password-login.ts'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface PrincipalMap { 'password-test-guest': { readonly kind: 'password-test-guest' } }
}

const RECORD = credentialKey('client-remote-connection', 'password')
const PASSWORD = 'correct horse battery'

interface Reply { readonly status: number | undefined; readonly headers: IncomingHttpHeaders; readonly body: string }

function cookie(reply: Reply): string {
  const value = reply.headers['set-cookie']?.[0]?.split(';', 1)[0]
  if (value === undefined) throw new Error('sign-in did not issue a Cookie')
  return value
}

async function mounted(password: Partial<PasswordConfig> = {}, stored?: CredentialRecord) {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  await ctx.plugin(MemoryCredentials)
  if (stored) await ctx.credentials.modifyRecord(RECORD, () => Promise.resolve(stored))
  await ctx.plugin(WebServer, { host: '127.0.0.1', port: 0 })
  const authority = `remote.example:${String(ctx.webServer.port)}`
  const origin = ctx.webServer.getOrigin()
  ctx.provide('webApp', { getAdvertisedUrl: () => `http://${authority}/` })
  await ctx.plugin(Connection, { trustedHosts: ['remote.example'] })
  await ctx.plugin(Token, { cookieMaxAgeDays: 30 })
  const config = RemoteConnection.Config({ password })
  const remote = ctx.plugin(RemoteConnection, config)
  await remote.await()
  const as = (peer: PeerScope): RemoteConnection => {
    const invocation: RemoteInvocation = {
      request: { namespace: 'remoteConnection', method: 'setPassword', args: {} },
      service: 'remoteConnection', peer, signal: peer.signal,
      uplink: () => ({ [Symbol.asyncIterator]: () => ({ next: async () => ({ done: true as const, value: undefined }) }) }),
    }
    return ctx.extend({ invocation }).remoteConnection
  }
  const admit = (value: string) => ctx.connection.admit({ headers: { host: authority, cookie: value } })
  const peerOf = (value: string): PeerScope => {
    const admission = admit(value)
    if ('rejection' in admission) throw new Error('Cookie was rejected')
    return admission.peer
  }
  const send = (path: string, method = 'GET', headers: Record<string, string> = {}, body?: string): Promise<Reply> =>
    new Promise((resolve, reject) => {
      const request = httpRequest(new URL(path, origin), { method, headers: { host: authority, ...headers } }, (response) => {
        const chunks: Buffer[] = []
        response.on('data', (chunk: Buffer) => { chunks.push(chunk) })
        response.once('error', reject)
        response.once('end', () => {
          resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString('utf8') })
        })
      })
      request.once('error', reject)
      request.end(body)
    })
  const login = (username: string, secret: string, headers: Record<string, string> = {}) =>
    send('/password/login', 'POST', { 'content-type': 'application/json', ...headers }, JSON.stringify({ username, password: secret }))
  const owner = as(ctx.connection.createPeer({ principal: { kind: 'owner' } }))
  return { ctx, remote, config, authority, as, admit, peerOf, send, login, owner }
}

it('offers password sign-in only after an owner sets one and stores no plaintext', async () => {
  const { ctx, send, login, owner, admit } = await mounted()
  const signal = new AbortController().signal
  expect((await send('/')).body).not.toContain('id="password-form"')
  expect((await login('n', PASSWORD)).status).toBe(401)
  expect(await owner.passwordLogin(signal)).toEqual({ username: null, currentPasswordRequired: false, minLength: 6 })

  expect(await owner.setPassword('n', PASSWORD, null)).toEqual({ status: 'changed', otherLogins: 'signed-out' })
  expect(JSON.stringify(await ctx.credentials.readRecord(RECORD))).not.toContain(PASSWORD)
  const page = await send('/')
  expect(page.status).toBe(401)
  expect(page.body).toContain('id="password-form"')
  expect(page.body).toContain('id="token-form"')

  const wrongPassword = await login('n', 'not the password')
  const wrongUsername = await login('someone', PASSWORD)
  expect(wrongPassword.status).toBe(401)
  expect([wrongUsername.status, wrongUsername.body]).toEqual([wrongPassword.status, wrongPassword.body])
  expect(wrongPassword.headers['set-cookie']).toBeUndefined()

  const accepted = await login('n', PASSWORD)
  expect(accepted.status).toBe(200)
  expect(accepted.headers['set-cookie']?.[0]).toMatch(/HttpOnly; SameSite=Strict$/u)
  expect(admit(cookie(accepted))).toHaveProperty('peer')
})

it('keeps the password and its logins across a plugin reload', async () => {
  const { ctx, remote, config, login, owner, admit } = await mounted()
  await owner.setPassword('n', PASSWORD, null)
  const session = cookie(await login('n', PASSWORD))
  await remote.dispose()
  expect(admit(session)).toEqual({ rejection: 401 })
  await ctx.plugin(RemoteConnection, config).await()
  expect(admit(session)).toHaveProperty('peer')
  expect((await login('n', PASSWORD)).status).toBe(200)
})

it('marks the Cookie Secure when the browser page is HTTPS behind an HTTP listener', async () => {
  const { login, owner, authority } = await mounted()
  await owner.setPassword('n', PASSWORD, null)
  expect((await login('n', PASSWORD, { origin: `https://${authority}` })).headers['set-cookie']?.[0]).toMatch(/; Secure$/u)
})

it('refuses foreign sources, other methods, and malformed bodies before checking a password', async () => {
  const { send, login, owner } = await mounted({ freeAttempts: 1 })
  await owner.setPassword('n', PASSWORD, null)
  expect((await login('n', PASSWORD, { origin: 'https://evil.example' })).status).toBe(403)
  expect((await login('n', PASSWORD, { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
  expect((await login('n', PASSWORD, { host: 'evil.example' })).status).toBe(403)
  expect((await send('/password/login')).status).toBe(405)
  expect((await send('/password/login', 'POST', { 'content-type': 'text/plain' }, '{}')).status).toBe(400)
  const json = { 'content-type': 'application/json' }
  for (const body of ['{', '{}', '{"username":"n","password":1}', `{"username":"n","password":"${PASSWORD}","extra":1}`]) {
    expect((await send('/password/login', 'POST', json, body)).status).toBe(400)
  }
  expect((await send('/password/login', 'POST', json, 'x'.repeat(1025))).status).toBe(413)
  // None of the refusals consumed the single free attempt.
  expect((await login('n', PASSWORD)).status).toBe(200)
})

it('delays every attempt after repeated failures, including a correct password', async () => {
  const { login, owner } = await mounted({ freeAttempts: 2, retryBaseMs: 60_000, retryMaxMs: 60_000 })
  await owner.setPassword('n', PASSWORD, null)
  expect((await login('n', 'wrong password 1')).status).toBe(401)
  expect((await login('n', 'wrong password 2')).status).toBe(401)
  const delayed = await login('n', PASSWORD)
  expect(delayed.status).toBe(429)
  expect(Number(delayed.headers['retry-after'])).toBeGreaterThan(50)
  expect(delayed.headers['set-cookie']).toBeUndefined()
  // An owner who signed in with the launch token can still replace the password and clear the delay.
  expect(await owner.setPassword('n', 'another long password', null)).toMatchObject({ status: 'changed' })
  expect((await login('n', 'another long password')).status).toBe(200)
})

it('runs one attempt at a time so parallel guesses cannot bypass the limit', async () => {
  const { login, owner } = await mounted({ freeAttempts: 1, retryBaseMs: 60_000, retryMaxMs: 60_000 })
  await owner.setPassword('n', PASSWORD, null)
  const replies = await Promise.all(Array.from({ length: 6 }, (_, index) => login('n', `parallel guess ${String(index)}`)))
  expect(replies.map(reply => reply.status).toSorted()).toEqual([401, 429, 429, 429, 429, 429])
})

it('requires the current password from a password login and signs out the others', async () => {
  const { login, owner, as, admit, peerOf } = await mounted()
  const signal = new AbortController().signal
  await owner.setPassword('n', PASSWORD, null)
  const mine = cookie(await login('n', PASSWORD))
  const used = cookie(await login('n', PASSWORD))
  const neverUsed = cookie(await login('n', PASSWORD))
  const usedPeer = peerOf(used)
  const me = as(peerOf(mine))
  expect((await me.passwordLogin(signal)).currentPasswordRequired).toBe(true)
  for (const current of [null, 'wrong current password']) {
    expect(await me.setPassword('n', 'replacement password', current)).toEqual({ status: 'refused', reason: 'current-password' })
    expect(await me.removePassword(current)).toEqual({ status: 'refused', reason: 'current-password' })
  }
  expect(usedPeer.signal.aborted).toBe(false)

  expect(await as(peerOf(mine)).setPassword('n', 'replacement password', PASSWORD)).toEqual({ status: 'changed', otherLogins: 'signed-out' })
  expect(admit(mine)).toHaveProperty('peer')
  expect(usedPeer.signal.aborted).toBe(true)
  expect(admit(used)).toEqual({ rejection: 401 })
  expect(admit(neverUsed)).toEqual({ rejection: 401 })
  expect((await login('n', PASSWORD)).status).toBe(401)
  expect((await login('n', 'replacement password')).status).toBe(200)
})

it('turns password sign-in off', async () => {
  const { ctx, send, login, owner, admit } = await mounted()
  await owner.setPassword('n', PASSWORD, null)
  const session = cookie(await login('n', PASSWORD))
  expect(await owner.removePassword(null)).toEqual({ status: 'changed', otherLogins: 'signed-out' })
  expect(await ctx.credentials.readRecord(RECORD)).toBeUndefined()
  expect(admit(session)).toEqual({ rejection: 401 })
  expect((await login('n', PASSWORD)).status).toBe(401)
  expect((await send('/')).body).not.toContain('id="password-form"')
})

it.each([
  ['', PASSWORD, 'username'], [' n', PASSWORD, 'username'], ['n\n', PASSWORD, 'username'], ['n'.repeat(65), PASSWORD, 'username'],
  ['n', '12345', 'password'], ['n', 'x'.repeat(129), 'password'], ['n', 'has a control\u0000 character', 'password'],
])('refuses username %j with password %j', async (username, password, reason) => {
  const { ctx, owner } = await mounted()
  expect(await owner.setPassword(username, password, null)).toEqual({ status: 'refused', reason })
  expect(await ctx.credentials.readRecord(RECORD)).toBeUndefined()
})

it('accepts a password of exactly the minimum length', async () => {
  const { login, owner } = await mounted()
  expect(await owner.setPassword('n', 'abc123', null)).toMatchObject({ status: 'changed' })
  expect((await login('n', 'abc123')).status).toBe(200)
})

it('refuses password management to a caller that is not an owner', async () => {
  const { ctx, as } = await mounted()
  const viewer = as(ctx.connection.createPeer({ principal: { kind: 'password-test-guest' } }))
  await expect(viewer.setPassword('n', PASSWORD, null)).rejects.toMatchObject({ code: 'remote-connection/owner-required' })
  await expect(viewer.removePassword(null)).rejects.toMatchObject({ code: 'remote-connection/owner-required' })
  await expect(viewer.passwordLogin(new AbortController().signal)).rejects.toMatchObject({ code: 'remote-connection/owner-required' })
})

it('refuses to activate with a malformed password record', async () => {
  await expect(mounted({}, { kind: 'grant', payload: { version: 1, username: 'n', salt: 'short', hash: 'short' } }))
    .rejects.toMatchObject({ code: 'REMOTE_PASSWORD_INVALID_RECORD' })
})

it('restarts only trusted top-level visits from another site and reveals no login state', async () => {
  const { send, login, owner } = await mounted()
  await owner.setPassword('n', PASSWORD, null)
  const session = cookie(await login('n', PASSWORD))
  const visit = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }
  const entry = await send('/', 'GET', visit)
  expect(entry.status).toBe(200)
  expect(entry.body).toContain('http-equiv="refresh" content="0;url=./"')
  expect(entry.headers['content-security-policy']).toContain("frame-ancestors 'none'")
  expect((await send('/', 'GET', { ...visit, cookie: session })).body).toBe(entry.body)
  for (const [path, method, headers] of [
    ['/', 'GET', { ...visit, host: 'evil.example' }],
    ['/', 'GET', { ...visit, origin: 'https://evil.example' }],
    ['/', 'GET', { ...visit, 'sec-fetch-dest': 'iframe' }],
    ['/', 'GET', { ...visit, 'sec-fetch-mode': 'no-cors' }],
    ['/', 'POST', visit],
    ['/?login=qr', 'GET', visit],
    ['/api/remoteConnection/status', 'GET', visit],
  ] as const) {
    const refused = await send(path, method, headers)
    expect(refused.status, `${method} ${path}`).toBe(403)
    expect(refused.body).not.toContain('refresh')
  }
})
