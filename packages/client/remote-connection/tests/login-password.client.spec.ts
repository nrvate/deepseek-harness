// @vitest-environment jsdom
/** Password form behavior on the anonymous sign-in page. */
import { afterEach, expect, it, vi } from 'vitest'
import { renderAuthenticationPage } from '../src/login-page.ts'
import { enterPasswordLogin, passwordLoginLocales } from '../src/login-password.ts'

afterEach(() => {
  vi.unstubAllGlobals()
  document.documentElement.lang = ''
  document.body.innerHTML = ''
})

function page(lang = 'en') {
  const html = new DOMParser().parseFromString(renderAuthenticationPage({ tokenLoginEnabled: true, passwordEnabled: true }), 'text/html')
  document.documentElement.innerHTML = html.documentElement.innerHTML
  document.documentElement.lang = lang
  const replace = vi.fn<Location['replace']>()
  vi.stubGlobal('location', { replace } satisfies Pick<Location, 'replace'>)
  const exchange = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', exchange)
  enterPasswordLogin(passwordLoginLocales)
  const username = document.getElementById('username') as HTMLInputElement
  const password = document.getElementById('password') as HTMLInputElement
  username.value = ' n '
  password.value = 'a long password'
  return {
    exchange, replace, password, form: document.getElementById('password-form') as HTMLFormElement,
    error: document.getElementById('password-error') as HTMLElement, submit: document.getElementById('password-submit') as HTMLButtonElement,
  }
}

it('posts the credentials in the body and opens the application', async () => {
  const { exchange, replace, form, submit } = page()
  exchange.mockResolvedValue(new Response('{}', { status: 200 }))
  form.requestSubmit()
  form.requestSubmit()
  expect(submit.disabled).toBe(true)
  await vi.waitFor(() => { expect(replace).toHaveBeenCalledWith('./') })
  expect(exchange).toHaveBeenCalledOnce()
  const [url, init] = exchange.mock.calls[0]!
  expect(url).toMatch(/\/password\/login$/u)
  expect(init).toMatchObject({ method: 'POST', redirect: 'error', body: '{"username":"n","password":"a long password"}' })
})

it.each(['en', 'zh'] as const)('reports refusals, delays, and unknown outcomes in %s', async (lang) => {
  const { exchange, replace, form, error, password, submit } = page(lang)
  const t = passwordLoginLocales[lang]
  const expectAfter = async (message: string) => {
    form.requestSubmit()
    await vi.waitFor(() => { expect(error.textContent).toBe(message) })
    await vi.waitFor(() => { expect(submit.disabled).toBe(false) })
  }
  exchange.mockResolvedValueOnce(new Response('{}', { status: 401 }))
  await expectAfter(t.refused)
  expect(password.getAttribute('aria-invalid')).toBe('true')
  password.dispatchEvent(new Event('input', { bubbles: true }))
  expect(error.textContent).toBe('')
  expect(password.hasAttribute('aria-invalid')).toBe(false)
  exchange.mockResolvedValueOnce(new Response('{}', { status: 429, headers: { 'retry-after': '8' } }))
  await expectAfter(t.slowDown.replace('{seconds}', '8'))
  exchange.mockResolvedValueOnce(new Response('{}', { status: 503 }))
  await expectAfter(t.failed)
  exchange.mockRejectedValueOnce(new TypeError('offline'))
  await expectAfter(t.failed)
  expect(replace).not.toHaveBeenCalled()
})

it('never places the password in a URL when its script cannot run', () => {
  const { form } = page()
  expect(form.method).toBe('post')
})
