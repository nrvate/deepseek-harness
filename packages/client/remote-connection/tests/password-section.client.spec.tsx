// @vitest-environment jsdom
/** Password settings card backed by its real controller. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Context } from '@deepseek-ai/cordis'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { PasswordChangeResult, PasswordLoginStatus } from '../src/types.ts'
import { PasswordController } from '../src/client/password-controller.ts'
import { passwordLocales } from '../src/client/password-locales.ts'
import { PasswordSection } from '../src/client/PasswordSection.tsx'

afterEach(cleanup)

const off: PasswordLoginStatus = { username: null, currentPasswordRequired: false, minLength: 12 }
const on: PasswordLoginStatus = { username: 'n', currentPasswordRequired: true, minLength: 12 }
const ok = <T,>(value: T): RemoteResult<T> => ({ ok: true, value })
const changed: PasswordChangeResult = { status: 'changed', otherLogins: 'signed-out' }

async function setup(initial: PasswordLoginStatus) {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const locale = new LocaleRuntime(ctx)
  locale.register('remotePassword', passwordLocales)
  locale.setLocale('en')
  const remote = {
    passwordLogin: vi.fn(async (_signal: AbortSignal) => ok(initial)),
    setPassword: vi.fn(async (_username: string, _password: string, _current: string | null) => ok(changed)),
    removePassword: vi.fn(async (_current: string | null) => ok(changed)),
  }
  const controller = new PasswordController(remote)
  onTestFinished(() => { controller.dispose() })
  const { hooks, ...actions } = controller.inject()
  await act(async () => {
    render(<PasswordSection t={locale.bind('remotePassword')} usePasswordLogin={bindSnapshotSelector(hooks.passwordLogin)} {...actions} />)
  })
  return { remote, controller }
}

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label)
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const type = (label: string, value: string) => { fireEvent.input(field(label), { target: { value } }) }
const click = async (name: string) => { await act(async () => { fireEvent.click(button(name)) }) }

it('turns password sign-in on after matching passwords and clears them', async () => {
  const { remote } = await setup(off)
  expect(screen.queryByLabelText('Current password')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Turn off' })).toBeNull()
  type('Username', ' n ')
  type('New password', 'a long password')
  type('Repeat new password', 'a long passwort')
  expect(screen.getByText('The passwords do not match')).toBeTruthy()
  expect(button('Turn on').disabled).toBe(true)
  type('Repeat new password', 'a long password')
  remote.passwordLogin.mockResolvedValue(ok(on))
  await click('Turn on')
  expect(remote.setPassword.mock.calls).toEqual([['n', 'a long password', null]])
  expect(screen.getByText('On for n')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toContain('Password saved')
  expect(field('New password').value).toBe('')
  expect(field('Current password').value).toBe('')
})

it('keeps the draft and names the problem when the current password is wrong', async () => {
  const { remote } = await setup(on)
  type('New password', 'a long password')
  type('Repeat new password', 'a long password')
  expect(button('Change password').disabled).toBe(true)
  expect(button('Turn off').disabled).toBe(true)
  type('Current password', 'wrong')
  remote.setPassword.mockResolvedValue(ok({ status: 'refused', reason: 'current-password' }))
  await click('Change password')
  expect(screen.getByRole('alert').textContent).toBe('The current password is incorrect')
  expect(field('New password').value).toBe('a long password')
  type('Current password', 'right')
  expect(screen.queryByRole('alert')).toBeNull()
  await click('Turn off')
  expect(remote.removePassword.mock.calls).toEqual([['right']])
})

it('reports an unconfirmed sign-out and an unknown outcome', async () => {
  const { remote } = await setup({ ...on, currentPasswordRequired: false })
  remote.removePassword.mockResolvedValueOnce(ok({ status: 'changed', otherLogins: 'unconfirmed' }))
  await click('Turn off')
  expect(screen.getByRole('alert').textContent).toContain('could not be confirmed')
  remote.removePassword.mockRejectedValueOnce(new Error('connection lost'))
  await click('Turn off')
  expect(screen.getByRole('alert').textContent).toContain('Could not confirm the change')
  expect(button('Turn off').disabled).toBe(false)
})

it('offers Retry after a failed read and ignores results after disposal', async () => {
  const { remote, controller } = await setup(off)
  cleanup()
  const { hooks } = controller.inject()
  controller.dispose()
  const before = hooks.passwordLogin.getSnapshot()
  controller.inject().loadPassword()
  await vi.waitFor(() => { expect(remote.passwordLogin).toHaveBeenCalledTimes(2) })
  expect(hooks.passwordLogin.getSnapshot()).toBe(before)
})

it('recovers from a failed first read', async () => {
  const read = vi.spyOn(PasswordController.prototype, 'inject')
  onTestFinished(() => { read.mockRestore() })
  const remote = {
    passwordLogin: vi.fn(async (_signal: AbortSignal) => ok(off)).mockRejectedValueOnce(new Error('offline')),
    setPassword: vi.fn(async () => ok(changed)), removePassword: vi.fn(async () => ok(changed)),
  }
  const { hooks, loadPassword } = new PasswordController(remote).inject()
  loadPassword()
  await vi.waitFor(() => { expect(hooks.passwordLogin.getSnapshot().loadFailed).toBe(true) })
  loadPassword()
  await vi.waitFor(() => { expect(hooks.passwordLogin.getSnapshot()).toMatchObject({ loadFailed: false, status: off }) })
})
