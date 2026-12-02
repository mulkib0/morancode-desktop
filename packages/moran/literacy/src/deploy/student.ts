/**
 * 학생 받기 흐름: 받은 수업 목록(`studentInbox`)과 '수업 추가' 뒤 첫 대화 열기(`openReceivedLesson`).
 * 열기 = 서버에 추가 기록 → 그 버전을 내려받아(제공자가 신고된 sha256과 크기를 대조한 파일만 준다) 학생 수업 폴더에 두기 →
 * 다리(`literacyClassBridge.startClassLesson`)가 서버 대화를 열고 받아 둔 버전을 확인한 뒤 수업 대화를 연다. 서버 대화가
 * 다른 버전에 묶였으면 그 버전을 받아 같은 대화 키로 한 번 더 연다.
 * @module @morancode/literacy/deploy/student
 */

import { readdir } from 'node:fs/promises'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { lessonFolderName } from '../authoring/create.ts'
import type { ClassBridge } from '../bridge/bridge.ts'
import { ClassLinkStore } from '../bridge/store.ts'
import type { LessonId } from '../bundle/model.ts'
import { lessonFolderPath, writeVersionFolder } from '../classroom/folders.ts'
import type { ClassVersionId, DeploymentId, InboxItem } from '../classroom/model.ts'
import type { LiteracyClassroom } from '../classroom/service.ts'
import { digestLessonDir } from '../runtime/layout.ts'
import type { DeploySpec } from './config.ts'
import type { DeploymentLinks } from './links.ts'
import type { ReceivedLessonOpened, StudentInbox } from './model.ts'
import type {} from '../remote-errors.ts'

/** 받기 흐름이 쓰는 것. */
export interface StudentReceiveHost {
  /** 풀린 설정. */
  readonly spec: DeploySpec
  /** 받은 배포 ↔ 학생 수업 폴더 기록. */
  readonly links: DeploymentLinks
  /** 반 서비스. */
  readonly classroom: () => LiteracyClassroom
  /** 반 수업 대화 다리. 없으면 `undefined`. */
  readonly bridge: () => ClassBridge | undefined
  /** 새 서버 대화 키. */
  readonly sessionKey: () => string
  /** 읽을 수 없는 묶기 기록을 알린다. */
  readonly warn: (message: string) => void
}

/** 받은 수업 폴더 이름이 남지 않을 때 쓰는 이름. */
const FALLBACK_FOLDER = 'lesson'

/**
 * 받은 수업과 이 컴퓨터의 상태.
 * @param host - 받기 흐름이 쓰는 것.
 * @returns 받은 수업마다 받아 둔 폴더와 시작한 대화가 있는지, 서버 시각, 교시 표.
 */
export async function studentInbox(host: StudentReceiveHost): Promise<StudentInbox> {
  const [inbox, folders, started] = await Promise.all([host.classroom().inbox(), host.links.all(), startedDeployments(host)])
  return {
    items: inbox.items.map(item => ({ ...item, folder: folders.get(item.deploymentId) ?? null, started: started.has(item.deploymentId) })),
    serverTime: inbox.serverTime,
    schedule: host.spec.schedule,
  }
}

/**
 * 받은 수업을 추가하고 새 수업 대화를 연다.
 * @param host - 받기 흐름이 쓰는 것.
 * @param deploymentId - 받은 배포.
 * @returns 연 대화와 학생 수업 폴더.
 * @throws `RemoteError` `literacy/receive-unavailable`, 반 서비스 실패(`LiteracyClassroomError`, Remote가 `literacy/classroom`으로 바꾼다),
 *   다리 · 런타임 실패(`literacy/class-version-mismatch`가 두 번 나면 그대로).
 */
export async function openReceivedLesson(host: StudentReceiveHost, deploymentId: DeploymentId): Promise<ReceivedLessonOpened> {
  const bridge = host.bridge()
  if (bridge === undefined) throw new RemoteError('literacy/receive-unavailable', 'the class lesson bridge is not loaded', { reason: 'class-bridge' })
  const classroom = host.classroom()
  const item = await classroom.addLesson(deploymentId)
  const folder = await folderFor(host, item)
  const dir = lessonFolderPath(host.spec.studentLessonsRoot, folder)
  const install = async (versionId: ClassVersionId): Promise<void> => {
    const content = await classroom.downloadVersion(versionId)
    await writeVersionFolder(dir, content.files)
  }
  await install(item.version.id)
  const clientSessionId = host.sessionKey()
  const start = async () => {
    const digest = await digestLessonDir(dir)
    return await bridge.startClassLesson({ deploymentId, lessonId: folder, clientSessionId, digest })
  }
  try {
    return { sessionId: (await start()).sessionId, lessonId: folder }
  } catch (error: unknown) {
    if (!(error instanceof RemoteError) || error.code !== 'literacy/class-version-mismatch') throw error
    // 서버 대화가 묶인 버전을 받아 같은 대화 키로 다시 연다(서버는 같은 대화를 돌려준다).
    await install((error as RemoteError<'literacy/class-version-mismatch'>).details.versionId)
    return { sessionId: (await start()).sessionId, lessonId: folder }
  }
}

/** 배포의 학생 수업 폴더: 기록이 있으면 그것, 없으면 수업 이름에서 겹치지 않는 이름을 골라 기록한다. */
async function folderFor(host: StudentReceiveHost, item: InboxItem): Promise<LessonId> {
  const folders = await host.links.all()
  const known = folders.get(item.deploymentId)
  if (known !== undefined) return known
  const taken = new Set<string>([...folders.values(), ...await folderNames(host.spec.studentLessonsRoot)])
  const base = lessonFolderName(item.lessonTitle) || FALLBACK_FOLDER
  let name = base
  for (let n = 2; taken.has(name); n += 1) name = `${base}-${String(n)}`
  const folder = brandString<LessonId>(name)
  await host.links.write(item.deploymentId, folder)
  return folder
}

async function folderNames(root: string): Promise<string[]> {
  try {
    return await readdir(root)
  } catch {
    // 학생 루트는 첫 수업을 받을 때 생긴다.
    return []
  }
}

/** 수업 대화를 시작한 배포. 다리의 묶기 기록(`.class-sessions`)에서 읽는다. */
async function startedDeployments(host: StudentReceiveHost): Promise<ReadonlySet<DeploymentId>> {
  const bridge = host.bridge()
  if (bridge === undefined) return new Set()
  const store = new ClassLinkStore(bridge.spec.linksDir)
  const names = (await folderNames(store.dir)).filter(name => name.endsWith('.json'))
  const started = new Set<DeploymentId>()
  for (const name of names) {
    const sessionId = brandString<SessionId>(decodeURIComponent(name.slice(0, -'.json'.length)))
    try {
      const link = await store.read(sessionId)
      if (link !== undefined) started.add(link.deploymentId)
    } catch (error: unknown) {
      host.warn(`unreadable class session link ${name}: ${String(error)}`)
    }
  }
  return started
}
