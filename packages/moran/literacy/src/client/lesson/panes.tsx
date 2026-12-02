/**
 * 오른쪽 판 수업 탭: 검증(시안 `verifyPanel()` · `claims()`), 기록(`timeline()`), AI가 한 일(`didPanel()`).
 * 셋 다 지금 대화의 projection `literacyLesson`을 읽고, 수업 대화가 아니면 빈 상태 글을 보인다.
 */

import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { sourceText, useDraft, VerdictBadge } from './cards-w8.tsx'
import { LessonIcon, type LessonIconName } from './icons.tsx'
import css from './Lesson.module.css'
import type { NS } from './locales.ts'
import {
  clockOf, didLine, latestCard, PLAN_TOOL, sameTranscript, SUMMARY_CATEGORIES, timelineOf, type LessonT, type ToolCategory,
} from './model.ts'
import type { LessonDrafts } from './registry.ts'
import { transcriptOf } from './transcript.ts'

/** 판 탭이 받는 주입 값. */
export interface LessonPaneInjected {
  /**
   * 대화 하나의 초안 저장소.
   * @param sessionId - 대화 id.
   * @returns 초안 저장소.
   */
  readonly draftsFor: (sessionId: SessionId) => LessonDrafts
  /**
   * 작업 폴더 파일을 연다.
   * @param sessionId - 대화 id.
   * @param path - 작업 폴더 상대 경로.
   */
  readonly openFile: (sessionId: SessionId, path: string) => void
}

/** 판 탭 전체 props. */
export type LessonPaneProps = PropsRuntime<'sidebar.right.pane.tab'> & InjectFace<LessonPaneInjected> & PropsLocale<typeof NS>

type PaneProps = Pick<LessonPaneProps, 'sessionId' | 'useProjection' | 't'>

function Empty({ t }: { readonly t: LessonT }): ReactNode {
  return <div className={`${css.root} ${css.pane}`}><p className={css.hint}>{t('tab.empty')}</p></div>
}

/**
 * 검증 탭: 나눈 주장 목록. 주장을 고르면 아래에 편집 칸이 열리고, 근거 자료가 있으면 그 자료를 미리보기로 연다.
 * @param props - slot props와 주입 값.
 * @returns 탭 몸.
 */
export function VerifyPane(props: PaneProps & Pick<LessonPaneProps, 'draftsFor' | 'openFile'>): ReactNode {
  const { t, sessionId } = props
  const state = props.useProjection('literacyLesson')
  const store = props.draftsFor(sessionId).verify
  const draft = useDraft(store)
  if (state === null || state === undefined) return <Empty t={t} />
  const open = (material: string): void => { props.openFile(sessionId, material) }
  return (
    <div className={`${css.root} ${css.pane}`} data-literacy-pane="verify">
      <h3 className={css.pTitle}><b>{t('tab.verify')}</b></h3>
      {draft === null
        ? <p className={css.hint}>{t('verify.waiting')}</p>
        : (
          <div className={css.claims}>
            {/* 시안 w8: 검증 탭은 주장 요약 카드만 둔다. 판정 · 근거 · 이유는 가운데 활동 카드에서 쓴다. */}
            {draft.claims.map((claim, index) => (
              <button
                key={index}
                type="button"
                className={`${css.claim} ${css.claimButton}${index === draft.selected ? ` ${css.sel}` : ''}`}
                aria-pressed={index === draft.selected}
                onClick={() => {
                  store.set({ ...draft, selected: index })
                  if (claim.material !== null) open(claim.material)
                }}
              >
                <span className={css.claimTop}>
                  <span className={css.claimNo}>{t('verify.claim', { n: index + 1 })}</span>
                  <span className={css.claimText}>{claim.text}</span>
                </span>
                <span className={css.claimFoot}>
                  <VerdictBadge verdict={claim.verdict} t={t} />
                  {claim.verdict !== null
                    ? <><LessonIcon name="clip" size={13} /><span>{sourceText(claim, t)}</span></>
                    : index === draft.selected && <span>{t('verify.finding')}</span>}
                </span>
              </button>
            ))}
          </div>
        )}
    </div>
  )
}

/**
 * 기록 탭: 이정표 타임라인.
 * @param props - slot props.
 * @returns 탭 몸.
 */
export function RecordPane(props: PaneProps): ReactNode {
  const { t } = props
  const state = props.useProjection('literacyLesson')
  if (state === null || state === undefined) return <Empty t={t} />
  const lines = timelineOf(state, t)
  return (
    <div className={`${css.root} ${css.pane}`} data-literacy-pane="record">
      <h3 className={css.pTitle}><b>{t('record.title')}</b><span>{t('record.count', { count: lines.length })}</span></h3>
      {lines.length === 0
        ? <p className={css.hint}>{t('record.empty')}</p>
        : (
          <ol className={css.tl}>
            {lines.map((line, index) => (
              <li key={index} className={css.tlItem}>
                <time dateTime={new Date(line.time).toISOString()}>{clockOf(line.time)}</time>
                <span className={css.dot} aria-hidden="true" />
                <div className={css.tx}><span>{line.title}</span>{line.detail !== '' && <small>{line.detail}</small>}</div>
              </li>
            ))}
          </ol>
        )}
    </div>
  )
}

/** 갈래 → 아이콘. */
const CATEGORY_ICONS: Readonly<Record<ToolCategory, LessonIconName>> = {
  read: 'file',
  write: 'pencil',
  edit: 'pencil',
  preview: 'eye',
  search: 'globe',
  run: 'terminal',
  other: 'tool',
}

/**
 * AI가 한 일 탭: 이 수업 대화의 도구 호출을 쉬운 말로. 승인한 계획(완료 기준 카드의 계획 줄)에 없던 파일을 쓰면 '계획에 없음'.
 * @param props - slot props.
 * @returns 탭 몸.
 */
export function DidPane(props: PaneProps & Pick<LessonPaneProps, 'useChat' | 'openFile'>): ReactNode {
  const { t } = props
  const state = props.useProjection('literacyLesson')
  const transcript = props.useChat(transcriptOf, sameTranscript)
  if (state === null || state === undefined) return <Empty t={t} />
  const plans = state.binding.activities.flatMap((activity) => {
    const card = latestCard(state, activity.order, 'criteria-plan')
    return card === undefined || !card.card.approved ? [] : [card.card.plan.join('\n')]
  })
  const plan = plans.length === 0 ? null : plans.join('\n')
  // 계획 내기(`exit_plan_mode`)는 일이 아니라 승인 절차라 목록 · 횟수에서 뺀다(시안 '도구 호출 4번').
  const lines = transcript.tools.filter(call => call.name !== PLAN_TOOL).map(call => didLine(call, plan))
  const counts = new Map<ToolCategory, number>()
  for (const line of lines) {
    const category = line.category === 'edit' ? 'write' : line.category
    counts.set(category, (counts.get(category) ?? 0) + 1)
  }
  return (
    <div className={`${css.root} ${css.pane}`} data-literacy-pane="did">
      <h3 className={css.pTitle}><b>{t('did.title')}</b><span>{t('did.summary', { count: lines.length })}</span></h3>
      <div className={css.rowWrap}>
        {SUMMARY_CATEGORIES.map(category => <span key={category} className={css.pill}>{t(`did.count.${category}`, { count: counts.get(category) ?? 0 })}</span>)}
      </div>
      {lines.length === 0
        ? <p className={css.hint}>{t('did.empty')}</p>
        : (
          <ol className={css.did}>
            {lines.map((line, index) => (
              <li key={index} className={css.didItem}>
                <LessonIcon name={CATEGORY_ICONS[line.category]} size={16} />
                <span className={css.didText}>
                  {line.category === 'other' ? t('did.other', { name: line.name }) : t(`did.${line.category}`)}
                  {line.unplanned && <span className={`${css.vd} ${css.checkSource}`}>{t('did.unplanned')}</span>}
                </span>
                <span className={css.didTime}>{clockOf(line.time)}</span>
                {line.target !== '' && (
                  <small>
                    <Button variant="ghost" size="sm" onClick={() => { props.openFile(props.sessionId, line.target) }}>{line.target}</Button>
                  </small>
                )}
              </li>
            ))}
          </ol>
        )}
    </div>
  )
}
