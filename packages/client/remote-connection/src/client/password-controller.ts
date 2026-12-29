/** Password sign-in settings state; submitted passwords are never retained here. */
import { createSnapshotStore, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { RemoteResult, TypertClientRemote } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-client-remote-connection/remote'
import type { PasswordChangeRefusal, PasswordChangeResult, PasswordLoginStatus } from '../types.ts'

/** Outcome shown beside the form until the next edit or submission. */
export type PasswordNotice = PasswordChangeRefusal | 'saved' | 'removed' | 'others-unconfirmed' | 'failed'

/** Owner-visible password sign-in state. */
export interface PasswordState {
  /** Latest confirmed settings, or null before the first successful read. */
  readonly status: PasswordLoginStatus | null
  /** Whether the latest read failed. */
  readonly loadFailed: boolean
  /** Whether a change is in progress. */
  readonly busy: boolean
  readonly notice: PasswordNotice | null
}

/** State and actions injected into the password settings card. */
export interface PasswordFace {
  readonly hooks: { readonly passwordLogin: ObservableSnapshot<PasswordState> }
  /** Read the current settings. */
  loadPassword(this: void): void
  /**
   * Set the username and password.
   * @param username - sign-in name.
   * @param password - new password.
   * @param current - current password, or null when it is not required.
   * @returns whether the change was committed.
   */
  savePassword(this: void, username: string, password: string, current: string | null): Promise<boolean>
  /**
   * Turn password sign-in off.
   * @param current - current password, or null when it is not required.
   * @returns whether the change was committed.
   */
  removePassword(this: void, current: string | null): Promise<boolean>
  /** Clear the previous outcome when the owner edits the form. */
  dismissPasswordNotice(this: void): void
}

type Remote = Pick<TypertClientRemote['remoteConnection'], 'passwordLogin' | 'setPassword' | 'removePassword'>

/** Runs one password operation at a time and ignores results after disposal. */
export class PasswordController {
  private readonly state = createSnapshotStore<PasswordState>({ status: null, loadFailed: false, busy: false, notice: null })
  private readonly lifetime = new AbortController()

  /** @param remote - owner-only password operations. */
  constructor(private readonly remote: Remote) {}

  /**
   * Expose the state and actions used by the card.
   * @returns the injected face.
   */
  inject(): PasswordFace {
    return {
      hooks: { passwordLogin: this.state },
      loadPassword: () => { void this.load() },
      savePassword: (username, password, current) =>
        this.change('saved', () => this.remote.setPassword(username, password, current)),
      removePassword: current => this.change('removed', () => this.remote.removePassword(current)),
      dismissPasswordNotice: () => {
        if (this.state.getSnapshot().notice !== null) this.update({ notice: null })
      },
    }
  }

  /** Cancel reads and ignore results that arrive later. */
  dispose(): void { this.lifetime.abort() }

  private update(change: Partial<PasswordState>): void {
    if (!this.lifetime.signal.aborted) this.state.set({ ...this.state.getSnapshot(), ...change })
  }

  private async load(): Promise<void> {
    let result: RemoteResult<PasswordLoginStatus> | undefined
    try { result = await this.remote.passwordLogin(this.lifetime.signal) } catch (_requestFailure) {
      // The card reports the failed read and offers Retry.
    }
    if (result?.ok) this.update({ status: result.value, loadFailed: false })
    else this.update({ loadFailed: true })
  }

  private async change(
    done: 'saved' | 'removed', call: () => Promise<RemoteResult<PasswordChangeResult>>,
  ): Promise<boolean> {
    if (this.state.getSnapshot().busy) return false
    this.update({ busy: true, notice: null })
    let result: RemoteResult<PasswordChangeResult> | undefined
    try { result = await call() } catch (_requestFailure) {
      // The change may have been committed. The refreshed status shows which settings are in effect.
    }
    await this.load()
    if (!result?.ok) {
      this.update({ busy: false, notice: 'failed' })
      return false
    }
    const outcome = result.value
    if (outcome.status === 'refused') {
      this.update({ busy: false, notice: outcome.reason })
      return false
    }
    this.update({ busy: false, notice: outcome.otherLogins === 'signed-out' ? done : 'others-unconfirmed' })
    return true
  }
}
