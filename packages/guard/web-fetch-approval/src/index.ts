/**
 * Approval guard for `web_fetch`. A fetched URL is data leaving the machine:
 * a prompt-injected model can put conversation content into a query string.
 * While the guard is enabled, a fetch to a host outside the allow-list asks
 * the person first, in the tool registry's `tools/pre-execute` waterfall, so
 * PTC and subagent calls pass through it too.
 *
 * Function plugin (named exports, no default export). It mounts once on the
 * Host and gates the `web_fetch` of every Agent, whichever preset provides it.
 *
 * @module @deepseek-ai/dsh-web-fetch-approval
 */

import type { Context, Volatile } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { PreToolDecision } from '@deepseek-ai/dsh-tools'
import { assertAllowedHosts, hostAllowed } from './allowed-hosts.ts'
// Side-effect type import: declaration-merges the optional `ctx.sandboxPolicy`.
import type {} from '@deepseek-ai/dsh-sandbox-policy'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'web-fetch-approval'

/** Services required by this plugin. */
export const inject = ['tools']

/** Whether fetches are gated, and the hosts that never ask. */
export interface Config {
  /** Ask before fetching a host outside `allowedHosts`; read at every call. */
  enabled: Volatile<boolean>
  /** Hosts `web_fetch` reaches without asking: exact names, or `*.` and a domain for its subdomains. */
  allowedHosts: string[]
}

export const Config = z.object({
  enabled: z.boolean().default(true).volatile(),
  allowedHosts: z.array(String).default([]),
})

/**
 * Gate every `web_fetch` call. A call that already fails validation, a call the
 * step did not admit (it fails as `UNKNOWN_TOOL`), an allowed host, and a
 * disabled guard run as before; a Session with full access runs
 * without asking, as the person chose; any other call asks with the exact URL.
 * A later listener's refusal is never relaxed.
 * @param ctx - plugin context; the listener lives as long as it.
 * @param config - the live switch and the hosts fetched without asking.
 * @throws when an allow-list entry is malformed.
 */
export function apply(ctx: Context, config: Config): void {
  assertAllowedHosts(config.allowedHosts)
  ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => {
    if (exec.name !== 'web_fetch' || !config.enabled.get()) return next()
    if (exec.definition === undefined) return next()
    const url = String((exec.arguments as { url?: unknown } | null)?.url)
    let host: string | undefined
    try {
      host = new URL(url).hostname.toLowerCase()
    } catch (_error) {
      // An unparsable URL is refused by the fetch itself, so it needs no approval.
      host = undefined
    }
    const downstream = await next()
    if (host === undefined || hostAllowed(host, config.allowedHosts) || downstream.kind !== 'allow') return downstream
    const session = exec.agent?.session
    if (session !== undefined && ctx.get('sandboxPolicy')?.resolve({ session }).mode === 'danger-full-access') return downstream
    return {
      kind: 'ask',
      reason: `web_fetch of ${url} requires approval: ${host} is not on the fetch allow-list`,
      displayReason: { en: `Allow fetching ${url}?`, zh: `允许获取 ${url} 吗？` },
    }
  })
}
