---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-02-literacy-check-events

[English](2026-12-02-literacy-check-events.md) | 中文

## 概述

新增两个由 @morancode/literacy 拥有、仅写入日志的课程检查事件 literacy/judge-request 与 literacy/judge-verdict，以及只出现在 literacy/judge-request.messages 中的消息来源 literacy-judge。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-02-literacy-check-events
baseline: false
changes:
  - root: "event:agent/inbox/spliced"
    previous: "2026-10-27-retry-control-input"
    after: "4c66cfa7909f87a02ba226aab4577093172c20ea3cdd3eefa9986da2d7ccc3a0"
    decision: same-version
  - root: "event:developer/message"
    previous: "2026-10-27-retry-control-input"
    after: "c24a77afac043626c3817a9faecdbe74cec868b98fcf321b8885918ef913214b"
    decision: same-version
  - root: "event:literacy/judge-request"
    previous: null
    after: "adcc1dc5107bdc5e2323abfacd46ff3b02cd0048abf82652575109884d725f67"
    decision: same-version
  - root: "event:literacy/judge-verdict"
    previous: null
    after: "281c085bcec44ea23a61dd4d18cdd856a5687ca13ca02996d74d2545f976c246"
    decision: same-version
  - root: "event:session/title-llm-request"
    previous: "2026-10-27-retry-control-input"
    after: "c246a9c700b4393dfb475a8be71690bc0134b04db6bd41cba2e95dc61382f363"
    decision: same-version
  - root: "event:user/message"
    previous: "2026-10-27-retry-control-input"
    after: "e7dd39e032c9b94573fe97ae9fb587538c9b57bb027dc67c70242ba3960f8a02"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

新写入方只在课程检查打开的、或教师标记回答的学生测试 Session 中追加这些事件；其他 Session 不变。literacy-judge 来源扩大了消息来源联合类型，但写入方从不把它放在 user/message、developer/message、agent/inbox/spliced 或 session/title-llm-request 上；它只出现在 literacy/judge-request 内，因此旧读取方接受的事件都不会带有它。旧读取方通过 KNOWN_SESSION_EVENT_TYPES 拒绝这两个新事件类型，这对测试 Session 是安全的拒绝。新读取方不会把这两个事件折叠进任何投影，它们也不会进入对话模型请求。

<a id="verification"></a>
## 验证

pnpm exec vitest run packages/moran/literacy/tests/check-units.spec.ts packages/moran/literacy/tests/check-composition.spec.ts：全部测试通过。

<a id="dev-note"></a>
## 开发备注

无。
