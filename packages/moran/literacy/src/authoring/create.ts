/**
 * 수업 틀로 새 수업 묶음 폴더를 만든다. '수업 플러그인 만들기' 창의 '만들기'가 Remote `literacy/createLesson`으로 부른다.
 * @module @morancode/literacy/authoring/create
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { brandString } from '@deepseek-ai/dsh-brand'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { activityKindInfo, LESSON_TEMPLATES } from '../bundle/catalog.ts'
import type { DomainId, LessonActivity, LessonBundle, LessonId } from '../bundle/model.ts'
import { activityFileName, serializeLesson } from '../bundle/serialize.ts'
import type { LessonCreated, LessonCreateRequest } from './model.ts'
import type {} from '../remote-errors.ts'

/** 새 수업의 처음 버전. 배포하면 `1.0`이 된다. */
const DRAFT_VERSION = '0.1'

/** 새 수업의 처음 허용 범위: 시안 w3의 권하는 값(웹 검색 · 명령 실행 끔, 대화 전체를 봄, 알림 모두 켬). */
const DRAFT_SCOPE: LessonBundle['scope'] = {
  permission: 'workspace-write',
  tools: { 'read-files': true, 'write-files': true, 'preview': true, 'web-search': false, 'run-commands': false },
  model: 'deep',
  holdAnswers: true,
  teacherView: 'conversation',
  alerts: { repeatedAnswer: 3, idleMinutes: 10, helpRequest: true },
}

/**
 * 수업 이름을 폴더 이름 한 토막으로 바꾼다. 공백은 `-`로, 경로나 파일 이름에 쓰기 어려운 글자와 문장 부호는 뺀다.
 * @param name - 수업 이름(`AI 답, 믿어도 될까?`).
 * @returns 폴더 이름(`AI-답-믿어도-될까`). 남는 글자가 없으면 빈 글.
 */
export function lessonFolderName(name: string): string {
  return name.normalize('NFC').replace(/[\\/:*?"<>|,.!'`~^]/g, ' ').trim().replace(/\s+/g, '-')
}

/**
 * 틀에서 새 수업 묶음 값을 만든다. 영역은 틀 활동의 기본 영역을 모으고, 활동이 없는 틀은 'AI 살펴보기'(d1)로 시작한다.
 * @param request - 창에서 받은 이름 · 학년 · 교과 · 틀.
 * @param author - 만든이 표시. 계정 이름이 없으면 빈 글.
 * @returns 새 수업 묶음.
 * @throws `RemoteError` `literacy/template-unavailable` 다른 선생님 수업을 복사하는 틀일 때.
 */
export function draftLesson(request: LessonCreateRequest, author: string): LessonBundle {
  const template = LESSON_TEMPLATES.find(item => item.id === request.template)
  if (template === undefined || template.copiesSharedLesson) {
    throw new RemoteError('literacy/template-unavailable', `template "${request.template}" cannot create a lesson here`, { template: request.template })
  }
  const activities: LessonActivity[] = template.activities.map(({ kind, stage }, index) => {
    const info = activityKindInfo(kind)
    return {
      file: activityFileName(index + 1, info.name),
      order: index + 1,
      name: info.name,
      description: info.description,
      kind,
      domains: [info.domain],
      stage,
      card: info.description,
      prompt: '',
    }
  })
  const domains = [...new Set<DomainId>(template.activities.map(({ kind }) => activityKindInfo(kind).domain))].sort()
  return {
    manifest: {
      name: request.name.trim(),
      grade: request.grade.trim(),
      subject: request.subject.trim(),
      sessions: 1,
      domains: domains.length > 0 ? domains : ['d1'],
      version: DRAFT_VERSION,
      author: author.trim(),
      template: template.id,
    },
    agents: { title: `지침 · ${request.name.trim()}`, rules: [] },
    stages: template.stages,
    activities,
    scope: DRAFT_SCOPE,
    rubric: [],
    tests: [],
    materials: [],
    tools: [],
  }
}

/**
 * 틀로 수업 묶음 폴더를 만든다. 수업 루트가 없으면 함께 만든다.
 * @param root - 선생님 수업 묶음 루트.
 * @param request - 창에서 받은 값.
 * @param author - 만든이 표시. 비면 거절한다(`lesson.yml`의 `author`는 비지 않는다).
 * @returns 새 폴더 이름과 절대 경로.
 * @throws `RemoteError` `literacy/lesson-name-invalid`, `literacy/lesson-author-missing`, `literacy/lesson-exists`,
 *   `literacy/template-unavailable`.
 */
export async function createLesson(root: string, request: LessonCreateRequest, author: string): Promise<LessonCreated> {
  const id = lessonFolderName(request.name)
  if (id === '') throw new RemoteError('literacy/lesson-name-invalid', 'the lesson name has no usable characters', { name: request.name })
  if (author.trim() === '') throw new RemoteError('literacy/lesson-author-missing', 'the lesson needs an author', {})
  const bundle = draftLesson(request, author)
  const path = join(root, id)
  await mkdir(root, { recursive: true })
  try {
    await mkdir(path)
  } catch (error: unknown) {
    if ((error as { code?: unknown }).code === 'EEXIST') {
      throw new RemoteError('literacy/lesson-exists', `lesson folder "${id}" already exists`, { lessonId: id }, { cause: error })
    }
    throw error
  }
  for (const [file, text] of serializeLesson(bundle)) {
    const target = join(path, file)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, text, { flag: 'wx' })
  }
  return { id: brandString<LessonId>(id), path }
}
