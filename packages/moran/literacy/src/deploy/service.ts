/**
 * 반 배포 · 받기 서비스 `ctx.literacyDeploy`(Remote 네임스페이스 `literacyDeploy`): 선생님이 수업 폴더를 반에 배포하고,
 * 학생이 받은 수업을 추가해 첫 수업 대화를 연다. 반 서비스(`literacyClassroom`)와 다리(`literacyClassBridge`)의 Consumer다.
 * 배포를 막는 점검은 `registerGate`로 더한다(기본 관문: 묶음 검증 · 수업 요약 한도).
 * @module @morancode/literacy/deploy/service
 */

import { randomUUID } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { classroomCall } from '../bridge/bridge.ts'
import type { LessonId } from '../bundle/model.ts'
import type { ClassDeployment, DeploymentId } from '../classroom/model.ts'
import { requireClassroom } from '../classroom/service.ts'
import type { DeploySpec } from './config.ts'
import { bundleGate, DeployGates, summaryGate } from './gates.ts'
import { DeploymentLinks, LessonLinks } from './links.ts'
import type { DeployGateDefinition, DeployLessonRequest, DeployPlan, ReceivedLessonOpened, StudentInbox, TeacherClasses } from './model.ts'
import { openReceivedLesson, studentInbox, type StudentReceiveHost } from './student.ts'
import { deployLesson, prepareDeploy, publishLesson, teacherClasses, type PublishedLesson, type TeacherDeployHost } from './teacher.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** 반 배포 · 받기. */
    literacyDeploy: LiteracyDeploy
  }
}

/** 반 배포 · 받기 서비스. */
export class LiteracyDeploy extends TypertRemoteService {
  private readonly gates = new DeployGates()
  private readonly teacher: TeacherDeployHost
  private readonly student: StudentReceiveHost

  /**
   * @param ctx - `LiteracyService`의 컨텍스트.
   * @param spec - 푼 배포 설정.
   */
  constructor(ctx: Context, readonly spec: DeploySpec) {
    super(ctx, 'literacyDeploy', { namespace: 'literacyDeploy' })
    const classroom = () => requireClassroom(this.ctx)
    this.teacher = { spec, gates: this.gates, links: new LessonLinks(spec.lessonLinksDir), classroom }
    this.student = {
      spec,
      links: new DeploymentLinks(spec.deploymentLinksDir),
      classroom,
      bridge: () => this.ctx.get('literacyClassBridge'),
      sessionKey: () => randomUUID(),
      warn: (message) => { this.ctx.logger('literacy').warn(message) },
    }
    this.gates.register(bundleGate)
    this.gates.register(summaryGate)
  }

  /**
   * 배포 관문을 더한다. 배포 창을 열 때와 배포하는 순간 돌고, 찾은 것이 하나라도 있으면 배포를 막는다.
   * @param gate - 관문. 묶음 검증 진단은 기본 관문 `bundle`이 이미 세니 다시 내지 않는다.
   * @returns 관문을 빼는 해제 함수. `ctx.effect`로 감싸 등록한 플러그인과 함께 거둔다.
   * @throws `TypeError` 같은 id의 관문이 이미 있을 때.
   */
  registerGate(gate: DeployGateDefinition): () => void {
    return this.gates.register(gate)
  }

  /**
   * 배포 창 값.
   * @param lessonId - 선생님 수업 폴더.
   * @returns 수업 이름 · 올라갈 버전 · 첫 배포인지 · 맡은 반 · 교시 표 · 관문 결과.
   */
  @Remote
  async prepareDeploy(lessonId: LessonId): Promise<DeployPlan> {
    return await classroomCall(() => prepareDeploy(this.teacher, lessonId))
  }

  /**
   * 수업 폴더를 새 버전으로 올려 반에 배포한다. 관문이 남으면 아무것도 올리지 않는다.
   * @param request - 수업 · 반 · 여는 때 · 바뀐 점.
   * @returns 배포(수업 코드 포함).
   */
  @Remote
  async deployLesson(request: DeployLessonRequest): Promise<ClassDeployment> {
    return await classroomCall(() => deployLesson(this.teacher, request))
  }

  /**
   * 관문을 확인하고 수업 폴더를 새 버전으로 올린다(배포는 하지 않는다). Host 전용: 고쳐서 다시 배포(`literacyReview`)가
   * 이 뒤에 배포의 `versionId`를 바꾼다.
   * @param lessonId - 선생님 수업 폴더.
   * @param changes - 바뀐 점(500자 이하).
   * @returns 새 버전과 서버 수업.
   * @throws `RemoteError` `literacy/deploy-blocked` · `literacy/deploy-request-invalid` · `literacy/deploy-version-mismatch` ·
   *   `literacy/classroom`.
   */
  async publishLesson(lessonId: LessonId, changes: string): Promise<PublishedLesson> {
    return await classroomCall(() => publishLesson(this.teacher, lessonId, changes))
  }

  /**
   * 선생님 허브의 반 배포 목록.
   * @returns 서버 수업과 수업 폴더, 맡은 반, 교시 표.
   */
  @Remote
  async teacherClasses(): Promise<TeacherClasses> {
    return await classroomCall(() => teacherClasses(this.teacher))
  }

  /**
   * 학생 받은 수업과 이 컴퓨터의 상태.
   * @returns 받은 수업 · 서버 시각 · 교시 표.
   */
  @Remote
  async studentInbox(): Promise<StudentInbox> {
    return await classroomCall(() => studentInbox(this.student))
  }

  /**
   * 받은 수업을 추가하고, 그 버전을 학생 수업 폴더에 받아 새 수업 대화를 연다.
   * @param deploymentId - 받은 배포.
   * @returns 연 대화와 학생 수업 폴더.
   */
  @Remote
  async openReceivedLesson(deploymentId: DeploymentId): Promise<ReceivedLessonOpened> {
    return await classroomCall(() => openReceivedLesson(this.student, deploymentId))
  }
}
