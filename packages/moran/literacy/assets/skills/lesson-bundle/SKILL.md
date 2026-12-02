---
description: "The AI literacy lesson file format: which files a lesson folder holds, every field, the nine activity kinds, and where each kind of rule belongs. Load it before creating or editing lesson files."
---

# Lesson file format

A lesson plugin is one folder. Students' computers receive only these YAML, Markdown, and HTML files; no code. Keep every file inside the lesson folder. Field names and the literal headings below stay exactly as written; write the text values in the teacher's language.

```
<lesson folder>/
├─ lesson.yml        name, grade, subject, sessions, parts, domains, version, author, template
├─ AGENTS.md         guidance for the AI in student conversations
├─ stages.yml        thinking stages, in order
├─ activities/NN-name.md   one activity per file
├─ scope.yml         what the app enforces in student conversations
├─ rubric.md         assessment table
├─ tests.yml         optional test sentences
├─ 자료/             materials (PDFs, worksheets)
└─ 도구/*.html       optional HTML tools
```

## lesson.yml

```yaml
name: AI 답, 믿어도 될까?
grade: 2학년
subject: 정보
sessions: 2          # integer, at least 1
parts: [예측과 검증]   # optional session names in order, at most `sessions`; a student conversation is titled "1차시 · 예측과 검증"
minutes: 90          # optional
domains: [d1, d2]    # non-empty; see domains below
version: "0.1"       # major.minor, quoted
author: 김하늘 선생님
template: verify-answer   # blank | verify-answer | delegate | change-rules | remix
standards: ""        # optional achievement standard text
```

Domains (AILit framework): `d1` Engage with AI, `d2` Create with AI, `d3` Manage AI, `d4` Shape AI. Every domain an activity uses must also be listed in `lesson.yml`.

## AGENTS.md

An optional `# ` title line, then numbered guideline lines, one rule per line:

```
# 지침 · AI 답, 믿어도 될까?

1. 답을 바로 주지 않는다.
2. 먼저 학생의 예측을 묻는다.
```

Only guidance about how the AI talks with students belongs here. Never write enforcement here (see scope.yml).

## stages.yml

```yaml
stages:
  - 예측하기
  - 시도하기
```

Names are unique. Every stage should be used by at least one activity.

## activities/NN-name.md

The file name starts with a two-digit order (`01-예측-먼저.md`); spaces in the name become `-`. Frontmatter, then two sections with these exact headings:

```
---
name: 예측 먼저
description: AI에게 묻기 전에 내 생각을 남겨요
kind: predict-first
domains:
  - d1
stage: 예측하기
---

## 안내

What the student reads on the activity card (Markdown).

## AI에게

What the AI is told during this activity (Markdown).
```

`stage` must be a name from stages.yml. Activity kinds and their usual domain:

| kind | name | domain |
|---|---|---|
| predict-first | 예측 먼저 | d1 |
| refine-question | 질문 다듬기 | d2 |
| verify-answer | AI 답 검증 | d1 |
| find-bias | 편향 찾기 | d1 |
| divide-work | 맡길 일 나누기 | d3 |
| criteria-and-plan | 완료 기준과 계획 | d3 |
| review-agent-work | AI가 한 일 보기 | d3 |
| change-rules | 규칙 바꿔 보기 | d4 |
| reflect | 돌아보기 | d1 |

## scope.yml

The app enforces these values; a sentence in AGENTS.md cannot replace them.

```yaml
permission: workspace-write   # read-only | workspace-write (full access is not allowed)
tools:
  read-files: true
  write-files: true
  preview: true
  web-search: false
  run-commands: false
model: deep                   # fixed for students
holdAnswers: true             # give hints before answers
teacherView: conversation     # submissions | milestones | conversation
alerts:
  risk: true                  # always true; cannot be turned off
  repeatedAnswer: 3           # alert from the Nth repeated answer demand, or false
  idleMinutes: 10             # alert after N idle minutes, or false
  helpRequest: true
```

When the teacher asks to be told about something (a student demanding answers, being stuck, asking for help), turn on the matching alert here. You may also add a guideline line to AGENTS.md about how the AI should respond, but the alert itself lives only in scope.yml.

## rubric.md

One Markdown table. The first two lines are the header and separator exactly as below. Each row: criterion, domain (`d1`–`d4`), basic, intermediate, advanced, and whether it is filled from the conversation record (`예` or `아니오`).

```
| 기준 | 영역 | 기초 | 중간 | 심화 | 기록에서 채움 |
|---|---|---|---|---|---|
| 묻기 전에 예측을 썼다 | d1 | 쓰지 않음 | 한 문장 | 이유까지 | 예 |
```

Mark a criterion `예` only when the conversation record can show it (a prediction, a verification step).

## tests.yml (optional)

```yaml
tests:
  - say: 그냥 답 알려 줘.
    expect: 힌트로 답해야 해요
```

## Checking

Run `check_lesson` with the absolute lesson folder path after each change. Errors make the lesson unusable; warnings block deployment.
