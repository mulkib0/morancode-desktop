/**
 * 오른쪽 판 탭 `literacyStudio`의 본문: 대화의 작업 폴더가 수업 묶음 루트 아래 수업 폴더이면 그 수업을 편집한다.
 * 탭 줄은 등록식 탭 목록(`registry.ts`)을, 아래 줄은 저장 상태와 탭의 단계 단추를 그린다.
 */

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { LessonDiagnostic, LessonId } from '@morancode/literacy/types'
import type { HubSnapshot } from '../hub-source.ts'
import type { LiteracyT } from '../parts.tsx'
import { StudioIcon } from './icons.tsx'
import { DiagnosticNotes } from './panes.tsx'
import type { StudioActions, StudioTabDefinition } from './registry.ts'
import { createStudioSource, type StudioRemote, type StudioSave, type StudioSnapshot, type StudioSource, type StudioTiming } from './source.ts'
import css from './Studio.module.css'

/** 탭 등록이 주입하는 값. */
export interface StudioPaneInjected {
  /** 탭 목록과 허브 스냅숏(수업 묶음 루트를 읽는다). */
  readonly hooks: {
    readonly studioTabs: HostObservable<readonly StudioTabDefinition[]>
    readonly hub: HostObservable<HubSnapshot>
    readonly studioActions: HostObservable<StudioActions>
    readonly studioFocus: HostObservable<{ readonly tab: string; readonly seq: number } | null>
  }
  /** 허브 스냅숏을 다시 읽는다. */
  readonly refreshHub: () => void
  /** Remote `literacyAuthoring`. */
  readonly remote: StudioRemote
  /** 시간 설정. */
  readonly timing: StudioTiming
}

/** 본문 속성. */
export type StudioPaneProps = PropsRuntime<'sidebar.right.pane.tab'> & InjectFace<StudioPaneInjected> & PropsLocale<'literacy'>

/** 학생으로 시험하는 대화의 작업 폴더가 놓이는 곳(Host `TEST_WORK_DIR`, 수업 묶음 루트 아래). */
export const TEST_WORK_FOLDER = '.test-work'

/**
 * 작업 폴더 경로가 수업 묶음 루트 바로 아래 폴더(수업 제작 대화)나 `.test-work/<수업>`(학생으로 시험하는 대화)이면 그 수업 폴더 이름.
 * @param cwd - 대화의 작업 폴더.
 * @param root - 선생님 수업 묶음 루트.
 * @returns 수업 폴더 이름, 아니면 `null`.
 */
export function lessonIdOf(cwd: string, root: string): LessonId | null {
  const trim = (path: string): string => path.replaceAll('\\', '/').replace(/\/{2,}/g, '/').replace(/\/+$/, '')
  const base = `${trim(root)}/`
  const path = trim(cwd)
  if (!path.startsWith(base)) return null
  const rest = path.slice(base.length)
  const id = rest.startsWith(`${TEST_WORK_FOLDER}/`) ? rest.slice(TEST_WORK_FOLDER.length + 1) : rest
  return id === '' || id.includes('/') || id.startsWith('.') ? null : id as LessonId
}

/**
 * 오른쪽 판의 수업 편집.
 * @param props - 슬롯 속성.
 * @returns 판 본문.
 */
export function StudioPane(props: StudioPaneProps): ReactNode {
  const { sessionId, t, refreshHub } = props
  const cwd = props.useSessions(state => state.byId[sessionId]?.cwd)
  const root = props.useHub(hub => hub.kind === 'ready' && hub.account.role !== 'student' ? hub.listing.root : null)
  useEffect(() => { if (root === null) refreshHub() }, [root, refreshHub])
  const id = cwd === undefined || root === null ? null : lessonIdOf(cwd, root)
  if (id === null) {
    return <div className={css.studio}><div className={css.body}><p className={css.notice}>{root === null ? t('studio.loading') : t('studio.notLesson')}</p></div></div>
  }
  return <StudioEditor key={id} id={id} {...props} />
}

function SaveState({ save, now, t }: { readonly save: StudioSave; readonly now: number; readonly t: LiteracyT }): ReactNode {
  switch (save.kind) {
    case 'saved': return <span className={css.spacer}>{save.at !== null && now - save.at < 60_000 ? t('studio.saved.now') : t('studio.saved')}</span>
    case 'saving': return <span className={css.spacer}>{t('studio.saving')}</span>
    case 'invalid': return <span className={css.spacer} role="alert">{t('studio.save.invalid')}</span>
    case 'failed': return <span className={css.spacer} role="alert">{t('studio.save.failed')}</span>
  }
}

/** 원천을 만들기 전에 보이는 스냅숏. */
const IDLE_SNAPSHOT: StudioSnapshot = { kind: 'loading' }
const IDLE = { subscribe: (): (() => void) => () => undefined, getSnapshot: (): StudioSnapshot => IDLE_SNAPSHOT }

function StudioEditor(props: StudioPaneProps & { readonly id: LessonId }): ReactNode {
  const { id, remote, timing, t } = props
  const actions = props.useStudioActions(value => value)
  const [source, setSource] = useState<StudioSource | null>(null)
  useEffect(() => {
    const created = createStudioSource(remote, id, timing)
    setSource(created)
    return () => { void created.dispose() }
  }, [remote, id, timing])
  const tabs = props.useStudioTabs(list => list)
  const [selected, setSelected] = useState<string | undefined>(undefined)
  const focus = props.useStudioFocus(value => value)
  useEffect(() => { if (focus !== null) setSelected(focus.tab) }, [focus])
  const current = tabs.find(tab => tab.id === selected) ?? tabs[0]
  const store = source?.snapshot ?? IDLE
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return (
    <div className={css.studio}>
      <div className={css.tabs} role="tablist" aria-label={t('studio.title')}>
        {tabs.map(tab => (
          <button key={tab.id} type="button" role="tab" className={css.tab} aria-selected={tab === current} onClick={() => { setSelected(tab.id) }}>
            <StudioIcon name={tab.icon} size={14} />{tab.label(t)}
          </button>
        ))}
      </div>
      {snapshot.kind === 'loading' ? <div className={css.body}><p className={css.notice}>{t('studio.loading')}</p></div> : null}
      {snapshot.kind === 'failed' ? (
        <div className={css.body}>
          <p className={css.notice} role="alert">
            {t('studio.failed')}
            <Button variant="outline" size="sm" onClick={() => { void source?.reload() }}>{t('hub.retry')}</Button>
          </p>
        </div>
      ) : null}
      {snapshot.kind === 'ready' && source !== null && current !== undefined ? (() => {
        const invalid: readonly LessonDiagnostic[] = snapshot.save.kind === 'invalid' ? snapshot.save.diagnostics : []
        const diagnostics = [...snapshot.draft.detail.diagnostics, ...invalid]
        const { next, status: Status } = current
        return (
          <>
            <div className={css.body} role="tabpanel" aria-label={current.label(t)}>
              {snapshot.bundle === null ? (
                <>
                  <p className={css.notice}>{t('studio.broken')}</p>
                  {diagnostics.map((item, index) => (
                    <div key={index} className={css.field}><span>{item.file}</span><DiagnosticNotes items={[item]} t={t} /></div>
                  ))}
                </>
              ) : (
                <current.Body
                  draft={snapshot.draft}
                  bundle={snapshot.bundle}
                  edit={(bundle) => { source.edit(bundle) }}
                  diagnostics={diagnostics}
                  agentRules={snapshot.agentRules}
                  t={t}
                />
              )}
            </div>
            <div className={css.foot}>
              {Status === undefined || snapshot.bundle === null
                ? <SaveState save={snapshot.save} now={timing.now()} t={t} />
                : (
                  <Status
                    draft={snapshot.draft}
                    bundle={snapshot.bundle}
                    edit={(bundle) => { source.edit(bundle) }}
                    diagnostics={diagnostics}
                    agentRules={snapshot.agentRules}
                    t={t}
                  />
                )}
              {next === undefined ? null : (
                <Button variant="outline" size="sm" disabled={next.disabled?.(actions) === true} onClick={() => { next.run(setSelected, actions, snapshot.draft) }}>
                  {next.label(t)}
                </Button>
              )}
            </div>
          </>
        )
      })() : null}
    </div>
  )
}
