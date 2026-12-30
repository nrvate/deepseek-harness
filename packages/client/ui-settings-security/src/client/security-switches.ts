/** The Host switches behind the Security group, their ordered writes, and the notice that survives the settings panel. */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'

/** One protection the group turns on or off, in display order. */
export type SecuritySwitchId = 'protectedPaths' | 'fetchApproval' | 'secretRedaction'

/** Where a switch is stored: the Host plugin's settings namespace and its boolean field. */
export interface SecuritySwitch {
  readonly id: SecuritySwitchId
  readonly namespace: string
  readonly field: string
}

/** Every switch, in display order. */
export const SECURITY_SWITCHES: readonly SecuritySwitch[] = [
  { id: 'protectedPaths', namespace: 'sandbox-policy', field: 'protectedPathsEnabled' },
  { id: 'fetchApproval', namespace: 'web-fetch-approval', field: 'enabled' },
  { id: 'secretRedaction', namespace: 'secret-redaction', field: 'enabled' },
]

/** Settings section of a namespace that owns a switch. */
export type SecuritySection = Record<string, unknown>

/** Mutation state shared by the rows and the shell notice. */
export interface SecurityMutation {
  busy: boolean
  notice: 'saved' | 'failed' | null
  sequence: number
}

/** Writes switches to the Host without publishing an optimistic state. */
export class SecurityPreferences {
  /** Observable outcome of the latest write. */
  readonly state = createSnapshotStore<SecurityMutation>({ busy: false, notice: null, sequence: 0 })

  /**
   * Persist one switch; a refusal or transport failure leaves the accepted value visible.
   * A request made while another write is pending is ignored.
   * @param form - the configuration form of the switch's namespace.
   * @param field - the switch's field.
   * @param enabled - requested state.
   * @returns completion after the write settles.
   */
  async setEnabled(form: ConfigForm<SecuritySection>, field: string, enabled: boolean): Promise<void> {
    if (this.state.getSnapshot().busy) return
    this.state.update((state) => { state.busy = true; state.notice = null })
    let accepted = false
    try {
      accepted = await form.set(field, enabled)
    } catch (_error) {
      // The shell notice reports the failed write while the form retains accepted state.
    }
    this.state.update((state) => {
      state.busy = false
      state.notice = accepted ? 'saved' : 'failed'
      state.sequence++
    })
  }

  /** Clear the displayed notice. */
  dismiss(): void {
    this.state.update((state) => { state.notice = null })
  }
}
