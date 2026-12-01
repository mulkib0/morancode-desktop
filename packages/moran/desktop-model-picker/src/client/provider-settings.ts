/**
 * 선택기에서 설정 창의 모델 탭(`settings.section` id `models`, `ui-settings-models`)을 여는 길.
 *
 * 설정 창을 여는 동작은 설정 틀(`ui-settings-general`)이 두 자리에만 내준다:
 * `settings.launcher`(레일의 톱니, `desktop-shell`)와 `settings.onboarding` 단계.
 * 그래서 여기서는 두 길을 차례로 쓴다.
 * 1. `moran-model-picker/open-settings` 이벤트를 보낸다. 톱니를 맡은 쪽이 듣고 있으면 어느 화면에서든 연다.
 * 2. 들은 쪽이 없으면 이 패키지가 `settings.onboarding`에 넣은 단계({@link ProviderSettingsStep})가
 *    받은 `openSection`을 부른다. 이 단계는 주 화면이 빈 대화(홈)일 때만 설정 틀이 올린다.
 * 둘 다 없으면 열지 못했다고 알려 부른 쪽이 안내 문구를 보이게 한다.
 */
import { useEffect } from 'react'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
// Type-only: pulls the `settings.onboarding` SlotMap entry.
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { CatalogState, Observable } from './catalog.ts'

/** 모델 탭의 `settings.section` id(`ui-settings-models`가 등록한다). */
export const MODELS_SECTION = 'models'

/** 이 패키지가 `settings.onboarding`에 넣는 단계의 id. */
export const PROVIDER_STEP_ID = 'moran-model-providers'

/** 설정 창을 열어 달라고 알리는 이벤트 이름. */
export const OPEN_SETTINGS_EVENT = 'moran-model-picker/open-settings'

declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * 설정 창을 한 구역으로 열어 달라는 요청. 설정 창을 열 수 있는 쪽(`settings.launcher`를 맡은 플러그인)이 듣는다.
     * @mode bail
     * @param section - 열 `settings.section` id.
     * @returns 설정 창을 열었으면 true. 열지 않았으면 값을 돌려주지 않는다.
     */
    'moran-model-picker/open-settings'(section: string): boolean | undefined
  }
}

/** 설정 창의 모델 탭을 여는 문. 플러그인 인스턴스마다 하나다. */
export class ProviderSettingsDoor {
  private opener: (() => void) | undefined
  private deferred = false

  /**
   * @param announce - `moran-model-picker/open-settings`를 보내고 들은 쪽이 열었는지 돌려준다.
   */
  constructor(private readonly announce: () => boolean) {}

  /**
   * 지금 모델 탭을 연다.
   * @returns 열었으면 true. 이벤트를 들은 쪽도 없고 온보딩 단계도 올라와 있지 않으면 false.
   */
  open(): boolean {
    if (this.announce()) return true
    if (this.opener === undefined) return false
    this.opener()
    return true
  }

  /** 지금 열 수 있으면 열고, 아니면 온보딩 단계가 올라올 때 한 번 연다. `cancel`로 거둔다. */
  openWhenPossible(): void {
    if (!this.open()) this.deferred = true
  }

  /** 미뤄 둔 열기를 거둔다. */
  cancel(): void {
    this.deferred = false
  }

  /**
   * 온보딩 단계가 설정 틀에게 받은 열기 동작을 건다. 미뤄 둔 열기가 있으면 곧바로 연다.
   * @param opener - 모델 탭을 여는 동작.
   * @returns 거는 것을 푸는 함수.
   */
  attach(opener: () => void): () => void {
    this.opener = opener
    if (this.deferred) {
      this.deferred = false
      opener()
    }
    return () => {
      if (this.opener === opener) this.opener = undefined
    }
  }
}

/** {@link ProviderSettingsStep}이 주입받는 것. */
export interface ProviderSettingsStepInjected {
  /** 이 플러그인의 문. */
  door: ProviderSettingsDoor
}

/** `settings.onboarding` 단계의 props. */
export type ProviderSettingsStepProps = PropsRuntime<'settings.onboarding'> & InjectFace<ProviderSettingsStepInjected>

/**
 * 아무것도 그리지 않는 `settings.onboarding` 단계. 설정 틀이 주는 `openSection`을 문에 걸어 두기만 하고
 * 스스로 끝내지 않는다(순서가 맨 뒤라 다른 단계를 막지 않는다).
 * @param props - 설정 틀의 단계 몫과 주입된 문.
 * @returns null.
 */
export function ProviderSettingsStep(props: ProviderSettingsStepProps): null {
  const { openSection, door } = props
  useEffect(() => door.attach(() => { openSection(MODELS_SECTION) }), [door, openSection])
  return null
}

/**
 * `window.moran`(Desktop 작업 창의 MoRan 다리)에서 이 실행이 로그인 없이 열렸는지 읽는다.
 * 다리의 전역 타입은 `desktop-shell`이 선언하므로 여기서는 꼴을 확인하며 읽는다.
 * @param host - 다리가 달린 전역 객체(`window`).
 * @returns 다리가 있고 `account()`가 null을 주면 true. 다리가 없거나(브라우저) 읽기를 거절하면 false.
 */
export async function readLocalMode(host: object): Promise<boolean> {
  const bridge: unknown = Reflect.get(host, 'moran')
  if (typeof bridge !== 'object' || bridge === null || !('account' in bridge) || typeof bridge.account !== 'function') return false
  try {
    const account: unknown = await Reflect.apply(bridge.account, bridge, [])
    return account === null
  } catch (error: unknown) {
    // 주 프로세스는 믿지 못할 창의 요청만 거절한다. 그런 창에는 첫 안내를 띄우지 않는다.
    console.error('moran-model-picker: account bridge failed', error)
    return false
  }
}

/** {@link guideFirstRun}이 보는 값과 문. */
export interface FirstRunSources {
  /** Host 카탈로그. */
  catalog: Observable<CatalogState>
  /** 모델 탭이 등록돼 있는지. */
  providerSettings: Observable<boolean>
  /** 모델 탭을 여는 문. */
  door: ProviderSettingsDoor
}

/**
 * 로그인 없이 연 실행의 첫 안내: 카탈로그를 처음 받았을 때 모델도 불러오지 못한 프로바이더도 없고
 * 모델 탭이 등록돼 있으면 모델 탭을 한 번 연다. 모델이 생기면 미뤄 둔 열기를 거두고 그만 본다.
 * @param sources - 볼 값과 문.
 * @returns 보기를 그만두는 함수.
 */
export function guideFirstRun(sources: FirstRunSources): () => void {
  const { catalog, providerSettings, door } = sources
  let asked = false
  let stopped = false
  const disposers: (() => void)[] = []
  const stop = (): void => {
    stopped = true
    for (const dispose of disposers.splice(0)) dispose()
  }
  const settle = (): void => {
    if (stopped) return
    const state = catalog.getSnapshot()
    if (state.status !== 'ready' || state.value === null) return
    if (state.value.failures.length > 0 || state.value.groups.some(group => group.models.length > 0)) {
      door.cancel()
      stop()
      return
    }
    if (asked || !providerSettings.getSnapshot()) return
    asked = true
    door.openWhenPossible()
  }
  disposers.push(catalog.subscribe(settle), providerSettings.subscribe(settle))
  settle()
  return () => {
    door.cancel()
    stop()
  }
}
