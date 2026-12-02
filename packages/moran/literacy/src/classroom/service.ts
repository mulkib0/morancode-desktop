/**
 * 반 서비스 Service Definition `literacyClassroom`. 반 목록 · 수업 버전 · 반 배포 · 받은 수업 · 수업 대화 · 중계 ·
 * 실시간 보기 · 지시 · 제출 · 검토 · 돌아보기 · 나누기를 한 인터페이스로 묶는다. 제공자는 이 클래스를 이어받아 Loader 행으로
 * 올린다(`@morancode/literacy-moran-school` · `@morancode/literacy-local`). 한 실행에 하나만 올릴 수 있고 둘째는 cordis가 거절한다.
 *
 * 제공자 계약:
 * - 실패는 {@link LiteracyClassroomError}로 던진다. 서버 계약의 `error.code`는 같은 코드로, 데스크톱 쪽 실패는 그 밖의 코드로.
 *   글 · 필드에 토큰 · presigned 주소를 넣지 않는다.
 * - 권한 · 코드 · 버전 · 커서 · 상태 접기는 서버 계약과 같다(`rules.ts`). 같은 계약 테스트 표를 두 제공자가 통과한다.
 * - `publishVersion`은 {@link checkVersionFiles}로 먼저 거른 뒤 올리고 확정까지 한다. `downloadVersion`은 자료의
 *   크기 · sha256을 대조하고 다르면 `download_integrity`로 거절한다.
 *
 * 소비자 계약: 제공자는 선택 서비스라 `ctx.get('literacyClassroom')`로 읽는다. 없으면 조용히 건너뛰지 않고
 * {@link requireClassroom}의 `classroom_unavailable` 실패나 {@link readClassroomAvailability}의 `unavailable`을 받는다.
 * @module @morancode/literacy/classroom/service
 */

import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import { classroomErrorOf, LiteracyClassroomError } from './errors.ts'
import type {
  ClassDeployment,
  ClassLesson,
  ClassLessonId,
  ClassroomAvailability,
  ClassroomProfile,
  ClassSession,
  ClassSessionId,
  ClassShare,
  ClassSubmission,
  ClassSubmissionDetail,
  ClassVersion,
  ClassVersionId,
  ControlRequest,
  ControlResult,
  DeploymentId,
  DeployRequest,
  DeployUpdate,
  ImportResult,
  Inbox,
  InboxItem,
  LiveQuery,
  LiveView,
  ReflectionView,
  ReviewRequest,
  SessionMessages,
  SessionMessagesQuery,
  SessionStartRequest,
  ShareId,
  ShareList,
  ShareQuery,
  ShareRequest,
  SubmissionBundle,
  SubmissionId,
  SyncRequest,
  SyncResult,
  VersionContent,
  VersionPublishRequest,
} from './model.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** AI 리터러시 반 서비스. 제공자 행이 올린다. 선택 서비스라 `ctx.get('literacyClassroom')`로 읽는다. */
    literacyClassroom: LiteracyClassroom
  }
}

/** 반 서비스. 메서드마다 서버 계약 경로 하나(올리기 · 내려받기는 그 흐름 전체)를 맡는다. */
export abstract class LiteracyClassroom extends Service {
  /** 제공자 이름(`moran-school` · `local`). 표시 · 진단용. */
  abstract readonly provider: string

  /** @param ctx - 제공자 플러그인 컨텍스트. */
  constructor(ctx: Context) {
    super(ctx, 'literacyClassroom')
  }

  /**
   * 이 계정의 역할 · 학교 · 반 · 한도.
   * @returns 이 계정의 역할 · 학교 · 반 · 한도(`GET me`).
   */
  abstract profile(): Promise<ClassroomProfile>
  /**
   * 선생님 자기 수업 목록.
   * @returns 선생님 자기 수업, 버전 · 배포 포함(`GET lessons`).
   */
  abstract listLessons(): Promise<ClassLesson[]>
  /**
   * 새 수업을 만든다(`POST lessons`). 부를 때마다 새로 만든다. 같은 수업에 버전을 더할 때는 받은 id를 다시 쓴다.
   * @param title - 수업 이름(1~120자).
   * @returns 새 수업.
   */
  abstract createLesson(title: string): Promise<ClassLesson>
  /**
   * 새 버전을 올리고 확정한다(`POST lessons/:id/versions` → 자료 PUT → `complete`).
   * @param lessonId - 자기 수업.
   * @param request - 바뀐 점 · 요약 · 파일.
   * @returns 확정된 버전.
   */
  abstract publishVersion(lessonId: ClassLessonId, request: VersionPublishRequest): Promise<ClassVersion>
  /**
   * 버전을 내려받는다(`GET versions/:id` → 자료 GET). 자료는 sha256을 대조한 바이트다.
   * @param versionId - 볼 수 있는 버전.
   * @returns 파일.
   */
  abstract downloadVersion(versionId: ClassVersionId): Promise<VersionContent>
  /**
   * 반에 배포한다(`POST deployments`). 수업 코드는 배포마다 하나다.
   * @param request - 버전 · 반 · 여는 때.
   * @returns 배포.
   */
  abstract deploy(request: DeployRequest): Promise<ClassDeployment>
  /**
   * 배포를 바꾼다(`PATCH deployments/:id`): 여는 때, 반, 고쳐서 다시 배포, 닫기.
   * @param deploymentId - 자기 배포.
   * @param update - 바꿀 칸.
   * @returns 바뀐 배포.
   */
  abstract updateDeployment(deploymentId: DeploymentId, update: DeployUpdate): Promise<ClassDeployment>
  /**
   * 학생 받은 수업.
   * @returns 학생 받은 수업(`GET inbox`).
   */
  abstract inbox(): Promise<Inbox>
  /**
   * 수업 코드를 등록한다(`POST inbox/redeem`). 같은 학교 선생님의 배포만 찾는다.
   * @param code - 학생이 넣은 코드(대소문자 · 하이픈 · 공백 무시).
   * @returns 받은 수업 항목.
   */
  abstract redeemCode(code: string): Promise<InboxItem>
  /**
   * 확인 창에서 '추가'를 누른 것을 남긴다(`POST inbox/:id/add`).
   * @param deploymentId - 받은 배포.
   * @returns 추가한 항목(`isNew: false`).
   */
  abstract addLesson(deploymentId: DeploymentId): Promise<InboxItem>
  /**
   * 수업 대화를 시작한다(`POST sessions`). 같은 `clientSessionId`면 같은 대화.
   * @param request - 배포 · 대화 키.
   * @returns 그때의 버전에 묶인 대화.
   */
  abstract startSession(request: SessionStartRequest): Promise<ClassSession>
  /**
   * 사건을 올리고 지시를 받는다(`POST sessions/:id/sync`).
   * @param sessionId - 자기 대화.
   * @param request - 사건 · 커서.
   * @returns 받은 수 · 지시 · 상태 · 다음 주기.
   */
  abstract sync(sessionId: ClassSessionId, request: SyncRequest): Promise<SyncResult>
  /**
   * 반 전체 실시간 보기(`GET deployments/:id/live`).
   * @param deploymentId - 자기 배포.
   * @param query - 반 · 알림 커서.
   * @returns 학생 칸 · 단계별 인원 · 새 알림 · 상태.
   */
  abstract live(deploymentId: DeploymentId, query: LiveQuery): Promise<LiveView>
  /**
   * 학생 한 명의 최근 대화(`GET sessions/:id/messages`).
   * @param sessionId - 자기 배포의 대화.
   * @param query - 앞 커서 · 개수.
   * @returns 메시지와 이정표.
   */
  abstract sessionMessages(sessionId: ClassSessionId, query: SessionMessagesQuery): Promise<SessionMessages>
  /**
   * 힌트 · 반 전체 적용을 보낸다(`POST deployments/:id/controls`).
   * @param deploymentId - 자기 배포.
   * @param request - 지시.
   * @returns 만든 지시와 그 범위의 상태.
   */
  abstract sendControl(deploymentId: DeploymentId, request: ControlRequest): Promise<ControlResult>
  /**
   * 제출한다(`PUT sessions/:id/submission`). 다시 내면 바꾼다.
   * @param sessionId - 자기 대화.
   * @param bundle - 제출 묶음.
   * @returns 제출 요약.
   */
  abstract submit(sessionId: ClassSessionId, bundle: SubmissionBundle): Promise<ClassSubmission>
  /**
   * 학생 자기 제출.
   * @returns 학생 자기 제출과 돌려받은 피드백, 최근 순(`GET me/submissions`).
   */
  abstract mySubmissions(): Promise<ClassSubmission[]>
  /**
   * 배포의 제출 목록(`GET deployments/:id/submissions`).
   * @param deploymentId - 자기 배포.
   * @returns 제출 요약.
   */
  abstract deploymentSubmissions(deploymentId: DeploymentId): Promise<ClassSubmission[]>
  /**
   * 제출 하나 전체(`GET submissions/:id`).
   * @param submissionId - 볼 수 있는 제출.
   * @returns 묶음 · 평가 기준 포함.
   */
  abstract submission(submissionId: SubmissionId): Promise<ClassSubmissionDetail>
  /**
   * 피드백을 돌려준다(`PUT submissions/:id/review`).
   * @param submissionId - 자기 배포의 제출.
   * @param request - 수준 · 한 줄.
   * @returns 제출 요약.
   */
  abstract review(submissionId: SubmissionId, request: ReviewRequest): Promise<ClassSubmission>
  /**
   * 수업 돌아보기 집계(`GET deployments/:id/reflection`).
   * @param deploymentId - 자기 배포.
   * @returns 집계.
   */
  abstract reflection(deploymentId: DeploymentId): Promise<ReflectionView>
  /**
   * 수업 버전을 나눈다(`POST shares`).
   * @param request - 버전 · 범위 · 고쳐 쓰기.
   * @returns 나눔.
   */
  abstract share(request: ShareRequest): Promise<ClassShare>
  /**
   * 나눈 수업 목록(`GET shares`).
   * @param query - 범위 · 커서.
   * @returns 한 쪽.
   */
  abstract listShares(query: ShareQuery): Promise<ShareList>
  /**
   * 나눔을 거둔다(`DELETE shares/:id`). 이미 가져간 사본은 남는다.
   * @param shareId - 자기 나눔.
   */
  abstract withdrawShare(shareId: ShareId): Promise<void>
  /**
   * 나눈 수업을 내 새 수업으로 가져온다(`POST shares/:id/import`).
   * @param shareId - 고쳐 쓰기를 허용한 나눔.
   * @returns 새 수업 · 버전 id.
   */
  abstract importShare(shareId: ShareId): Promise<ImportResult>
}

/**
 * 반 서비스를 읽는다.
 * @param ctx - 소비자 컨텍스트.
 * @returns 올라 있는 제공자.
 * @throws {LiteracyClassroomError} `classroom_unavailable` 제공자 행이 없거나 꺼져 있을 때.
 */
export function requireClassroom(ctx: Context): LiteracyClassroom {
  const classroom = ctx.get('literacyClassroom')
  if (classroom === undefined) throw new LiteracyClassroomError('classroom_unavailable')
  return classroom
}

/**
 * 반 서비스를 쓸 수 있는지 본다. `profile()`을 한 번 부른다.
 * @param classroom - 제공자. 없으면 `undefined`.
 * @returns 쓸 수 있음 · 서버 스위치 꺼짐 · 로그인 필요 · 제공자 없음.
 * @throws {LiteracyClassroomError} 그 밖의 실패(연결 실패 등)는 그대로 던진다.
 */
export async function readClassroomAvailability(classroom: LiteracyClassroom | undefined): Promise<ClassroomAvailability> {
  if (classroom === undefined) return { kind: 'unavailable' }
  const { provider } = classroom
  try {
    return { kind: 'ready', provider, profile: await classroom.profile() }
  } catch (error) {
    const code = classroomErrorOf(error)?.code
    if (code === 'literacy_disabled') return { kind: 'disabled', provider }
    if (code === 'signed_out' || code === 'account_changed' || code === 'invalid_token') return { kind: 'signed-out', provider }
    throw error
  }
}
