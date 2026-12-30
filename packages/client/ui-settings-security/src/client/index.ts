/** Security group in General settings: switches for the Host's credential and fetch protections. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { SettingsGeneralItemOwnerProps } from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { SECURITY_SWITCHES, SecurityPreferences, type SecuritySection } from './security-switches.ts'
import { SecurityGroup, SecurityRow, SecurityToast, type SecurityRowInjected, type SecurityToastInjected } from './SecurityRow.tsx'
import { en, ja, es, fr, de, ru, pt, zh } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Security group copy. */
    'settings.security': keyof typeof en
  }
  interface SlotMap {
    /** Protections a person can turn on or off. */
    'settings.general.group.security.item': { kind: 'list'; scope: 'root'; owner: SettingsGeneralItemOwnerProps }
  }
}

/** Services used by the browser companion. */
export const inject = ['slots', 'locale', 'configForms']

/**
 * Register the group and, for each protection the Host serves, its row.
 * @param ctx - browser plugin context.
 */
export function apply(ctx: Context): void {
  const locale = 'settings.security'
  ctx.effect(() => ctx.locale.register(locale, { en, zh, ja, es, fr, de, ru, pt }))
  const t = ctx.locale.bind(locale)
  const preferences = new SecurityPreferences()
  ctx.effect(() => ctx.configForms.whileServed(SECURITY_SWITCHES.map(spec => spec.namespace), () =>
    ctx.slots.inject('settings.general.group', () => ctx.slots.register({
      name: 'settings.general.group', id: 'security', order: 45,
      label: () => t('group'),
      children: { 'settings.general.group.security.item': { kind: 'list', scope: 'root' } },
    }, SecurityGroup))))
  SECURITY_SWITCHES.forEach((spec, order) => {
    const form = ctx.configForms.get<SecuritySection>(spec.namespace)
    const setEnabled = (enabled: boolean): Promise<void> => preferences.setEnabled(form, spec.field, enabled)
    const face = (): SecurityRowInjected => ({ hooks: { section: form, mutation: preferences.state }, spec, setEnabled })
    ctx.effect(() => ctx.configForms.whileServed([spec.namespace], () =>
      ctx.slots.inject('settings.general.group.security.item', () => ctx.slots.register({
        name: 'settings.general.group.security.item', id: spec.namespace, order, locale, inject: face,
      }, SecurityRow))))
  })
  const dismiss = (): void => { preferences.dismiss() }
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'security-settings-toast', locale,
    inject: (): SecurityToastInjected => ({ hooks: { mutation: preferences.state }, dismiss }),
  }, SecurityToast))
}
