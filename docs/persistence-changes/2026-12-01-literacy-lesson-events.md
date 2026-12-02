---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-01-literacy-lesson-events

English | [中文](2026-12-01-literacy-lesson-events.zh.md)

## Summary

Adds seven log-only lesson events owned by @morancode/literacy: literacy/lesson-bound, literacy/activity, literacy/stage, literacy/card, literacy/alert, literacy/hint, and literacy/class-control.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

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
## Compatibility

New writers append these events only in Sessions opened by the lesson runtime; other Sessions are unchanged. Older readers reject an unknown event type through KNOWN_SESSION_EVENT_TYPES instead of replaying a lesson Session without its lesson binding, which is the safe refusal. New readers fold the events into the literacyLesson projection, which stays null until literacy/lesson-bound and ignores a second binding, so a conversation keeps the lesson version it started with.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/moran/literacy/tests/runtime.spec.ts packages/moran/literacy/tests/runtime-units.spec.ts packages/moran/literacy/tests/runtime-composition.spec.ts: all tests passed.

<a id="dev-note"></a>
## Dev Note

None.
