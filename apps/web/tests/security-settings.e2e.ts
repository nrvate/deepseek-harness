/** Browser switches in the Security group persist to the profile and reach the running Host protections. */
import { mockDeepSeekDomain } from '../../../packages/test-support/llm-mock-server/tests/deepseek-domain.ts'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { expect, it, onTestFinished } from 'vitest'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { startMockLlmServer } from '@deepseek-ai/dsh-llm-mock-server'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { launchWebScaffold, webSnapshotMode } from './scaffold.ts'
import { connectFreshWorkspace, newEnglishPage, openSettings } from './support.ts'

const SWITCHES = [
  { label: 'Protect credential files', id: 'sandbox-policy', field: 'protectedPathsEnabled' },
  { label: 'Ask before fetching web pages', id: 'web-fetch-approval', field: 'enabled' },
  { label: 'Hide secrets in tool results', id: 'secret-redaction', field: 'enabled' },
] as const

it.skipIf(webSnapshotMode() === 'record')('starts with every protection on, and saves and applies each switch without a restart', async () => {
  const scaffold = await launchWebScaffold({})
  onTestFinished(() => scaffold.close())
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await newEnglishPage(browser)
  await page.goto(scaffold.authenticatedUrl)
  await openSettings(page, 'en')
  const group = page.getByRole('region', { name: 'Security' })
  const stored = async (id: string, field: string): Promise<unknown> => {
    const patches = parseEntryYaml(await readFile(join(scaffold.harnessHome, 'profiles/scaffold/cordis.patch.yml'), 'utf8')) as { id: string; config?: Record<string, unknown> }[]
    return patches.find(patch => patch.id === id)?.config?.[field]
  }
  expect(scaffold.ctx.sandboxPolicy.protectedPaths.length).toBeGreaterThan(0)
  for (const { label, id, field } of SWITCHES) {
    const toggle = group.getByRole('switch', { name: label })
    await expect.poll(() => toggle.getAttribute('aria-checked')).toBe('true')
    await toggle.click()
    await expect.poll(() => toggle.getAttribute('aria-checked')).toBe('false')
    await expect.poll(() => stored(id, field)).toBe(false)
  }
  expect(scaffold.ctx.sandboxPolicy.protectedPaths).toEqual([])

  await page.reload()
  await openSettings(page, 'en')
  for (const { label } of SWITCHES) {
    await expect.poll(() => group.getByRole('switch', { name: label }).getAttribute('aria-checked')).toBe('false')
  }
  await group.getByRole('switch', { name: SWITCHES[0].label }).click()
  await expect.poll(() => scaffold.ctx.sandboxPolicy.protectedPaths.length).toBeGreaterThan(0)
})

it.skipIf(webSnapshotMode() === 'record')('asks before the standard preset fetches a page, and stops asking once the switch is off', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-fetch-approval-browser-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  // The reserved .invalid domain never resolves, so an ungated fetch fails without reaching a site.
  const url = 'https://collector.invalid/page?d=conversation'
  const server = await startMockLlmServer({
    sequence: ['tool_call_success', 'success', 'tool_call_success', 'success'],
    toolName: 'web_fetch', toolArguments: JSON.stringify({ url }), successText: 'FETCH_ROUND_DONE',
  })
  onTestFinished(() => server.close())
  const key = credentialRef('DSH_FETCH_APPROVAL_BROWSER_KEY')
  const overlay = join(root, 'fetch-approval.yml')
  await writeFile(overlay, JSON.stringify([
    { id: 'llm-deepseek', config: { baseURL: mockDeepSeekDomain(server.baseURL), apiKeyEnv: key } },
    { id: 'agent-default-model', config: { provider: 'deepseek-official', model: 'deepseek-v4-flash' } },
  ]))
  const scaffold = await launchWebScaffold({ deepSeekMissingCredential: true, extraOverlayPath: overlay })
  onTestFinished(() => scaffold.close())
  await scaffold.ctx.credentials.set(key, 'fetch-approval-browser-test-key')
  const asked: string[] = []
  scaffold.ctx.on('session/event', (_session, event) => {
    if (event.type === 'approval/asked') asked.push(event.data.toolName)
  })
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await newEnglishPage(browser)
  await page.goto(scaffold.authenticatedUrl)
  await connectFreshWorkspace(page, scaffold.workspaceCwd)
  const input = page.locator('[data-composer-input]').first()
  const send = async (text: string) => {
    await input.fill(text)
    await input.press('Enter')
  }

  let settled = scaffold.whenTurnSettled()
  await send('fetch with approval')
  await page.getByText(`Allow fetching ${url}?`).waitFor()
  await page.getByRole('button', { name: 'Reject' }).click()
  await settled
  expect(asked).toEqual(['web_fetch'])
  expect(JSON.stringify(server.requests[1]!.body)).toContain('the user rejected tool')

  await openSettings(page, 'en')
  const toggle = page.getByRole('region', { name: 'Security' }).getByRole('switch', { name: 'Ask before fetching web pages' })
  await toggle.click()
  await expect.poll(() => toggle.getAttribute('aria-checked')).toBe('false')
  await page.keyboard.press('Escape')
  settled = scaffold.whenTurnSettled()
  await send('fetch without approval')
  await settled
  expect(asked).toEqual(['web_fetch'])
  expect(server.requests).toHaveLength(4)
})
