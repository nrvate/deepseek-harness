---
description: "在通用设置中开关凭证保护、网页获取审批和密钥脱敏。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-settings-security

[English](README.md) | 中文

## 概述

**设置 → 通用 → 安全**为 Host 提供的每项保护显示一个开关：**保护凭证文件**、**获取网页前先询问**和**隐藏工具结果中的密钥**。三项默认全部开启。修改立即保存，并从下一条命令、下一次获取或下一个工具结果起生效，无需重启。只读客户端可以看到开关，但无法修改。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与暂缓事项](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

Web bundle 挂载本配套插件。每个开关修改拥有该保护的插件的一个字段：

| 开关 | Host 设置 |
|---|---|
| 保护凭证文件 | [sandbox-policy](../../sandbox/sandbox-policy/README.zh.md) 的 `protectedPathsEnabled` |
| 获取网页前先询问 | [web-fetch-approval](../../guard/web-fetch-approval/README.zh.md) 的 `enabled` |
| 隐藏工具结果中的密钥 | [secret-redaction](../../guard/secret-redaction/README.zh.md) 的 `enabled` |

凭证文件受保护时，需要受保护登录信息的沙箱工具（例如 GitHub CLI）会失败。关闭该开关会保留沙箱的其余部分，这与以完全访问权限运行会话不同。保存失败时保留已接受的值，并显示关闭设置后仍可见的提示。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

配套插件注册一个 `settings.general.group` 条目，该条目声明 `settings.general.group.security.item`，并为每个已提供的命名空间在其中注册一行；Host 不提供任何一个命名空间时，该分组不存在。各行共享一个待完成写入状态，因此同一时间只有一次写入，并由 `shell.overlay` 提示报告结果。共享配置表单负责持久化和重连同步。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [设置表单](../ui-settings/README.zh.md)——Host 已接受的值与有序写入。
- [通用设置](../ui-settings-general/README.zh.md)——分组、标题与行分隔线。

<a id="model-experience"></a>
## 模型体验

通过拥有各项保护的 Host 插件间接影响；本浏览器包不贡献模型可见内容。

#### KV Cache 影响

无；这些开关不改变请求前缀。

## 已知限制与暂缓事项

<a id="known-limitations-and-deferred-work"></a>

- **每个开关只能整体开启或关闭**——保护哪些路径、哪些主机免于询问属于配置字段，而不是开关。
- **运行中的进程保留其策略**——修改**保护凭证文件**之前启动的命令和终端不受影响。

<a id="dev-note"></a>
### 开发备注

无。
