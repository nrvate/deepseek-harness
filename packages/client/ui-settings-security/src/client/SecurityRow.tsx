/** The Security group of General settings, its switch rows, and the shell notice for their writes. */
import { useCallback } from 'react'
import { Switch, Toast } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SecurityMutation, SecuritySection, SecuritySwitch } from './security-switches.ts'
import css from './SecurityRow.module.css'

/** One row's switch, accepted settings, and writer. */
export interface SecurityRowInjected {
  hooks: {
    section: ObservableSnapshot<ConfigFormSnapshot<SecuritySection>>
    mutation: ObservableSnapshot<SecurityMutation>
  }
  spec: SecuritySwitch
  setEnabled(enabled: boolean): Promise<void>
}

/** Mutation outcome and its dismissal, supplied to the shell notice. */
export interface SecurityToastInjected {
  hooks: { mutation: ObservableSnapshot<SecurityMutation> }
  dismiss(): void
}

/**
 * Render the group's rows inside the card the General page supplies.
 * @param props - the group's authorized row renderer.
 * @returns the row outlet.
 */
export function SecurityGroup({ renderSlot }:
  PropsRuntime<'settings.general.group'> & PropsRenderSlots<'settings.general.group.security.item'>) {
  return renderSlot('settings.general.group.security.item', {})
}

/**
 * Render one protection and its accepted Host state.
 * @param props - settings hooks, switch identity, writer and localized copy.
 * @returns the preference row.
 */
export function SecurityRow({ useSection, useMutation, spec, setEnabled, t }:
  PropsRuntime<'settings.general.group.security.item'> & InjectFace<SecurityRowInjected> & PropsLocale<'settings.security'>) {
  const section = useSection(value => value)
  const busy = useMutation(value => value.busy)
  const onToggle = useCallback((enabled: boolean) => { void setEnabled(enabled) }, [setEnabled])
  const title = t(`${spec.id}.title`)
  return <div className={css.row}>
    <div>
      <div className={css.title}>{title}</div>
      <div className={css.description}>{t(`${spec.id}.description`)}</div>
    </div>
    <Switch checked={section.value?.[spec.field] === true} label={title}
      disabled={busy || section.status !== 'ready' || !section.writable}
      onChange={onToggle} />
  </div>
}

/**
 * Keep the save outcome visible after settings closes.
 * @param props - mutation hook, dismissal and localized copy.
 * @returns the current toast, or nothing.
 */
export function SecurityToast({ useMutation, dismiss, t }:
  PropsRuntime<'shell.overlay'> & InjectFace<SecurityToastInjected> & PropsLocale<'settings.security'>) {
  const state = useMutation(value => value)
  if (state.notice === null) return null
  return <Toast key={state.sequence} text={t(state.notice)} onDone={dismiss}
    {...state.notice === 'saved' ? { tone: 'success' as const } : {}} />
}
