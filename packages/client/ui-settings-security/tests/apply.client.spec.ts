/** The Security group and its rows follow the namespaces the Host serves and plugin disposal. */
import { Context } from '@deepseek-ai/cordis'
import { expect, it, vi } from 'vitest'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { TestRemote } from '@deepseek-ai/dsh-client-test-runtime'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { apply as settingsApply, inject as settingsInject } from '@deepseek-ai/dsh-client-ui-settings/client'
import { apply, inject } from '../src/client/index.ts'
import { apply as hostApply } from '../src/index.ts'
import type { SecurityRowInjected, SecurityToastInjected } from '../src/client/SecurityRow.tsx'

const GROUP = 'settings.general.group'
const ITEM = 'settings.general.group.security.item'

function served(...namespaces: string[]) {
  return { ok: true as const, value: {
    writable: true, hasDocument: true,
    namespaces: namespaces.map(ns => ({ ns, schema: {}, value: { enabled: true }, applies: 'live' as const, secrets: [], revision: 1 })),
  } }
}

it('shows a row for each protection the Host serves and removes every contribution on disposal', async () => {
  expect(hostApply).not.toThrow()
  const ctx = new Context()
  try {
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('locale', new LocaleRuntime(ctx))
    const describe = vi.fn(async () => served())
    const remote = new TestRemote(ctx, { settings: { describe } })
    await ctx.plugin({ inject: [...settingsInject], apply: settingsApply }).await()
    const slots = ctx.get('slots') as SlotRegistry
    slots.register({ name: 'root', children: {
      [GROUP]: { kind: 'list', scope: 'root' }, 'shell.overlay': { kind: 'list', scope: 'root' },
    } } as never, () => null)
    const fiber = ctx.plugin({ inject, apply })
    await fiber.await()
    await ctx.configForms.describe().ensure()
    expect(slots.entries(GROUP)).toHaveLength(0)

    describe.mockResolvedValue(served('sandbox-policy', 'secret-redaction'))
    remote.emit('settings/document-updated', ['sandbox-policy', 1])
    await vi.waitFor(() => { expect(slots.entries(ITEM)).toHaveLength(2) })
    expect(slots.entries(GROUP)[0]!.options).toMatchObject({ id: 'security', order: 45 })
    describe.mockResolvedValue(served('sandbox-policy', 'web-fetch-approval', 'secret-redaction'))
    remote.emit('settings/document-updated', ['web-fetch-approval', 1])
    await vi.waitFor(() => { expect(slots.entries(ITEM)).toHaveLength(3) })
    expect(Object.fromEntries(slots.entries(ITEM).map(entry => [entry.options.id, entry.options.order])))
      .toEqual({ 'sandbox-policy': 0, 'web-fetch-approval': 1, 'secret-redaction': 2 })

    const row = slots.entries(ITEM).find(entry => entry.options.id === 'sandbox-policy')!
    const face = row.inject!() as SecurityRowInjected & Record<string, unknown>
    const set = vi.spyOn(ctx.configForms.get('sandbox-policy'), 'set').mockResolvedValue(false)
    await face.setEnabled(false)
    expect(set).toHaveBeenCalledWith('protectedPathsEnabled', false)
    const toast = slots.entries('shell.overlay')[0]!.inject!() as SecurityToastInjected & Record<string, unknown>
    expect(toast.hooks.mutation.getSnapshot().notice).toBe('failed')
    toast.dismiss()
    expect(face.hooks.mutation.getSnapshot().notice).toBeNull()

    describe.mockResolvedValue(served())
    remote.emit('settings/document-updated', ['sandbox-policy', 2])
    await vi.waitFor(() => { expect(slots.entries(GROUP)).toHaveLength(0) })
    await fiber.dispose()
    expect(slots.entries('shell.overlay')).toHaveLength(0)
  } finally {
    await ctx.fiber.dispose()
  }
})
