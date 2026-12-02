/**
 * 배포 관문: 남은 경고 · 오류가 있으면 배포를 막는다(원칙 6 '빠진 것은 배포 전에'). 관문은 등록식이고, 배포 창이 열릴 때
 * (`prepareDeploy`)와 배포하는 순간(`deployLesson`) 같은 목록이 돈다.
 * 기본 관문 둘: `bundle`(묶음 검증 진단 전부)과 `summary`(서버에 올릴 수업 요약의 한도 진단, `lessonSummaryOf`).
 * 수업 점검(U3)처럼 다른 점검은 `registerGate`로 더하고, 묶음 진단은 다시 세지 않는다.
 * @module @morancode/literacy/deploy/gates
 */

import type { SummaryDiagnostic } from '../bridge/api.ts'
import { lessonSummaryOf } from '../bridge/summary.ts'
import type { DeployBlock, DeployBlockReason, DeployFinding, DeployGateDefinition, DeployGateInput } from './model.ts'

/** 묶음 검증 관문 id. */
export const BUNDLE_GATE_ID = 'bundle'

/** 수업 요약 관문 id. */
export const SUMMARY_GATE_ID = 'summary'

/** 묶음 검증 진단을 하나씩 낸다. */
export const bundleGate: DeployGateDefinition = {
  id: BUNDLE_GATE_ID,
  check: ({ diagnostics }) => diagnostics.map(item => ({
    severity: item.severity === 'error' ? 'error' : 'warning',
    title: { en: 'Lesson files', ko: '수업 파일 검증' },
    detail: `${item.file}${item.line === undefined ? '' : `:${String(item.line)}`} ${item.code}`,
  })),
}

/** 서버 요약 한도를 넘은 칸을 낸다. 묶음 오류가 있으면 요약을 만들 수 없어 `bundle` 관문에 맡긴다. */
export const summaryGate: DeployGateDefinition = {
  id: SUMMARY_GATE_ID,
  check: ({ bundle }) => bundle === null ? [] : lessonSummaryOf(bundle).diagnostics.map(summaryFinding),
}

function summaryFinding(item: SummaryDiagnostic): DeployFinding {
  return { severity: item.code === 'id-invalid' ? 'error' : 'warning', title: { en: 'Class summary limits', ko: '반 배포 요약 한도' }, detail: `${item.field} ${item.code}` }
}

/** 관문 목록. 등록한 순서대로 돈다. */
export class DeployGates {
  private readonly gates: DeployGateDefinition[] = []

  /**
   * 관문을 더한다.
   * @param gate - 관문.
   * @returns 그 관문을 빼는 해제 함수.
   * @throws `TypeError` 같은 id의 관문이 이미 있을 때.
   */
  register(gate: DeployGateDefinition): () => void {
    if (this.gates.some(item => item.id === gate.id)) throw new TypeError(`moran-literacy: deploy gate "${gate.id}" is already registered`)
    this.gates.push(gate)
    return () => {
      const index = this.gates.indexOf(gate)
      if (index >= 0) this.gates.splice(index, 1)
    }
  }

  /**
   * 관문을 모두 돌린다. 던진 관문은 그 관문의 `error` 하나로 센다.
   * @param input - 수업.
   * @returns 모은 결과.
   */
  async run(input: DeployGateInput): Promise<DeployBlock> {
    const results = await Promise.all([...this.gates].map(async (gate) => {
      try {
        return (await gate.check(input)).map((finding): DeployBlockReason => ({ ...finding, gate: gate.id }))
      } catch (error: unknown) {
        return [{ gate: gate.id, severity: 'error', title: { en: 'Check failed to run', ko: '점검을 돌리지 못했어요' }, detail: String(error) } satisfies DeployBlockReason]
      }
    }))
    const reasons = results.flat()
    const errors = reasons.filter(reason => reason.severity === 'error').length
    return { errors, warnings: reasons.length - errors, reasons }
  }
}
