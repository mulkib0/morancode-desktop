/**
 * 카탈로그와 지금 선택을 선택기가 그릴 줄 목록으로 바꾼다. 단계가 붙는 줄은
 * MoRan 프로바이더의 모델뿐이고, 다른 프로바이더(설정의 모델 탭에서 API 키로 더한 것)는
 * 그 뒤에 단계 없는 단순한 줄로 놓는다. MoRan 모델이 없는 실행(로그인 없이 연 실행)에는
 * 단계 줄이 없다. 검색어로 줄을 거르는 것도 여기서 한다.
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
  /** 단계 줄의 프로바이더(MoRan) 이름표. MoRan 모델이 없으면 없다. */
  readonly lead: Pick<ModelProviderGroup, 'id' | 'name'> | undefined
  /** 묶음 제목을 그릴지. 모델이 있는 프로바이더가 둘 이상일 때만 참이다. */
  readonly captioned: boolean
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
  const lead = groups.find(group => group.id === MORAN_PROVIDER && group.models.length > 0)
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
  return {
    tiered, others, rows, selected,
    failures: catalog?.failures ?? [],
    lead: lead === undefined ? undefined : { id: lead.id, name: lead.name },
    captioned: others.length + (lead === undefined ? 0 : 1) > 1,
  }
}

/**
 * 모델 이름이 검색어에 맞는 정도.
 * @param name - 모델 이름.
 * @param needle - 앞뒤 공백을 떼고 소문자로 바꾼 검색어(빈 글자가 아니다).
 * @returns 0은 앞에서부터 맞음, 1은 이어진 글자로 들어 있음, 2는 떨어진 글자가 순서대로 들어 있음. 맞지 않으면 undefined.
 */
export function matchRank(name: string, needle: string): 0 | 1 | 2 | undefined {
  const text = name.toLowerCase()
  if (text.startsWith(needle)) return 0
  if (text.includes(needle)) return 1
  let from = 0
  for (const letter of needle) {
    const at = text.indexOf(letter, from)
    if (at < 0) return undefined
    from = at + letter.length
  }
  return 2
}

/**
 * 검색어에 맞는 줄만 남긴다. 대소문자를 가리지 않고 앞뒤 공백을 무시한다. 묶음 안에서는
 * 앞에서부터 맞는 줄, 이어진 글자로 맞는 줄, 떨어진 글자로 맞는 줄 순서이고 같은 정도면 카탈로그 순서다.
 * 줄이 남지 않은 묶음은 뺀다. 단계 표시값은 거르기 전 자리의 것을 그대로 둔다.
 * @param view - 거르기 전 줄 목록.
 * @param query - 검색칸의 글자.
 * @returns 거른 줄 목록. 검색어가 비면 받은 값 그대로.
 */
export function filterView(view: PickerView, query: string): PickerView {
  const needle = query.trim().toLowerCase()
  if (needle === '') return view
  const keep = (rows: readonly PickerRow[]): PickerRow[] => rows
    .flatMap((row, index) => {
      const rank = matchRank(row.model.name, needle)
      return rank === undefined ? [] : [{ row, index, rank }]
    })
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(item => item.row)
  const tiered = keep(view.tiered)
  const others = view.others
    .map(group => ({ provider: group.provider, rows: keep(group.rows) }))
    .filter(group => group.rows.length > 0)
  return { ...view, tiered, others, rows: [...tiered, ...others.flatMap(group => group.rows)] }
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

/**
 * `modelSelection` 투영 값에서 모델 잠금(`locked`)을 읽는다. 잠긴 대화는 Host가 다른 모델을
 * `session/model-locked`로 거부하므로 알약을 잠그고 `/model`에는 잠긴 모델만 남긴다.
 * @param value - 투영 값(형식을 믿지 않는다).
 * @returns 잠긴 프로바이더와 모델, 잠기지 않았으면 undefined.
 */
export function projectedLock(value: unknown): { provider: string; model: string } | undefined {
  if (typeof value !== 'object' || value === null || !('locked' in value)) return undefined
  const locked = value.locked
  if (typeof locked !== 'object' || locked === null || !('provider' in locked) || !('model' in locked)) return undefined
  const { provider, model } = locked
  return typeof provider === 'string' && typeof model === 'string' ? { provider, model } : undefined
}
