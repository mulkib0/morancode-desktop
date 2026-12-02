/**
 * 리터러시 Remote 실패 코드(`RemoteErrorDetailsMap`). Host 서비스가 던지고 Client 화면이 코드로 문구를 고른다.
 * 두 컴파일러 얼굴이 함께 읽으므로 타입만 둔다.
 * @module @morancode/literacy/remote-errors
 */

import type {} from '@deepseek-ai/dsh-typert-protocol'
import type { LessonDiagnostic } from './bundle/model.ts'
import type { ClassroomCopy, ClassroomErrorCode } from './classroom/model.ts'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** 사본 내용이 받을 때 대조한 digest 또는 같은 버전의 고정 사본과 다르다. */
    'literacy/lesson-digest-mismatch': { readonly lessonId: string; readonly expected: string; readonly actual: string }
    /** 수업 파일에 오류 진단이 있다: 대화를 열 수 없거나, 고친 묶음을 파일로 쓰면 오류 진단이 생겨 파일을 그대로 둔다. */
    'literacy/lesson-invalid': { readonly lessonId: string; readonly diagnostics: readonly LessonDiagnostic[] }
    /** 수업이 고른 모델이 학교가 고른 목록 밖이다. */
    'literacy/model-not-allowed': { readonly model: string; readonly allowed: readonly string[] }
    /** 세션을 열거나 되살릴 수 없다. */
    'literacy/session-unavailable': { readonly sessionId: string; readonly reason: string }
    /** 수업 대화가 아닌 세션이다. */
    'literacy/not-lesson-session': { readonly sessionId: string }
    /** 수업에 없는 활동이다(번호 또는 반 서비스의 활동 id). */
    'literacy/activity-unknown': { readonly activity: number | string; readonly count: number }
    /** 수업에 없는 단계 번호다. */
    'literacy/stage-unknown': { readonly stage: number; readonly count: number }
    /** 활동 종류에 맞지 않는 카드다. */
    'literacy/card-kind-mismatch': { readonly activity: number; readonly activityKind: string; readonly card: string }
    /** 카드 · 반 전체 적용 값의 꼴이 틀렸다. */
    'literacy/value-invalid': { readonly issues: readonly string[] }
    /** 수업이 도움 요청 알림을 껐다. */
    'literacy/help-disabled': { readonly sessionId: string }
    /** 수업 루트에 그 이름의 수업 폴더가 없다. */
    'literacy/lesson-not-found': { readonly lessonId: string }
    /** 수업 id가 폴더 이름 한 토막이 아니다(경로 구분자, `.`으로 시작). */
    'literacy/lesson-id-invalid': { readonly lessonId: string }
    /** 수업 이름으로 폴더 이름을 만들 수 없다(비었거나 쓸 수 있는 글자가 없다). */
    'literacy/lesson-name-invalid': { readonly name: string }
    /** 같은 이름의 수업 폴더가 이미 있다. */
    'literacy/lesson-exists': { readonly lessonId: string }
    /** 만든이 표시가 비었다. */
    'literacy/lesson-author-missing': Record<string, never>
    /** 이 틀은 아직 쓸 수 없다(다른 선생님 수업 고쳐 쓰기는 나눈 수업 목록이 필요하다). */
    'literacy/template-unavailable': { readonly template: string }
    /** 판이 읽은 뒤 수업 파일이 바뀌었다. 새로 읽고 다시 고친다. */
    'literacy/lesson-changed': { readonly lessonId: string }
    /** 이 실행에 세션 · 작업 공간 · 프리셋 서비스가 없어 수업 제작 대화를 열 수 없다. */
    'literacy/authoring-unavailable': { readonly missing: readonly string[] }
    /** 학생 계정은 수업 묶음을 만들거나 고칠 수 없다. */
    'literacy/teacher-only': { readonly role: string }
    /** 학생으로 시험하는 대화가 아니다. */
    'literacy/not-test-session': { readonly sessionId: string }
    /** 그 세션에 짚은 AI 답이 없다. */
    'literacy/answer-not-found': { readonly sessionId: string; readonly messageId: string }
    /** 반 서비스 실패. `code`로 가르고, 화면 언어에 맞는 `copy`를 보인다. */
    'literacy/classroom': {
      readonly code: ClassroomErrorCode
      readonly status: number | null
      readonly path: string | null
      readonly copy: ClassroomCopy
    }
    /** 수업 대화를 열 수 없다(`reason`: `class-bridge` 다리 · 런타임이 올라 있지 않음). */
    'literacy/receive-unavailable': { readonly reason: 'class-bridge' }
    /** 배포 관문이 막았다. 배포 창은 `prepareDeploy`의 `block`으로 사유를 보인다. */
    'literacy/deploy-blocked': { readonly lessonId: string; readonly errors: number; readonly warnings: number }
    /** 배포 요청 값이 틀렸다(`field`: `opensAt` · `changes`). */
    'literacy/deploy-request-invalid': { readonly field: string; readonly value: string }
    /** 서버가 정한 버전 이름이 찍어 올린 이름과 다르다. 그 버전은 배포하지 않았다. */
    'literacy/deploy-version-mismatch': { readonly lessonId: string; readonly stamped: string; readonly published: string }
    /** 다시 배포할 것이 없다: 서버에 올린 버전(`reason: 'not-published'`)이나 닫히지 않은 배포(`'no-deployment'`)가 없다. */
    'literacy/redeploy-unavailable': { readonly lessonId: string; readonly reason: 'not-published' | 'no-deployment' }
    /** 나눌 버전이 없다: 이 수업을 아직 반에 배포(서버에 올림)하지 않았다. */
    'literacy/share-unavailable': { readonly lessonId: string }
  }
}

export {}
