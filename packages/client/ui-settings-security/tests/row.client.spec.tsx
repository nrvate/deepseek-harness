// @vitest-environment jsdom
/** Each switch follows accepted Host state, including refused and delayed saves. */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ConfigForm, ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { ComponentProps } from 'react'
import { SecurityGroup, SecurityRow, SecurityToast } from '../src/client/SecurityRow.tsx'
import { SECURITY_SWITCHES, SecurityPreferences, type SecuritySection } from '../src/client/security-switches.ts'
import { en, zh } from '../src/client/locales.ts'

afterEach(cleanup)

function fixture(index = 0, writable = true) {
  const spec = SECURITY_SWITCHES[index]!
  const section = createSnapshotStore<ConfigFormSnapshot<SecuritySection>>({
    status: 'ready', value: { [spec.field]: true }, base: {}, user: {}, revision: 0, writable,
  })
  const set = vi.fn(async (field: string, enabled: unknown) => {
    section.update((state) => { state.value = { [field]: enabled } })
    return true
  })
  const form: ConfigForm<SecuritySection> = {
    getSnapshot: () => section.getSnapshot(), subscribe: listener => section.subscribe(listener),
    set, unset: vi.fn(), mutate: vi.fn(),
  }
  const preferences = new SecurityPreferences()
  const setEnabled = (enabled: boolean) => preferences.setEnabled(form, spec.field, enabled)
  const t = (key: keyof typeof en) => en[key]
  const useMutation = bindSnapshotSelector(preferences.state)
  const row = { useSection: bindSnapshotSelector(section), useMutation, spec, setEnabled, t } as ComponentProps<typeof SecurityRow>
  const toast = { useMutation, dismiss: () => { preferences.dismiss() }, t } as ComponentProps<typeof SecurityToast>
  return { set, setEnabled, row, toast, spec }
}

it.each(SECURITY_SWITCHES.map((spec, index) => [spec.id, index] as const))('saves %s to its own field and keeps the notice after the row unmounts', async (id, index) => {
  const { row, toast, set, spec } = fixture(index)
  const view = render(<SecurityRow {...row} />)
  render(<SecurityToast {...toast} />)
  fireEvent.click(screen.getByRole('switch', { name: en[`${id}.title`] }))
  await waitFor(() => { expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false') })
  expect(set).toHaveBeenCalledWith(spec.field, false)
  view.unmount()
  expect(screen.getByText(en.saved)).toBeTruthy()
})

it.each(['refused', 'rejected'] as const)('retains accepted state after a %s write', async (failure) => {
  const { row, toast, set } = fixture()
  if (failure === 'refused') set.mockResolvedValue(false)
  else set.mockRejectedValue(new Error('Disconnected'))
  render(<><SecurityRow {...row} /><SecurityToast {...toast} /></>)
  fireEvent.click(screen.getByRole('switch'))
  await screen.findByText(en.failed)
  expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true')
})

it('accepts one write at a time', async () => {
  const { row, set, setEnabled } = fixture()
  const pending = Promise.withResolvers<boolean>()
  set.mockReturnValue(pending.promise)
  render(<SecurityRow {...row} />)
  fireEvent.click(screen.getByRole('switch'))
  expect(screen.getByRole('switch').hasAttribute('disabled')).toBe(true)
  await setEnabled(true)
  expect(set).toHaveBeenCalledTimes(1)
  pending.resolve(false)
  await waitFor(() => { expect(screen.getByRole('switch').hasAttribute('disabled')).toBe(false) })
})

it('shows Chinese copy and cannot edit read-only settings', () => {
  const { row, set } = fixture(0, false)
  const translated: Record<string, string> = zh
  render(<SecurityRow {...row} t={key => translated[key] ?? key} />)
  expect(screen.getByText(zh['protectedPaths.description'])).toBeTruthy()
  const toggle = screen.getByRole('switch', { name: zh['protectedPaths.title'] })
  expect(toggle.hasAttribute('disabled')).toBe(true)
  fireEvent.click(toggle)
  expect(set).not.toHaveBeenCalled()
})

it('renders the group from its row outlet', () => {
  const renderSlot = vi.fn(() => 'rows')
  const props = { renderSlot } as never as ComponentProps<typeof SecurityGroup>
  expect(render(<SecurityGroup {...props} />).container.textContent).toBe('rows')
  expect(renderSlot).toHaveBeenCalledWith('settings.general.group.security.item', {})
})
