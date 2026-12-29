/** Password form on the anonymous sign-in page, before Client plugins load. */

/** Public copy for the password form. */
export const passwordLoginLocales = {
  en: {
    title: 'Sign in with a password',
    username: 'Username',
    password: 'Password',
    submit: 'Sign in',
    pending: 'Signing in…',
    refused: 'The username or password is incorrect.',
    slowDown: 'Too many attempts. Wait {seconds} seconds and try again.',
    failed: 'Sign-in could not be confirmed. Try again.',
  },
  zh: {
    title: '使用密码登录',
    username: '用户名',
    password: '密码',
    submit: '登录',
    pending: '正在登录…',
    refused: '用户名或密码不正确',
    slowDown: '尝试次数过多，请在 {seconds} 秒后重试',
    failed: '无法确认登录结果，请重试',
  },
}

/** Password form markup. Without its script, a submission is a POST that never puts the password in a URL. */
export const passwordForm = `<form id="password-form" action="./password/login" method="post" aria-labelledby="password-title"><h2 id="password-title">${passwordLoginLocales.en.title}</h2><label id="username-label" for="username">${passwordLoginLocales.en.username}</label><input id="username" name="username" required autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false"><label id="password-label" for="password">${passwordLoginLocales.en.password}</label><input id="password" type="password" name="password" required autocomplete="current-password" aria-describedby="password-error"><p id="password-error" class="error" role="alert"></p><button id="password-submit" type="submit">${passwordLoginLocales.en.submit}</button></form>`

/**
 * Submit the password form without leaving the sign-in page on failure.
 * This function is serialized into the page and cannot reference module scope.
 * @param locales - public copy embedded beside the entry.
 */
export function enterPasswordLogin(locales: typeof passwordLoginLocales): void {
  const form = document.getElementById('password-form') as HTMLFormElement
  const t = locales[document.documentElement.lang === 'zh' ? 'zh' : 'en']
  const username = document.getElementById('username') as HTMLInputElement
  const password = document.getElementById('password') as HTMLInputElement
  const error = document.getElementById('password-error') as HTMLElement
  const submit = document.getElementById('password-submit') as HTMLButtonElement
  ;(document.getElementById('password-title') as HTMLElement).textContent = t.title
  ;(document.getElementById('username-label') as HTMLElement).textContent = t.username
  ;(document.getElementById('password-label') as HTMLElement).textContent = t.password
  submit.textContent = t.submit
  form.addEventListener('input', () => {
    password.removeAttribute('aria-invalid')
    error.textContent = ''
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (submit.disabled) return
    submit.disabled = true
    submit.textContent = t.pending
    error.textContent = ''
    void fetch(form.action, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: username.value.trim(), password: password.value }),
    }).then((response) => {
      switch (response.status) {
        case 200:
          location.replace('./')
          return
        case 401:
          error.textContent = t.refused
          password.setAttribute('aria-invalid', 'true')
          password.select()
          return
        case 429:
          error.textContent = t.slowDown.replace('{seconds}', response.headers.get('retry-after') ?? '60')
          return
        default:
          error.textContent = t.failed
      }
    }).catch(() => {
      error.textContent = t.failed
    }).finally(() => {
      submit.disabled = false
      submit.textContent = t.submit
    })
  })
}
