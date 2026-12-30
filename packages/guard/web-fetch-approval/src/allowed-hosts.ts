/** Allow-list entries for `web_fetch` hosts: validation at load and matching per call. */

/**
 * Whether a host is on the allow-list. An entry is an exact host name, or
 * `*.` followed by a domain, which matches every subdomain but not the domain itself.
 * @param host - the URL's host name, lower case.
 * @param allowed - the configured entries.
 * @returns true when an entry matches.
 */
export function hostAllowed(host: string, allowed: readonly string[]): boolean {
  return allowed.some((entry) => {
    const pattern = entry.trim().toLowerCase()
    return pattern.startsWith('*.') ? host.endsWith(pattern.slice(1)) : host === pattern
  })
}

/**
 * Validate the configured allow-list entries.
 * @param allowed - the configured entries.
 * @throws when an entry is empty, holds a scheme, path, or port, or uses `*` other than as a leading `*.`.
 */
export function assertAllowedHosts(allowed: readonly string[]): void {
  for (const entry of allowed) {
    if (!/^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*$/i.test(entry.trim())) {
      throw /* plain-error: configuration rejected at load */ new Error(`web-fetch-approval: allowedHosts entry "${entry}" must be a host name or "*." followed by a domain`)
    }
  }
}
