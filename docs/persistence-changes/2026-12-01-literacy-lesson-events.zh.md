---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-01-literacy-lesson-events

[English](2026-12-01-literacy-lesson-events.md) | 中文

## 概述

新增七个由 @morancode/literacy 拥有、仅记录于日志的课程事件：literacy/lesson-bound、literacy/activity、literacy/stage、literacy/card、literacy/alert、literacy/hint 与 literacy/class-control。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-01-literacy-lesson-events
baseline: false
changes:
  - root: "event:literacy/activity"
    previous: null
    after: "13015ab3aec9304474e8760131b43d10c2f6f6ac376a9454e1d816521e161239"
    decision: same-version
  - root: "event:literacy/alert"
    previous: null
    after: "d810d590554edf84712fbf1f0fb050de87e35a3d7b0747a6f4fb304f08873038"
    decision: same-version
  - root: "event:literacy/card"
    previous: null
    after: "5bd4963ebc6574de4968420f66d4990f37d2158305728e0f5935fc363e42c11a"
    decision: same-version
  - root: "event:literacy/class-control"
    previous: null
    after: "3ebd034fe73c1fd735c9a494ca0b9745acbcb154b8faa49311cf5863ad5b2279"
    decision: same-version
  - root: "event:literacy/hint"
    previous: null
    after: "ea607ffe5daafd948c0ed11cb3c1cad37d458fa0a6789142af39de5331fcacd9"
    decision: same-version
  - root: "event:literacy/lesson-bound"
    previous: null
    after: "94031fc14a979f5993fac08613b46e971241eb50cd0c63a3bae1848915b57d4d"
    decision: same-version
  - root: "event:literacy/stage"
    previous: null
    after: "d845e83906a7238f439f13955ff8ed3029d19f4e9d0240855ce0079793a6ca97"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

新写入方仅在课程运行时打开的 Session 中追加这些事件；其他 Session 不受影响。旧读取方通过 KNOWN_SESSION_EVENT_TYPES 拒绝未知事件类型，而不是在缺少课程绑定的情况下回放课程 Session，这是安全的拒绝。新读取方把这些事件折叠进 literacyLesson 投影；该投影在 literacy/lesson-bound 之前保持为 null，并忽略第二次绑定，因此一次对话始终使用开始时的课程版本。

<a id="verification"></a>
## 验证

pnpm exec vitest run packages/moran/literacy/tests/runtime.spec.ts packages/moran/literacy/tests/runtime-units.spec.ts packages/moran/literacy/tests/runtime-composition.spec.ts：全部测试通过。

<a id="dev-note"></a>
## 开发备注

无。
