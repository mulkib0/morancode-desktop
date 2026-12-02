# Agent Note: AI 리터러시 수업은 파일 묶음이고 잠금은 소유 서비스의 세션 사건이다

Status: implemented

English | [中文](2026-12-02-ai-literacy-lesson-plugin.zh.md)

## Problem

선생님이 만든 AI 리터러시 수업을 학생 컴퓨터의 MoRanCode Desktop에서 돌려야 한다. 수업은 모델이 볼 지침 · 단계 · 활동과 함께, 학생 대화에서 쓸 수 있는 도구 · 샌드박스 상한 · 모델 · 입력 시점을 제한한다. 세 가지를 정해야 했다: 학생 컴퓨터로 무엇을 보내는가, 수업이 정한 제한을 어디서 집행하는가, moran.school 반과 어떻게 잇는가. 학생 컴퓨터로 남이 쓴 코드를 보내면 학교가 검토할 수 없고, 지침 문장으로 부탁한 제한은 모델이 어길 수 있으며, 서버에 묶인 구현은 서버 없이 시험할 수 없다.

## Decision

### 수업은 파일 묶음, 읽는 코드는 공식 호스트 플러그인 하나

학생 컴퓨터로는 수업 파일 묶음(YAML · Markdown · HTML)만 보낸다. 그것을 읽고 수업 대화를 여는 코드는 공식 호스트 플러그인 [`@morancode/literacy`](../../../../packages/moran/literacy/README.md) 하나다. 수업마다 숨은 프리셋(`PresetDefinition.hidden`)을 만들고, 수업 대화는 시작할 때 버전 고정 사본에 묶여 끝날 때까지 그 버전이다. 모델이 보는 수업 글은 모두 세션 사건(`literacy/lesson-bound` 등)과 프리셋 · runtime context로 남는다.

### 잠금은 소유 서비스의 세션 사건

수업의 제한은 지침 문장이 아니라 그 능력을 가진 서비스가 집행한다. 샌드박스 상한은 `ctx.sandboxPolicy.setCeiling`(사건 `sandbox/ceiling`), 모델은 `agent.model.lock`(`model/lock`), 프리셋은 `ctx.agentPresets.lock`(`agent-preset/lock`)이 남기고 각 서비스가 자기 projection으로 읽는다. 처음 권한 적용이 상한을 넘으면 상한으로 줄이고, 사용자 조작과 권한 올리기 승인은 거부한다. 입력 시점은 세션 컨트롤러의 프롬프트 입장 정책(`registerPromptAdmission`, 거부 `session/prompt-refused`)이 막는다. literacy는 세션을 만든 직후 첫 턴 전에 이 함수들을 부르고 근거를 `literacy/lesson-bound`에 남긴다. 기록은 [잠금 사건 영속 기록](../../../../docs/persistence-changes/2026-12-01-session-lock-events.md)에 있다.

### 반 서비스: 정의 하나, 제공자 둘

반 서비스 `literacyClassroom`은 literacy 안의 추상 정의(`src/classroom`)이고, 런타임 다리 · 배포 · 내기 · 실시간 보기가 소비자다. 제공자는 moran.school HTTP 제공자 [`@morancode/literacy-moran-school`](../../../../packages/moran/literacy-moran-school/README.md)와 한 컴퓨터 안 파일 기반 제공자 [`@morancode/literacy-local`](../../../../packages/moran/literacy-local/README.md) 둘이다. 두 제공자는 같은 계약 시험 표를 통과한다.

## Alternatives considered

**수업마다 코드 플러그인을 배포한다.** 선생님이 쓴 코드가 학생 컴퓨터에서 돌게 되어 학교 검토와 서명 경계가 무너지고, 수업 형식을 바꿀 때 모든 수업을 다시 빌드해야 한다.

**제한을 지침 문장이나 프리셋 목록 거르기로 둔다.** 모델이나 다른 호출자가 우회할 수 있다. 막는 일은 실행하는 서비스가 해야 한다.

**잠금을 함수 정책(콜백 등록)으로 둔다.** 되살린 세션에서 정책이 다시 등록되기 전의 틈이 생기고, Client가 잠금 상태를 읽을 길이 없다. 세션 사건이면 재개 · 압축 · 자식 세션이 같은 기록을 읽는다.

**literacy가 moran.school HTTP를 직접 부른다.** 서버 없이 선생님 → 학생 흐름을 끝까지 시험할 수 없고, keyless 스냅숏도 만들 수 없다.

## Consequences

학교는 파일만 검토하면 되고, 수업 형식은 플러그인 하나의 버전으로 바뀐다. 잠금 사건 세 종류와 입장 정책은 코어의 새 확장점이라 다른 기능도 쓸 수 있다. 대신 서브에이전트는 잠금을 물려받지 않고(각 README의 Known Limitations), 수업 형식으로 표현할 수 없는 동작은 플러그인 개정이 필요하다. 반 서비스 계약을 바꾸면 두 제공자를 함께 고쳐야 한다.
