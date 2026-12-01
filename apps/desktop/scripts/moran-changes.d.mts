/** upstream과 달라진 것 한 줄: 기능 하나 또는 고친 것 하나. */
export interface MoranChange {
  readonly kind: 'feature' | 'fix'
  readonly title: string
}

/** 달라진 기능·수정 목록. 개수가 앱 버전의 마지막 자리다. 새 줄은 맨 끝에만 더한다. */
export const MORAN_CHANGES: readonly MoranChange[]
