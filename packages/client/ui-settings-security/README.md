---
description: "Turn credential protection, web fetch approval, and secret redaction on or off from General settings."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-settings-security

English | [中文](README.zh.md)

## Summary

**Settings → General → Security** holds a switch for each protection the Host serves: **Protect credential files**, **Ask before fetching web pages**, and **Hide secrets in tool results**. All three are on by default. A change saves immediately and applies to the next command, fetch, or tool result without a restart. Read-only clients see the switches but cannot change them.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The Web bundle mounts this companion. Each switch edits one field of the plugin that owns the protection:

| Switch | Host setting |
|---|---|
| Protect credential files | `protectedPathsEnabled` of [sandbox-policy](../../sandbox/sandbox-policy/README.md) |
| Ask before fetching web pages | `enabled` of [web-fetch-approval](../../guard/web-fetch-approval/README.md) |
| Hide secrets in tool results | `enabled` of [secret-redaction](../../guard/secret-redaction/README.md) |

A sandboxed tool that needs a protected login, such as the GitHub CLI, fails while credential files are protected. Turning that switch off keeps the rest of the sandbox, unlike running the Session with full access. A save failure keeps the accepted value and shows a toast that survives closing Settings.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation details — click to expand</summary>

The companion registers a `settings.general.group` entry that declares `settings.general.group.security.item`, and one row in it per served namespace; the group is absent while the Host serves none of them. The rows share one pending-write state, so one write runs at a time, and a `shell.overlay` toast reports its outcome. The shared configuration forms own persistence and reconnect synchronization.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Settings forms](../ui-settings/README.md) — accepted Host values and ordered writes.
- [General settings](../ui-settings-general/README.md) — groups, headings, and row dividers.

<a id="model-experience"></a>
## Model Experience

Indirectly, through the Host plugins that own each protection; this browser package contributes no model-visible content.

#### KV Cache effect

None; the switches change no request prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Protection is all or nothing per switch** — which paths are protected and which hosts never ask are configuration fields, not switches.
- **Running processes keep their policy** — commands and terminals started before a change to **Protect credential files** are unaffected.

<a id="dev-note"></a>
### Dev Note

None.
