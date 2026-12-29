/** Registers the password card among the Remote connection options. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remote-access/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from './slots.ts'
import { PasswordController } from './password-controller.ts'
import { passwordLocales } from './password-locales.ts'
import { PasswordSection } from './PasswordSection.tsx'

/**
 * Show password settings while the current login may manage them.
 * @param scope - Client scope in which the Remote connection service is mounted.
 */
export function registerPasswordSettings(scope: Context): void {
  scope.remoteAccess.whenAccess('remoteConnection/setPassword', function* () {
    yield scope.locale.register('remotePassword', passwordLocales)
    const controller = new PasswordController(scope.remote.remoteConnection)
    yield () => { controller.dispose() }
    const face = controller.inject()
    yield scope.slots.inject('settings.remoteConnection.extensions', () => scope.slots.register({
      name: 'settings.remoteConnection.extensions', id: 'password', order: -10, locale: 'remotePassword', inject: () => face,
    }, PasswordSection))
  })
}
