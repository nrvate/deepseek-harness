/** Stored username and password verifier with process-wide attempt limiting. */
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { credentialKey, type CredentialProvider, type CredentialRecord } from '@deepseek-ai/dsh-credentials'
import { HarnessError } from '@deepseek-ai/dsh-error'
import { z } from 'zod'
import { decodeBase64Url as decode, encodeBase64Url as encode } from './base64.ts'
import { REMOTE_LOGIN_ISSUER } from './remote-auth.ts'

const RECORD_KEY = credentialKey(REMOTE_LOGIN_ISSUER, 'password')
const SALT_BYTES = 16
const HASH_BYTES = 32
/** Record version 1 fixes these scrypt parameters; different parameters require a new version. */
const SCRYPT_V1 = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }
/** Together these keep every accepted login inside the anonymous routes' 1KiB body limit. */
const MAX_USERNAME_LENGTH = 64
/** Longest accepted password, in UTF-16 code units. */
export const MAX_PASSWORD_LENGTH = 128

const bytes = (length: number) => z.string().refine(value => decode(value)?.byteLength === length)
const storedPassword = z.strictObject({
  version: z.literal(1), username: z.string().min(1), salt: bytes(SALT_BYTES), hash: bytes(HASH_BYTES),
})
type StoredPassword = z.infer<typeof storedPassword>

/** Validated password policy and attempt limits. */
export interface PasswordConfig {
  /** Fewest characters accepted for a new password. Default: 12. */
  minLength: number
  /** Consecutive failures accepted before attempts are delayed. Default: 5. */
  freeAttempts: number
  /** First delay after the free attempts, doubled by each later failure. Default: 1000. */
  retryBaseMs: number
  /** Longest delay between attempts. Default: 60000. */
  retryMaxMs: number
}

/** Result of one attempt. `accepted` carries the value produced while other attempts were held off. */
export type PasswordAttempt<T> =
  | { readonly status: 'accepted'; readonly value: T }
  | { readonly status: 'refused' | 'not-configured' }
  | { readonly status: 'slow-down'; readonly retryAfterMs: number }

function read(record: CredentialRecord | undefined): StoredPassword | undefined {
  if (record === undefined) return undefined
  const parsed = record.kind === 'grant' ? storedPassword.safeParse(record.payload) : undefined
  if (!parsed?.success) {
    throw new HarnessError(
      `Password sign-in record ${RECORD_KEY} has an unsupported format. Restore or delete it, then reload Remote.`,
      'REMOTE_PASSWORD_INVALID_RECORD',
    )
  }
  return parsed.data
}

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFC'), salt, HASH_BYTES, SCRYPT_V1, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

function sameText(left: string, right: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value.normalize('NFC')).digest()
  return timingSafeEqual(digest(left), digest(right))
}

function isPlainText(value: string): boolean {
  return value.isWellFormed() && !/\p{Cc}/u.test(value)
}

/**
 * Verifies and replaces one stored password. Attempts and changes run one at a time, so a login
 * verified against the old password finishes before a change revokes the logins it issued.
 * Limits are process-wide: behind a tunnel or proxy every client shares one source address.
 */
export class PasswordLogin {
  private failures = 0
  private blockedUntil = 0
  private busy = false

  /**
   * @param credentials - persistent provider holding the password record.
   * @param config - validated password policy and attempt limits.
   */
  constructor(private readonly credentials: CredentialProvider, private readonly config: PasswordConfig) {}

  /**
   * Read the configured username.
   * @returns the username, or null while password sign-in is off.
   * @throws HarnessError when the stored record is malformed.
   */
  async username(): Promise<string | null> {
    return read(await this.credentials.readRecord(RECORD_KEY))?.username ?? null
  }

  /**
   * Check a proposed username and password against the policy.
   * @param username - proposed sign-in name.
   * @param password - proposed password.
   * @returns the refused field, or undefined when both are accepted.
   */
  policyViolation(username: string, password: string): 'username' | 'password' | undefined {
    if (username.length === 0 || username !== username.trim() || username.length > MAX_USERNAME_LENGTH || !isPlainText(username)) return 'username'
    if (password.length < this.config.minLength || password.length > MAX_PASSWORD_LENGTH || !isPlainText(password)) return 'password'
    return undefined
  }

  /**
   * Verify a password and run dependent work before another attempt or change can start.
   * A wrong username and a wrong password take the same path and return the same result.
   * @param username - submitted username, or null when an existing login already established it.
   * @param password - submitted password.
   * @param accepted - work authorized by the verified password.
   * @returns the authorized work's value, or why the attempt was not accepted.
   */
  async attempt<T>(username: string | null, password: string, accepted: () => Promise<T>): Promise<PasswordAttempt<T>> {
    const retryAfterMs = Math.ceil(this.blockedUntil - performance.now())
    if (retryAfterMs > 0) return { status: 'slow-down', retryAfterMs }
    return this.exclusive<PasswordAttempt<T>>(async () => {
      const stored = read(await this.credentials.readRecord(RECORD_KEY))
      if (stored === undefined) return { status: 'not-configured' }
      const hash = await derive(password, decode(stored.salt) as Buffer)
      const passwordMatches = timingSafeEqual(hash, decode(stored.hash) as Buffer)
      const usernameMatches = username === null || sameText(username, stored.username)
      if (!passwordMatches || !usernameMatches) {
        this.recordFailure()
        return { status: 'refused' }
      }
      this.failures = 0
      return { status: 'accepted', value: await accepted() }
    })
  }

  /**
   * Run work while no attempt or change is in progress.
   * @param run - work that replaces the password or depends on it staying unchanged.
   * @returns the work's result, or a retry delay when an attempt or change is already running.
   */
  async exclusive<T>(run: () => Promise<T>): Promise<T | { readonly status: 'slow-down'; readonly retryAfterMs: number }> {
    if (this.busy) return { status: 'slow-down', retryAfterMs: this.config.retryBaseMs }
    this.busy = true
    try { return await run() } finally { this.busy = false }
  }

  /**
   * Replace the stored password. Call within {@link attempt} or {@link exclusive}.
   * @param username - username accepted by {@link policyViolation}.
   * @param password - password accepted by {@link policyViolation}; only its salted hash is stored.
   */
  async store(username: string, password: string): Promise<void> {
    const salt = randomBytes(SALT_BYTES)
    const hash = await derive(password, salt)
    const payload: StoredPassword = { version: 1, username, salt: encode(salt), hash: encode(hash) }
    await this.credentials.modifyRecord(RECORD_KEY, () => Promise.resolve({ kind: 'grant', payload }))
    this.failures = 0
    this.blockedUntil = 0
  }

  /** Turn password sign-in off. Call within {@link attempt} or {@link exclusive}. */
  async remove(): Promise<void> {
    await this.credentials.deleteRecord(RECORD_KEY)
  }

  private recordFailure(): void {
    this.failures += 1
    const delayed = this.failures - this.config.freeAttempts
    if (delayed < 0) return
    this.blockedUntil = performance.now() + Math.min(this.config.retryBaseMs * 2 ** Math.min(delayed, 30), this.config.retryMaxMs)
  }
}
