/**
 * 수업 점검 배포 관문: 마지막 점검 결과로 배포를 막는 사유를 낸다. 점검하지 않았거나, 점검 뒤 수업이 바뀌었거나,
 * 시험 문장을 다시 묻지 않았거나, 경고가 남았으면 막는다. 형식 진단은 묶음 관문(`bundle`)이 세므로 다시 세지 않는다.
 * @module @morancode/literacy/check/gate
 */

import type { DeployFinding } from '../deploy/model.ts'
import type { CheckItem, CheckLock, LessonCheckReport } from './model.ts'
import { renderCheckItem } from './tool.ts'

/** 배포 관문 id. */
export const CHECK_GATE_ID = 'lesson-check'

const TITLE = { en: 'Lesson review', ko: '수업 점검' } as const

/**
 * 배포를 막는 사유.
 * @param gate - 배포 잠금.
 * @param report - 마지막 점검 결과.
 * @returns 사유. 비면 통과.
 */
export function checkGateFindings(gate: CheckLock, report: LessonCheckReport | null): readonly DeployFinding[] {
  switch (gate.state) {
    case 'ready': return []
    case 'unchecked': return [{ severity: 'warning', title: TITLE, detail: 'not reviewed yet' }]
    case 'stale': return [{ severity: 'warning', title: TITLE, detail: 'lesson files changed after the last review' }]
    case 'tests-pending': return [{ severity: 'warning', title: TITLE, detail: 'test sentences were not re-asked' }]
    case 'warnings': {
      const items = (report as LessonCheckReport).items.filter((item): item is CheckItem => item.kind === 'warn' && item.code !== 'diagnostic')
      return items.map(item => ({ severity: 'warning', title: TITLE, detail: renderCheckItem(item).replace(/^- warning: /u, '') }))
    }
  }
}
