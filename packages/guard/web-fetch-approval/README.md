---
description: "Web-fetch guard that asks the person before web_fetch reaches a host outside the allow-list."
kind: "package-reference"
---

# @deepseek-ai/dsh-web-fetch-approval

English | [中文](README.zh.md)

## Summary

`dsh-web-fetch-approval` asks before `web_fetch` sends a URL off the machine. A prompt-injected model can put conversation content into a query string, so the prompt shows the exact URL. Hosts on the allow-list, and Sessions running with full access, fetch without asking. The base bundle mounts the guard once on the Host, where it covers the `web_fetch` of every Agent preset.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

<a id="use-this-package"></a>
## Use this package

| Key | Default | Meaning |
|---|---|---|
| `enabled` | `true` | Ask before fetching a host outside `allowedHosts`. It applies from the next call without a reload, and **Ask before fetching web pages** in **Settings → General → Security** changes it |
| `allowedHosts` | `[]` | Hosts fetched without asking: exact names, or `*.` and a domain for its subdomains but not the domain itself. An entry that is empty or carries a scheme, path, or port fails at load |

A caller with no approval channel, such as an unattended headless run, is refused. Set `enabled: false` or list the hosts it needs.

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Config and the `tools/pre-execute` listener |
| [`src/allowed-hosts.ts`](src/allowed-hosts.ts) | Allow-list validation and matching |

The listener runs the rest of the waterfall first and asks only when the result is `allow`, so a refusal from a hook or another policy stands. PTC and subagent calls pass through the same waterfall. An unparsable URL is left to the fetch, which refuses it.

No runtime invariant companion is published: the listener holds no state between calls.

</details>

<a id="model-experience"></a>
## Model Experience

### Refused fetches

#### What the model sees

A fetch the person rejects, or one with no approval channel, returns the approval pipeline's error result: `the user rejected tool "web_fetch"`, or `tool "web_fetch" requires approval, but no approval channel is available`. The URL appears in the prompt the person reads, not in these results. An approved fetch returns its normal result. The package adds no prompt text and no tool.

#### Token effect

A refusal costs one short error result; approved fetches cost the same as without the guard.

#### KV Cache effect

None: the guard changes no request prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Only `web_fetch` is gated** — shell commands reach the network without this prompt.
- **An approval covers one call** — a host becomes prompt-free only through `allowedHosts`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
