/**
 * 카탈로그와 지금 선택을 선택기가 그릴 줄 목록으로 바꾼다. 단계가 붙는 줄은
 * MoRan 프로바이더(없으면 첫 프로바이더)의 모델뿐이고, 섞여 온 다른 프로바이더는
 * 그 뒤에 단계 없는 단순한 줄로 놓는다.
 */
import type {
  ModelCatalog, ModelCatalogFailure, ModelCatalogModel, ModelProviderGroup, ModelSelection,
} from '@deepseek-ai/dsh-api-session-controller/types'
import { splitCompound, tierMarkOf, type TierMark } from './tier.ts'

/** MoRan 게이트웨이 프로바이더 id(`desktop-models`가 올리는 그룹). */
export const MORAN_PROVIDER = 'moran'

/** 선택기의 한 줄. */
export interface PickerRow {
  /** 줄 열쇠(프로바이더와 모델 id로만 만든다. 다시 쪼개 읽지 않는다). */
  readonly key: string
  /** 프로바이더 이름표. */
  readonly provider: Pick<ModelProviderGroup, 'id' | 'name'>
  /** 카탈로그의 모델. */
  readonly model: ModelCatalogModel
  /** 단계 표시값. 단순한 줄이면 없다. */
  readonly mark: TierMark | undefined
  /** 합성어 마디(가운뎃점 자리). 단순한 줄이면 이름 통째. */
  readonly parts: readonly [string, string]
  /** 고를 때 보낼 값. */
  readonly selection: ModelSelection
}

/** 다른 프로바이더 묶음. */
export interface PlainGroup {
  readonly provider: Pick<ModelProviderGroup, 'id' | 'name'>
  readonly rows: readonly PickerRow[]
}

/** 선택기가 그릴 것 전부. */
export interface PickerView {
  /** 단계가 붙는 줄(카탈로그 순서 그대로). */
  readonly tiered: readonly PickerRow[]
  /** 그 뒤에 놓는 다른 프로바이더 묶음. */
  readonly others: readonly PlainGroup[]
  /** 키보드 이동 순서대로 모든 줄. */
  readonly rows: readonly PickerRow[]
  /** 지금 고른 줄. 카탈로그에 없으면 없다. */
  readonly selected: PickerRow | undefined
  /** 불러오지 못한 프로바이더. */
  readonly failures: readonly ModelCatalogFailure[]
}

/**
 * 줄 열쇠를 만든다.
 * @param provider - 프로바이더 id.
 * @param model - 모델 id.
 * @returns 열쇠.
 */
export function rowKey(provider: string, model: string): string {
  return JSON.stringify([provider, model])
}

/**
 * 카탈로그와 지금 선택으로 줄 목록을 만든다.
 * @param catalog - Host 카탈로그. 아직 없으면 null.
 * @param current - 지금 선택. 모르면 null.
 * @returns 그릴 줄 목록.
 */
export function buildView(catalog: ModelCatalog | null, current: ModelSelection | null): PickerView {
  const groups = catalog?.groups ?? []
  const lead = groups.find(group => group.id === MORAN_PROVIDER) ?? groups[0]
  const toRow = (group: ModelProviderGroup, model: ModelCatalogModel, mark: TierMark | undefined): PickerRow => ({
    key: rowKey(group.id, model.id),
    provider: { id: group.id, name: group.name },
    model,
    mark,
    parts: mark === undefined ? [model.name, ''] : splitCompound(model.name),
    selection: {
      provider: group.id,
      model: model.id,
      ...model.reasoning?.defaultEffort === undefined ? {} : { reasoningEffort: model.reasoning.defaultEffort },
    },
  })
  const tiered = lead === undefined
    ? []
    : lead.models.map((model, index) => toRow(lead, model, tierMarkOf(index, lead.models.length)))
  const others = groups
    .filter(group => group !== lead && group.models.length > 0)
    .map(group => ({ provider: { id: group.id, name: group.name }, rows: group.models.map(model => toRow(group, model, undefined)) }))
  const rows = [...tiered, ...others.flatMap(group => group.rows)]
  const selected = current === null
    ? undefined
    : rows.find(row => row.provider.id === current.provider && row.model.id === current.model)
  return { tiered, others, rows, selected, failures: catalog?.failures ?? [] }
}

/**
 * 대화의 `modelSelection` 투영에서 다음 모델 선택을 읽는다.
 * @param value - 투영 값(Host에서 온 것이라 꼴을 확인한다).
 * @returns 기록된 선택, 기록이 없으면 null, 투영이 아직 없으면 undefined.
 */
export function projectedSelection(value: unknown): ModelSelection | null | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null || !('next' in value)) return null
  const next = value.next
  if (typeof next !== 'object' || next === null) return null
  if (!('provider' in next) || !('model' in next)) return null
  const { provider, model } = next
  if (typeof provider !== 'string' || typeof model !== 'string') return null
  const effort = 'reasoningEffort' in next && typeof next.reasoningEffort === 'string' ? next.reasoningEffort : undefined
  return { provider, model, ...effort === undefined ? {} : { reasoningEffort: effort } }
}
