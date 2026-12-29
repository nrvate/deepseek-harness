/** Username and password sign-in settings. */
import { useCallback, useEffect, useId, useState, type ChangeEvent, type HTMLInputAutoCompleteAttribute, type SubmitEvent } from 'react'
import { Button, Input, StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { PasswordLoginStatus } from '../types.ts'
import type { PasswordFace } from './password-controller.ts'
import type {} from './password-locales.ts'
import css from './PasswordSection.module.css'
import panel from './RemoteConnectionSection.module.css'

type Props = InjectFace<PasswordFace> & PropsLocale<'remotePassword'>

/**
 * Show whether password sign-in is on and let the owner set, change, or remove it.
 * @param props - password state, owner actions, and localized copy.
 * @returns the settings card, a loading indicator, or a read error with Retry.
 */
export function PasswordSection(props: Props) {
  const { t, usePasswordLogin, loadPassword } = props
  const title = useId()
  const status = usePasswordLogin(state => state.status)
  const loadFailed = usePasswordLogin(state => state.loadFailed)
  useEffect(loadPassword, [loadPassword])
  return <section className={panel.section} aria-labelledby={title}>
    <div className={panel.card}>
      <div className={panel.header}>
        <h3 id={title} className={panel.methodTitle}>{t('title')}</h3>
        <p className={panel.description}>{t('description')}</p>
      </div>
      {status !== null && <PasswordForm key={status.username} {...props} status={status} />}
      {status === null && !loadFailed && <div className={panel.progress} role="status" aria-label={t('loading')}>
        <StateDot state="ongoing" size={16} />
      </div>}
      {status === null && loadFailed && <div className={panel.actions}>
        <p className={panel.description} role="alert">{t('loadFailed')}</p>
        <Button size="sm" variant="outline" onClick={loadPassword}>{t('retry')}</Button>
      </div>}
    </div>
  </section>
}

function PasswordForm({ t, status, usePasswordLogin, savePassword, removePassword, dismissPasswordNotice }: Props & {
  readonly status: PasswordLoginStatus
}) {
  const busy = usePasswordLogin(state => state.busy)
  const configured = status.username !== null
  const [username, setUsername] = useState(status.username ?? '')
  const [password, setPassword] = useState('')
  const [repeated, setRepeated] = useState('')
  const [current, setCurrent] = useState('')
  const confirmation = status.currentPasswordRequired ? current : null
  const mismatch = repeated.length > 0 && repeated !== password
  const missingCurrent = confirmation === ''
  const ready = username.trim().length > 0 && password.length >= status.minLength && repeated === password && !missingCurrent
  const clear = useCallback(() => {
    setPassword('')
    setRepeated('')
    setCurrent('')
  }, [])
  const submit = useCallback((event: SubmitEvent) => {
    event.preventDefault()
    if (!ready) return
    void savePassword(username.trim(), password, confirmation).then((saved) => { if (saved) clear() })
  }, [ready, savePassword, username, password, confirmation, clear])
  const remove = useCallback(() => {
    void removePassword(confirmation).then((removed) => { if (removed) clear() })
  }, [removePassword, confirmation, clear])

  return <form className={css.form} onSubmit={submit} onInput={dismissPasswordNotice}>
    {configured && <p className={panel.description}>{t('on', { username: status.username })}</p>}
    <Field label={t('username')} autoComplete="username" value={username} disabled={busy} onChange={setUsername} />
    {status.currentPasswordRequired && <Field secret label={t('current')} autoComplete="current-password"
      value={current} disabled={busy} onChange={setCurrent} />}
    <Field secret label={t('new')} autoComplete="new-password" value={password} disabled={busy} onChange={setPassword}
      hint={t('minLength', { count: String(status.minLength) })} />
    <Field secret label={t('repeat')} autoComplete="new-password" value={repeated} disabled={busy} onChange={setRepeated}
      error={mismatch ? t('mismatch') : undefined} />
    <Notice t={t} usePasswordLogin={usePasswordLogin} />
    <div className={panel.cardActions}>
      {configured && <Button size="sm" variant="outline" disabled={busy || missingCurrent} onClick={remove}>{t('remove')}</Button>}
      <Button size="sm" variant="primary" type="submit" disabled={busy || !ready} aria-busy={busy || undefined}>
        {t(configured ? 'change' : 'enable')}
      </Button>
    </div>
  </form>
}

function Notice({ t, usePasswordLogin }: Pick<Props, 't' | 'usePasswordLogin'>) {
  const notice = usePasswordLogin(state => state.notice)
  if (notice === null) return null
  const succeeded = notice === 'saved' || notice === 'removed'
  return <p className={succeeded ? panel.description : panel.error} role={succeeded ? 'status' : 'alert'}>{t(`notice.${notice}`)}</p>
}

function Field({ label, value, secret, autoComplete, disabled, hint, error, onChange }: {
  readonly label: string
  readonly value: string
  readonly secret?: boolean
  readonly autoComplete: HTMLInputAutoCompleteAttribute
  readonly disabled: boolean
  readonly hint?: string
  readonly error?: string | undefined
  readonly onChange: (value: string) => void
}) {
  const id = useId()
  const message = error ?? hint
  const edit = useCallback((event: ChangeEvent<HTMLInputElement>) => { onChange(event.target.value) }, [onChange])
  return <div className={css.field}>
    <label className={css.label} htmlFor={id}>{label}</label>
    <Input id={id} type={secret ? 'password' : 'text'} autoComplete={autoComplete} autoCapitalize="off" spellCheck={false}
      value={value} disabled={disabled} aria-invalid={error !== undefined || undefined}
      aria-describedby={message === undefined ? undefined : `${id}-message`}
      onChange={edit} />
    {message !== undefined && <p id={`${id}-message`} className={css.message} data-error={error !== undefined || undefined}>{message}</p>}
  </div>
}
