/**
 * 단계 배정: 모델의 단계 색·마침표 크기·머리 그림의 세기를 카탈로그 목록에서의
 * 자리로 고른다. 모델 개수를 가정하지 않는다. 첫째가 단계 1, 마지막이 단계 4이고
 * 사이는 고르게 나눈다(같은 단계가 겹칠 수 있다).
 */

/** 단계 색 토큰 번호(`--moran-tier-1`~`4`). */
export type Tier = 1 | 2 | 3 | 4

/** 41번 시안의 알약 마침표 지름(px). 단계 1~4 자리에 놓인 값이고 사이는 선형으로 잇는다. */
const PILL_DOT_STOPS = [3, 4, 5, 6.5] as const

/** 이름 줄의 마침표는 알약보다 1px 크다(41번 시안). */
const ROW_DOT_EXTRA = 1

/** 한 모델의 단계 표시값. */
export interface TierMark {
  /** 단계 색 번호. */
  readonly tier: Tier
  /** 목록 안 자리 0(첫째)~1(마지막). 모델이 하나면 0. */
  readonly position: number
  /** 알약 마침표 지름(px). */
  readonly pillDot: number
  /** 이름 줄 마침표 지름(px). */
  readonly rowDot: number
  /** 머리 그림의 세기 1~4(연속값). 구의 크기·점 굵기·빛망울 수가 따른다. */
  readonly level: number
}

/**
 * 목록에서의 자리를 0~1로 바꾼다.
 * @param index - 0부터 센 자리.
 * @param count - 목록 길이.
 * @returns 0~1. 모델이 하나 이하면 0.
 */
export function positionOf(index: number, count: number): number {
  if (count <= 1) return 0
  return Math.min(1, Math.max(0, index / (count - 1)))
}

/**
 * 자리에 맞는 단계 색 번호를 고른다. 양 끝은 1과 4로 고정한다.
 * @param index - 0부터 센 자리.
 * @param count - 목록 길이.
 * @returns 단계 1~4.
 */
export function tierOf(index: number, count: number): Tier {
  const tier = 1 + Math.round(positionOf(index, count) * 3)
  return tier <= 1 ? 1 : tier === 2 ? 2 : tier === 3 ? 3 : 4
}

/**
 * 41번 시안의 마침표 지름 곡선(3·4·5·6.5)을 자리 p에서 읽는다. n=4면 시안 값 그대로다.
 * @param p - 0~1 자리.
 * @returns 지름(px), 소수 둘째 자리까지.
 */
function dotAt(p: number): number {
  const span = PILL_DOT_STOPS.length - 1
  const x = p * span
  const i = Math.min(span - 1, Math.floor(x))
  const from = PILL_DOT_STOPS[i] ?? PILL_DOT_STOPS[0]
  const to = PILL_DOT_STOPS[i + 1] ?? from
  const value = from + (to - from) * (x - i)
  return Math.round(value * 100) / 100
}

/**
 * 한 모델의 단계 표시값을 모두 구한다.
 * @param index - 0부터 센 자리.
 * @param count - 목록 길이.
 * @returns 단계 색·마침표 크기·머리 세기.
 */
export function tierMarkOf(index: number, count: number): TierMark {
  const position = positionOf(index, count)
  const pillDot = dotAt(position)
  return {
    tier: tierOf(index, count),
    position,
    pillDot,
    rowDot: pillDot + ROW_DOT_EXTRA,
    level: 1 + position * 3,
  }
}

/** 합성어로 읽는 머리말. 이름이 이것으로 시작하고 뒤에 글자가 더 있으면 그 사이에 가운뎃점을 찍는다. */
const COMPOUND_HEADS = ['ultra', 'super', 'hyper', 'mega'] as const

/**
 * 모델 이름을 합성어 마디로 나눈다(41번 이름 줄의 가운뎃점 자리).
 * 안쪽 대문자 경계(`SuperDeep` → `Super`·`Deep`)를 먼저 보고, 없으면 알려진
 * 머리말(`Ultrafast` → `Ultra`·`fast`)을 본다.
 * @param name - 카탈로그의 모델 이름.
 * @returns 앞 마디와 뒤 마디. 나눌 곳이 없으면 뒤 마디는 빈 글자.
 */
export function splitCompound(name: string): readonly [string, string] {
  const camel = /^(\p{Lu}?\p{Ll}+)(\p{Lu}.*)$/u.exec(name)
  if (camel?.[1] !== undefined && camel[2] !== undefined) return [camel[1], camel[2]]
  const lower = name.toLowerCase()
  for (const head of COMPOUND_HEADS) {
    if (lower.startsWith(head) && name.length > head.length + 1 && /^\p{L}/u.test(name.slice(head.length))) {
      return [name.slice(0, head.length), name.slice(head.length)]
    }
  }
  return [name, '']
}
