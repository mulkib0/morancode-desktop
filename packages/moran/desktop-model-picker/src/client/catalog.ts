/**
 * Host 모델 카탈로그를 한 벌 들고 있는 저장소. 모든 대화의 선택기가 같이 읽는다.
 * Host가 모델 목록이 바뀌었다고 알리면(`llm/models-updated` 등) 다시 읽는다.
 */
import type { ModelCatalog } from '@deepseek-ai/dsh-api-session-controller/types'

/** 카탈로그 읽기 결과(Host Remote 결과에서 필요한 칸만). */
export type CatalogReadResult =
  | { readonly ok: true; readonly value: ModelCatalog }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } }

/** 카탈로그의 지금 상태. */
export interface CatalogState {
  /** 마지막으로 받은 카탈로그. 다시 읽는 동안에도 남긴다. */
  readonly value: ModelCatalog | null
  /** 읽기 상태. */
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
  /** 요청 전체가 실패했을 때의 글자. */
  readonly error: string | null
}

/** 구독할 수 있는 값(`useSyncExternalStore`에 그대로 넘긴다). */
export interface Observable<T> {
  /**
   * 값이 바뀔 때 부를 함수를 건다.
   * @param listener - 바뀔 때 부를 함수.
   * @returns 구독을 푸는 함수.
   */
  subscribe: (listener: () => void) => () => void
  /**
   * 지금 값을 읽는다.
   * @returns 지금 값.
   */
  getSnapshot: () => T
}

/** 한 Host 세대의 카탈로그를 읽고 나눠 준다. 읽기는 한 번에 하나만 돈다. */
export class PickerCatalog implements Observable<CatalogState> {
  private state: CatalogState = { value: null, status: 'idle', error: null }
  private readonly listeners = new Set<() => void>()
  private generation = 0
  private inflight: Promise<void> | undefined

  /**
   * @param read - Host `session/modelCatalog` 읽기.
   */
  constructor(private readonly read: () => Promise<CatalogReadResult>) {}

  /** @inheritdoc */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** @inheritdoc */
  getSnapshot = (): CatalogState => this.state

  /**
   * 아직 받지 않았으면 읽는다. 이미 도는 읽기가 있으면 그것을 기다린다.
   * @returns 읽기가 끝나면 풀리는 약속. 실패해도 거절하지 않고 상태에 남긴다.
   */
  load(): Promise<void> {
    if (this.state.status === 'ready') return Promise.resolve()
    if (this.inflight !== undefined) return this.inflight
    const generation = this.generation
    this.set({ ...this.state, status: 'loading', error: null })
    const operation = this.read().then((result) => {
      if (generation !== this.generation) return
      this.set(result.ok
        ? { value: result.value, status: 'ready', error: null }
        : { value: this.state.value, status: 'error', error: `${result.error.code}: ${result.error.message}` })
    }, (error: unknown) => {
      if (generation !== this.generation) return
      this.set({ value: this.state.value, status: 'error', error: error instanceof Error ? error.message : String(error) })
    }).finally(() => {
      if (this.inflight === operation) this.inflight = undefined
    })
    this.inflight = operation
    return operation
  }

  /**
   * Host가 모델 목록이 바뀌었다고 알렸을 때 다시 읽는다. 받은 값은 새 값이 올 때까지 둔다.
   * @returns 다시 읽기가 끝나면 풀리는 약속.
   */
  refresh(): Promise<void> {
    this.generation += 1
    this.inflight = undefined
    this.set({ ...this.state, status: 'idle', error: null })
    return this.load()
  }

  /**
   * Host 연결이 새로 맺어졌을 때 이전 Host의 값을 버리고 다시 읽는다.
   * @returns 다시 읽기가 끝나면 풀리는 약속.
   */
  reset(): Promise<void> {
    this.generation += 1
    this.inflight = undefined
    this.set({ value: null, status: 'idle', error: null })
    return this.load()
  }

  private set(next: CatalogState): void {
    this.state = next
    for (const listener of [...this.listeners]) listener()
  }
}
