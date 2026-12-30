---
description: "网页获取 guard：在 web_fetch 访问允许列表之外的主机前先询问用户。"
kind: "package-reference"
---

# @deepseek-ai/dsh-web-fetch-approval

[English](README.md) | 中文

## 概述

`dsh-web-fetch-approval` 在 `web_fetch` 把 URL 发出本机之前先询问。受提示词注入的模型可以把对话内容放进查询字符串，因此提示会显示完整 URL。允许列表中的主机，以及以完全访问权限运行的会话，不询问直接获取。基础组合包在 Host 上挂载一次该 guard，覆盖每个 Agent 预设的 `web_fetch`。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用本包

| 配置键 | 默认值 | 含义 |
|---|---|---|
| `enabled` | `true` | 获取 `allowedHosts` 之外的主机前先询问。修改从下一次调用起生效，无需重新加载；**设置 → 通用 → 安全**中的**获取网页前先询问**修改此项 |
| `allowedHosts` | `[]` | 不询问即可获取的主机：精确名称，或以 `*.` 加域名表示其子域名（不含该域名本身）。空条目或带有协议、路径、端口的条目在加载时失败 |

没有审批渠道的调用方（例如无人值守的 headless 运行）会被拒绝。请设置 `enabled: false`，或列出它需要的主机。

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

| 文件 | 作用 |
|---|---|
| [`src/index.ts`](src/index.ts) | 配置，以及 `tools/pre-execute` 监听器 |
| [`src/allowed-hosts.ts`](src/allowed-hosts.ts) | 允许列表的校验与匹配 |

监听器先运行 waterfall 的其余部分，仅当结果为 `allow` 时才询问，因此钩子或其他策略的拒绝保持有效。PTC 调用和子 agent 调用经过同一个 waterfall。无法解析的 URL 交给获取本身处理并被拒绝。

不发布运行时不变量伴随模块：监听器在两次调用之间不保存任何状态。

</details>

<a id="model-experience"></a>
## 模型体验

### 被拒绝的获取

#### 模型看到什么

用户拒绝的获取，或没有审批渠道的获取，会返回审批流水线的错误结果：`the user rejected tool "web_fetch"`，或 `tool "web_fetch" requires approval, but no approval channel is available`。URL 显示在用户看到的提示中，而不在这些结果中。获批的获取返回正常结果。本包不增加提示词文本，也不增加工具。

#### Token 影响

一次拒绝只产生一条简短的错误结果；获批的获取开销与没有该 guard 时相同。

#### KV Cache 影响

无：该 guard 不改变请求前缀。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- **只管控 `web_fetch`** — shell 命令访问网络时不会出现此提示。
- **一次审批只覆盖一次调用** — 只有通过 `allowedHosts` 才能让主机免于询问。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>
