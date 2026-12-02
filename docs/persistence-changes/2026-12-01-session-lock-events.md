---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-01-session-lock-events

English | [中文](2026-12-01-session-lock-events.zh.md)

## Summary

Adds three log-only lock events: sandbox/ceiling, model/lock, and agent-preset/lock.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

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
## Compatibility

New writers append these events only when a caller sets a lock; Sessions without locks are unchanged. Older readers reject an unknown event type through KNOWN_SESSION_EVENT_TYPES instead of replaying a locked Session without its limits, which is the safe refusal. New readers fold each event with a last-wins projection whose null payload lifts the lock, so existing logs keep their previous behavior.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/sandbox packages/interaction/permission-presets packages/preset/agent-preset-registry packages/core/agent packages/api/session-controller packages/shell/tool-bash packages/shell/tool-pwsh packages/fs/tool-fs: all tests passed.

<a id="dev-note"></a>
## Dev Note

None.
