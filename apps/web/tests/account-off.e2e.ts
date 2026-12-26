/** Keyless check of the shipped composition, which mounts no DeepSeek account. */
import { chromium, type Browser } from 'playwright'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { launchWebScaffold, type WebScaffold } from './scaffold.ts'

let scaffold: WebScaffold
let browser: Browser

beforeAll(async () => {
  scaffold = await launchWebScaffold({ shippedAccount: true })
  browser = await chromium.launch()
}, 120_000)

afterAll(async () => {
  try { await browser?.close() } finally { await scaffold?.close() }
})

it('opens Settings from the sidebar with no account menu, account route, or account request', async () => {
  expect(scaffold.ctx.get('deepseekAccount')).toBeUndefined()
  expect(scaffold.ctx.llm.listConfigurableProviders().map(entry => entry.provider)).not.toContain('deepseek-account')
  const page = await browser.newPage({ locale: 'en-US' })
  const requests: string[] = []
  const errors: string[] = []
  page.on('request', (request) => { requests.push(new URL(request.url()).pathname) })
  page.on('pageerror', (error) => { errors.push(error.message) })
  await page.goto(scaffold.authenticatedUrl)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const dialog = page.getByRole('dialog').first()
  await dialog.waitFor()
  await dialog.getByRole('button', { name: 'Models', exact: true }).click()
  await dialog.getByRole('button', { name: 'Add model provider' }).first().waitFor()
  expect(await page.getByRole('button', { name: 'Account menu', exact: true }).count()).toBe(0)
  expect(await page.getByRole('button', { name: /sign in/i }).count()).toBe(0)
  expect(requests.filter(path => path.startsWith('/api/account/'))).toEqual([])
  expect(errors).toEqual([])
})
