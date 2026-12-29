/** Remote-owned QR authentication and an independent shortcut to Token login. */
import { isIPv4 } from 'node:net'
import { FiberState, Service, type Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-web-app'
import type {} from '@deepseek-ai/dsh-credentials'
import type { PeerScope } from '@deepseek-ai/dsh-client-connection'
import { BROWSER_DEVICE_HINTS } from '@deepseek-ai/dsh-device-hub/identity'
import type { LogoutMode } from '@deepseek-ai/dsh-device-hub/types'
import type { WebEntryUrl } from '@deepseek-ai/dsh-host-webserver'
import { HarnessError } from '@deepseek-ai/dsh-error'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { LoginTickets } from './login-tickets.ts'
import { handleLogin, isQrLogin } from './host-route.ts'
import { RemoteBrowserAuth } from './remote-auth.ts'
import { registerRemoteSessions, type RemoteSessions } from './remote-sessions.ts'
import { renderAuthenticationPage } from './login-page.ts'
import { PairingRequests } from './pairing-requests.ts'
import { registerPairingRoutes } from './pairing-routes.ts'
import { registerAnonymousPairing } from './anonymous-assets.ts'
import { registerCrossSiteEntry } from './cross-site-entry.ts'
import { MAX_PASSWORD_LENGTH, PasswordLogin, type PasswordConfig } from './password-login.ts'
import { registerPasswordRoute } from './password-route.ts'
import type { RemoteConnectionStatus, RemoteLoginId, RemoteLoginState, RemoteLoginTicket } from './types.ts'
import type { PasswordChangeResult, PasswordLoginStatus } from './password-types.ts'
import type { PairingDecision, PairingDecisionResult, PairingRequestId, PairingRequestsValue } from './pairing-types.ts'

export type * from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** QR invitations, private login links, and owner-approved browser pairing. */
    remoteConnection: RemoteConnection
  }
}

/** Deployment timing and limits for remote browser login. */
export interface Config {
  /** Absolute lifetime in days for Remote browser credentials; default 30. */
  cookieMaxAgeDays: number
  /** Whether Remote revokes the selected device's browser credentials. Defaults to revoke. */
  browserLogout?: LogoutMode
  /** Stable name for this listener's credential bindings when its port changes. */
  logoutRealm?: string
  /** Time allowed for the login's WebSockets to close during logout. */
  logoutCloseTimeoutMs?: number
  /** Invitation lifetime in milliseconds; expiry never renews an existing browser session. */
  ticketLifetimeMs: number
  /** Interval in milliseconds between the settings panel's status reads. */
  pollIntervalMs: number
  /** Limits for anonymous requests and approval delivery. */
  pairing: {
    /** Lifetime in milliseconds, including retries of approved delivery. Default: 300000. */
    requestTtlMs: number
    /** Maximum retained requests, including terminal requests until expiry. Default: 32. */
    maxRequests: number
    /** Minimum interval between anonymous creations across this process. Default: 1000. */
    requestIntervalMs: number
    /** Minimum applicant polling interval and periodic approval-list refresh interval. Default: 2000. */
    pollIntervalMs: number
    /** Complete anonymous HTTP request timeout in milliseconds. Default: 10000. */
    requestTimeoutMs: number
    /** Additional attempts after network, timeout, rate-limit, or server failures. Default: 3. */
    maxRetries: number
    /** Maximum exponential retry delay in milliseconds; at least pollIntervalMs. Default: 10000. */
    retryMaxDelayMs: number
  }
  /** Password policy and attempt limits for username and password sign-in. */
  password?: PasswordConfig
}

type ResolvedConfig = Config & Required<Pick<Config, 'browserLogout' | 'logoutCloseTimeoutMs' | 'password'>>

/** Owner-authorized browser login through QR codes, private links, or pairing requests. */
export default class RemoteConnection extends TypertRemoteService {
  static inject = ['connection', 'connection:authentication', 'credentials', 'webServer', 'webApp']
  static Config: z<Partial<Omit<Config, 'pairing' | 'password'>> & { pairing?: Partial<Config['pairing']>; password?: Partial<PasswordConfig> }, ResolvedConfig> = z.object({
    cookieMaxAgeDays: z.natural().min(1).default(30),
    browserLogout: z.union(['none', 'revoke']).default('revoke'),
    logoutRealm: z.string().min(1),
    logoutCloseTimeoutMs: z.natural().min(1).max(2_147_483_647).default(3000),
    ticketLifetimeMs: z.natural().min(1).max(2_147_483_647).default(120_000),
    pollIntervalMs: z.natural().min(100).max(2_147_483_647).default(1000),
    pairing: z.object({
      requestTtlMs: z.natural().min(1).max(2_147_483_647).default(300_000),
      maxRequests: z.natural().min(1).default(32),
      requestIntervalMs: z.natural().min(1).default(1_000),
      pollIntervalMs: z.natural().min(1).max(2_147_483_647).default(2_000),
      requestTimeoutMs: z.natural().min(1).max(2_147_483_647).default(10_000),
      maxRetries: z.natural().default(3),
      retryMaxDelayMs: z.natural().min(1).max(2_147_483_647).default(10_000),
    }),
    password: z.object({
      minLength: z.natural().min(8).max(MAX_PASSWORD_LENGTH).default(12),
      freeAttempts: z.natural().min(1).default(5),
      retryBaseMs: z.natural().min(1).max(2_147_483_647).default(1_000),
      retryMaxMs: z.natural().min(1).max(2_147_483_647).default(60_000),
    }),
  })

  private readonly tickets = new LoginTickets()
  private readonly pairing: PairingRequests
  private readonly password: PasswordLogin
  private sessions: RemoteSessions | undefined
  private readonly owner: Context
  private readonly config: ResolvedConfig
  private readonly lifetime = new AbortController()
  private readonly pending = new Set<Promise<unknown>>()
  private readonly requests = new Set<import('node:http').IncomingMessage>()
  private disposed = false

  /**
   * Register anonymous login routes independently of the authenticated application page.
   * @param ctx - Host containing browser authentication, anonymous pages, and the advertised URL.
   * @param config - validated deployment limits; pairing lifetime must exceed its polling interval.
   */
  constructor(ctx: Context, config: Config) {
    super(ctx, 'remoteConnection')
    this.config = RemoteConnection.Config(config)
    if (config.pairing.requestTtlMs <= config.pairing.pollIntervalMs) {
      throw new HarnessError('remote-connection: pairing.requestTtlMs must exceed pairing.pollIntervalMs', 'REMOTE_PAIRING_INVALID_CONFIG')
    }
    if (config.pairing.retryMaxDelayMs < config.pairing.pollIntervalMs) {
      throw new HarnessError('remote-connection: pairing.retryMaxDelayMs must be at least pairing.pollIntervalMs', 'REMOTE_PAIRING_INVALID_CONFIG')
    }
    if (this.config.password.retryMaxMs < this.config.password.retryBaseMs) {
      throw new HarnessError('remote-connection: password.retryMaxMs must be at least password.retryBaseMs', 'REMOTE_PASSWORD_INVALID_CONFIG')
    }
    this.pairing = new PairingRequests(config.pairing)
    this.password = new PasswordLogin(ctx.credentials, this.config.password)
    this.owner = ctx
  }

  /** Prepare durable Remote credentials before publishing anonymous routes. */
  async [Service.init](): Promise<void> {
    const ctx = this.owner
    const auth = await RemoteBrowserAuth.create(ctx.credentials, this.config.cookieMaxAgeDays)
    if (this.isStopped()) return
    // A malformed password record stops activation instead of silently removing that sign-in method.
    await this.password.username()
    if (this.isStopped()) return
    const sessions = await registerRemoteSessions(ctx, auth, this.config)
    if (this.isStopped() || sessions === undefined) return
    this.sessions = sessions
    const { issue } = sessions
    ctx.effect(function* (this: RemoteConnection) {
      ctx.inject(['deviceHub'], (scope) => {
        scope.effect(() => this.pairing.attach(scope.deviceHub))
      })
      yield ctx.on('webserver/request', async (request, response, next) => {
        /* v8 ignore next -- node:http always supplies the incoming request URL. */
        const url = new URL(request.url ?? '/', 'http://dsh.invalid')
        if (request.method !== 'POST' || url.pathname !== '/' || !isQrLogin(url) || this.isStopped()) {
          await next()
          return
        }
        const disconnected = new AbortController()
        const signal = AbortSignal.any([disconnected.signal, this.lifetime.signal])
        const onClose = (): void => { disconnected.abort() }
        response.once('close', onClose)
        try {
          const admission = ctx.bail(ctx.webServer, 'webserver/authorize', {
            headers: request.headers, method: request.method, url, transport: 'http', signal, socket: request.socket,
          }, 'anonymous')
          if (signal.aborted || request.socket.destroyed || response.destroyed) return
          if (admission === undefined || admission.kind === 'deny') {
            response.writeHead(admission?.status ?? 503, { 'cache-control': 'no-store' })
            response.end()
            return
          }
          this.requests.add(request)
          const root = ctx.webApp.getAdvertisedUrl()
          const task = handleLogin({
            root,
            available: this.deployment().availability === 'available',
            consume: token => !this.isStopped() && this.tickets.consume(token),
            issueCookie: issue,
            onIssueFailed: (error) => { ctx.logger.warn('QR login could not complete; request a new invitation', error) },
            signal,
          }, request, response)
          this.pending.add(task)
          try { await task } finally { this.pending.delete(task); this.requests.delete(request) }
        } finally {
          response.off('close', onClose)
        }
      })
      yield registerCrossSiteEntry(ctx)
      yield registerPasswordRoute(ctx, this.password, this.lifetime.signal, sessions.issueRecorded)
      registerAnonymousPairing(ctx, this.config.pairing)
      yield registerPairingRoutes(ctx, this.pairing, this.lifetime, issue)
      yield ctx.webServer.register({
        kind: 'exact', path: '/', auth: 'anonymous',
        resource: async (request, admitted) => {
          const reading = new AbortController()
          const task = this.readRoot(request, admitted, reading.signal)
          this.pending.add(task)
          try { return await task } finally {
            reading.abort()
            this.pending.delete(task)
          }
        },
      })
      yield ctx.effect(() => async () => {
        this.disposed = true
        this.lifetime.abort()
        this.tickets.dispose()
        for (const request of this.requests) request.destroy()
        await Promise.allSettled([...this.pending])
      }, 'remote-connection: active requests')
    }.bind(this))
  }

  private isStopped(): boolean {
    return this.disposed || this.owner.fiber.uid === null || this.owner.fiber.state === FiberState.UNLOADING
  }

  private async readRoot(request: Request, admitted: PeerScope | undefined, reading: AbortSignal): Promise<Response> {
    const signal = AbortSignal.any([request.signal, this.lifetime.signal])
    signal.throwIfAborted()
    const admission = admitted === undefined
      ? this.owner.connection.authentication.authenticate({
        headers: request.headers, method: request.method, url: request.url, signal: AbortSignal.any([signal, reading]),
      })
      : { peer: admitted }
    const qrLogin = isQrLogin(new URL(request.url))
    if ('rejection' in admission || qrLogin) {
      const headers = {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
        'accept-ch': BROWSER_DEVICE_HINTS,
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'self'; frame-ancestors 'none'",
      }
      if ('rejection' in admission && admission.rejection !== 401) return new Response('authentication unavailable', { status: admission.rejection, headers })
      const html = renderAuthenticationPage({
        tokenLoginEnabled: this.tokenLoginUrl(this.owner.webApp.getAdvertisedUrl()) !== undefined,
        pairingEnabled: true,
        passwordEnabled: await this.password.username() !== null,
      })
      return new Response(request.method === 'HEAD' ? null : html, { status: qrLogin ? 200 : 401, headers })
    }
    // The Web application owns index.html; the explicit Peer avoids a second authentication pass.
    return this.owner.webServer.readResource(new Request(new URL('index.html', request.url), { method: request.method, headers: request.headers, signal }), admission.peer)
  }

  private tokenLoginUrl(baseUrl: string): string | undefined {
    const entries: WebEntryUrl[] = []
    this.owner.emit(this.owner.webServer, 'webserver/entry-url', baseUrl, entries)
    const root = new URL(baseUrl)
    const entry = entries.find((candidate) => {
      const url = new URL(candidate.url)
      return url.origin === root.origin && url.pathname === root.pathname
        && url.searchParams.getAll('token').length === 1 && Boolean(url.searchParams.get('token'))
    })
    return entry?.url
  }

  /**
   * Read prerequisites and the state of one invitation without disclosing its credential.
   * @param id - invitation to inspect, or null to inspect only deployment prerequisites.
   * @returns deployment availability and invitation state, with the polling interval.
   */
  @Remote
  status(id: RemoteLoginId | null): RemoteConnectionStatus {
    this.requireOwner()
    return { ...this.deployment(), ticket: this.tickets.state(id), pollIntervalMs: this.config.pollIntervalMs }
  }

  /**
   * Authorize a new browser by generating a one-use login invitation; replaces any older invitation.
   * @returns the invitation credential and its fixed expiry.
   */
  @Remote
  create(): RemoteLoginTicket {
    this.requireOwner()
    return this.tickets.create(this.loginBaseUrl('qr'), this.config.ticketLifetimeMs)
  }

  /**
   * Read the advertised URL carrying the process launch token; QR invitations are unchanged.
   * @returns owner-only login URL, reusable until the Host process restarts; never persist or log it.
   */
  @Remote
  loginUrl(): string {
    this.requireOwner()
    const url = this.tokenLoginUrl(this.loginBaseUrl('token'))
    if (url === undefined) throw new RemoteError('remote-connection/token-unavailable', 'Token login is not enabled for this Host.', {})
    return url
  }

  /**
   * Cancel an unused invitation; this never revokes a browser session already issued.
   * @param id - invitation being cancelled; an older ID cannot cancel a replacement.
   * @returns the invitation's final state, including used when a redemption won the race.
   */
  @Remote
  cancel(id: RemoteLoginId): RemoteLoginState {
    this.requireOwner()
    this.tickets.cancel(id)
    return this.tickets.state(id)
  }

  /**
   * Read pending requests without the credentials used to collect their sessions.
   * @param signal - current Remote call's cancellation.
   * @returns pending codes and the deployment's refresh interval.
   */
  @Remote
  pairingRequests(signal: AbortSignal): PairingRequestsValue {
    signal.throwIfAborted()
    this.requireOwner()
    return { requests: this.pairing.list(), pollIntervalMs: this.config.pairing.pollIntervalMs }
  }

  /**
   * Approve or deny one displayed code; the first decision is retained across retries.
   * @param id - request selected after comparing its code with the applicant's screen.
   * @param decision - allow or deny full owner access for the requesting browser.
   * @param signal - current Remote call's cancellation before the decision commits.
   * @returns committed decision, or unavailable after cancellation, expiry, or collection.
   */
  @Remote
  decidePairing(id: PairingRequestId, decision: PairingDecision, signal: AbortSignal): PairingDecisionResult {
    signal.throwIfAborted()
    this.requireOwner()
    return this.pairing.decide(id, decision)
  }

  /**
   * Read whether password sign-in is configured, without its hash.
   * @param signal - current Remote call's cancellation.
   * @returns the username, password policy, and whether this login must confirm the current password.
   */
  @Remote
  async passwordLogin(signal: AbortSignal): Promise<PasswordLoginStatus> {
    signal.throwIfAborted()
    const { peer, sessions } = this.requireOwner()
    const username = await this.password.username()
    return {
      username, currentPasswordRequired: username !== null && sessions.owns(peer), minLength: this.config.password.minLength,
    }
  }

  /**
   * Set the username and password and sign out every other QR, pairing, and password login.
   * A login from the launch token can replace a forgotten password without the current one.
   * @param username - sign-in name without surrounding whitespace.
   * @param password - new password; only its salted hash is stored.
   * @param currentPassword - current password, or null when the status does not require it.
   * @returns the committed change, or the refusal that left the stored password unchanged.
   */
  @Remote
  async setPassword(username: string, password: string, currentPassword: string | null): Promise<PasswordChangeResult> {
    const { peer, sessions } = this.requireOwner()
    const violation = this.password.policyViolation(username, password)
    if (violation !== undefined) return { status: 'refused', reason: violation }
    return this.changePassword(peer, sessions, currentPassword, () => this.password.store(username, password))
  }

  /**
   * Turn password sign-in off and sign out every other QR, pairing, and password login.
   * @param currentPassword - current password, or null when the status does not require it.
   * @returns the committed change, or the refusal that left the stored password unchanged.
   */
  @Remote
  async removePassword(currentPassword: string | null): Promise<PasswordChangeResult> {
    const { peer, sessions } = this.requireOwner()
    return this.changePassword(peer, sessions, currentPassword, () => this.password.remove())
  }

  private async changePassword(
    peer: PeerScope, sessions: RemoteSessions, currentPassword: string | null, commit: () => Promise<void>,
  ): Promise<PasswordChangeResult> {
    const change = async (): Promise<PasswordChangeResult> => {
      await commit()
      try {
        const { state } = await sessions.signOutOthers(peer)
        return { status: 'changed', otherLogins: state === 'revoked' ? 'signed-out' : 'unconfirmed' }
      } catch (error) {
        this.owner.logger.warn('Password changed, but other logins could not be confirmed signed out', error)
        return { status: 'changed', otherLogins: 'unconfirmed' }
      }
    }
    if (!sessions.owns(peer) || await this.password.username() === null) {
      const result = await this.password.exclusive(change)
      return result.status === 'slow-down' ? { status: 'refused', reason: 'slow-down' } : result
    }
    const attempt = await this.password.attempt(null, currentPassword ?? '', change)
    switch (attempt.status) {
      case 'accepted': return attempt.value
      case 'slow-down': return { status: 'refused', reason: 'slow-down' }
      // Another login removed the password first; this login reads the new status before retrying.
      case 'not-configured':
      case 'refused': return { status: 'refused', reason: 'current-password' }
    }
  }

  private requireOwner(): { readonly peer: PeerScope; readonly sessions: RemoteSessions } {
    const peer = this.ctx.invocation?.peer
    if (peer?.principal.kind !== 'owner') {
      throw new RemoteError('remote-connection/owner-required', 'Only an authenticated owner can authorize browser access.', {})
    }
    if (this.isStopped() || this.sessions === undefined) throw new RemoteError('remote-connection/disposed', 'Remote login is no longer available.', {})
    return { peer, sessions: this.sessions }
  }

  private loginBaseUrl(method: 'qr' | 'token'): string {
    const deployment = this.deployment()
    if (deployment.availability !== 'available' && (method === 'qr' || !deployment.loginUrlAllowed)) {
      throw new RemoteError('remote-connection/unavailable', 'Configure a reachable, trusted URL before signing in remotely.', {
        reason: deployment.availability,
      })
    }
    return deployment.url
  }

  private deployment(): Pick<RemoteConnectionStatus, 'url' | 'availability' | 'loginUrlAllowed'> {
    const url = this.ctx.webApp.getAdvertisedUrl()
    const root = new URL(url)
    const hostname = root.hostname
    if (hostname.endsWith('.localhost') || hostname === '[::]' || hostname === '0.0.0.0') {
      return { url, availability: 'unreachable-host', loginUrlAllowed: false }
    }
    const admission = this.owner.bail(this.owner.webServer, 'webserver/authorize', {
      headers: { host: root.host, origin: root.origin }, method: 'GET', url: root, transport: 'http',
    }, 'anonymous')
    const loginUrlAllowed = admission?.kind === 'allow'
    if (hostname === 'localhost' || hostname === '[::1]' || (hostname.startsWith('127.') && isIPv4(hostname))) {
      return { url, availability: 'unreachable-host', loginUrlAllowed }
    }
    return { url, availability: loginUrlAllowed ? 'available' : 'untrusted-host', loginUrlAllowed }
  }
}
