---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-02-literacy-check-events

English | [中文](2026-12-02-literacy-check-events.zh.md)

## Summary

Adds two log-only lesson review events owned by @morancode/literacy, literacy/judge-request and literacy/judge-verdict, and the message source literacy-judge used only inside literacy/judge-request.messages.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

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
## Compatibility

New writers append these events only to student test Sessions that the lesson review opens or that a teacher flags; other Sessions are unchanged. The literacy-judge source widens the message source union, but writers never put it on user/message, developer/message, agent/inbox/spliced, or session/title-llm-request; it appears only inside literacy/judge-request, so no event an older reader accepts carries it. Older readers reject the two new event types through KNOWN_SESSION_EVENT_TYPES, which is the safe refusal for a test Session. New readers do not fold either event into any projection, and neither reaches a conversation model request.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/moran/literacy/tests/check-units.spec.ts packages/moran/literacy/tests/check-composition.spec.ts: all tests passed.

<a id="dev-note"></a>
## Dev Note

None.
