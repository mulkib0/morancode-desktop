---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-02-literacy-alert-and-control-ids

English | [中文](2026-12-02-literacy-alert-and-control-ids.zh.md)

## Summary

Adds the literacy/answer-demand event, which counts answer-only demands per lesson activity so alert counters survive a restart, and the optional controlId field on literacy/hint and literacy/class-control, which identifies the class-service instruction that produced the event so a repeated instruction is applied once.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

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
## Compatibility

All changes are additive. literacy/answer-demand is a new root that only lesson Sessions opened by @morancode/literacy write; it is neither model-visible nor relayed. controlId is optional: existing records without it remain valid and are treated as instructions without an id. An older reader that does not know literacy/answer-demand refuses the lesson Session as an unknown event type, which is a safe refusal rather than misinterpretation.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/moran/literacy (runtime.spec.ts alert counts across a restart, same instruction twice; runtime-units.spec.ts projections; bridge-units.spec.ts controlIds): all passed.

<a id="dev-note"></a>
## Dev Note

None.
