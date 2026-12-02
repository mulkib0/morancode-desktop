---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-02-literacy-alert-and-control-ids

[English](2026-12-02-literacy-alert-and-control-ids.md) | 中文

## 概述

新增 literacy/answer-demand 事件，按课程活动统计只要答案的请求，使提醒计数在重启后保留；并为 literacy/hint 和 literacy/class-control 新增可选字段 controlId，标识产生该事件的班级服务指令，使重复指令只应用一次。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-02-literacy-alert-and-control-ids
baseline: false
changes:
  - root: "event:literacy/answer-demand"
    previous: null
    after: "8672fb8ac122a6c14e97f43e9c9a8d62dd420efffbc568d675aeb68a66ae72ef"
    decision: same-version
  - root: "event:literacy/class-control"
    previous: "2026-12-01-literacy-lesson-events"
    after: "3e8b9f84d92dca72e8e2a35d8359ec10553602eb9984f3a26d6262c0d668ddfb"
    decision: same-version
  - root: "event:literacy/hint"
    previous: "2026-12-01-literacy-lesson-events"
    after: "af24ec27e676bd52d4e8236bdf1bbb6ba48f8dfbc915a92957fef531bdad6e47"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

所有更改都是新增。literacy/answer-demand 是新的根，只有 @morancode/literacy 打开的课程会话会写入；它对模型不可见，也不会转发。controlId 是可选的：没有它的现有记录仍然有效，并被视为没有 id 的指令。不认识 literacy/answer-demand 的旧读取方会把课程会话当作未知事件类型而拒绝，这是安全的拒绝，不会被误解。

<a id="verification"></a>
## 验证

pnpm exec vitest run packages/moran/literacy（runtime.spec.ts 重启后的提醒计数、同一指令两次；runtime-units.spec.ts 投影；bridge-units.spec.ts controlIds）：全部通过。

<a id="dev-note"></a>
## 开发备注

无。
