---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-01-session-lock-events

[English](2026-12-01-session-lock-events.md) | 中文

## 概述

新增三个仅记录于日志的锁定事件：sandbox/ceiling、model/lock 与 agent-preset/lock。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-01-session-lock-events
baseline: false
changes:
  - root: "event:agent-preset/lock"
    previous: null
    after: "af0210790078075b6138c799bb574ce684a825b281d8ab811f7a31eef5f07f4b"
    decision: same-version
  - root: "event:model/lock"
    previous: null
    after: "de12d5afdd6d9f5ab5d5b67f301687eaf97b17ba50dcbb4d851c7d6275f8d036"
    decision: same-version
  - root: "event:sandbox/ceiling"
    previous: null
    after: "895d02c769c54a6d3b5fee1936a931901fe47d1c32f211efadcbbf72ed908a1d"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

新写入方仅在调用方设置锁定时追加这些事件；没有锁定的 Session 不受影响。旧读取方通过 KNOWN_SESSION_EVENT_TYPES 拒绝未知事件类型，而不是在缺少限制的情况下回放已锁定的 Session，这是安全的拒绝。新读取方以最后一条为准的投影折叠每个事件，null 负载解除锁定，因此已有日志保持原有行为。

<a id="verification"></a>
## 验证

pnpm exec vitest run packages/sandbox packages/interaction/permission-presets packages/preset/agent-preset-registry packages/core/agent packages/api/session-controller packages/shell/tool-bash packages/shell/tool-pwsh packages/fs/tool-fs：全部测试通过。

<a id="dev-note"></a>
## 开发备注

无。
