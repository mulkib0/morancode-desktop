/**
 * 스튜디오 '점검' 탭(시안 `checksTab` · `chk`): 마지막 점검 줄과 '다시 점검', 경고 줄의 고침 단추. 아래 줄은 배포 잠금 문장과
 * '반에 배포' 단추다. 단추는 잠금이 `ready`이고 배포 창(U4)이 붙어 있을 때만 열린다. 본문과 아래 줄은 같은 점검 원천을 본다.
 */

import { useEffect, useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { CheckItem, CheckLock, LessonBundle, LessonId } from '@morancode/literacy/types'
import type { LiteracyT } from '../parts.tsx'
import { StudioIcon } from '../studio/icons.tsx'
import type { StudioBodyProps } from '../studio/registry.ts'
import studio from '../studio/Studio.module.css'
import type { CheckSource, CheckView } from './check-source.ts'
import css from './Tests.module.css'

/** '반에 배포' 창을 여는 곳(U4 `mountDeploy`가 돌려준다). 없으면 단추가 잠긴다. */
export interface DeployOpener {
  /**
   * 배포 창을 연다.
   * @param lessonId - 수업 폴더 이름.
   */
  open(lessonId: LessonId): void
}

/** 탭이 받는 것. */
export interface ChecksTabDeps {
  /** 수업마다 점검 원천. */
  readonly sourceFor: (lessonId: LessonId) => CheckSource
  /** 배포 창. 아직 붙지 않았으면 `undefined`. */
  readonly deploy: () => DeployOpener | undefined
  /** 지금 시각(ms). */
  readonly now: () => number
}

function useCheck(source: CheckSource): CheckView {
  return useSyncExternalStore(listener => source.view.subscribe(listener), () => source.view.getSnapshot())
}

/**
 * 점검한 때를 짧게 쓴다.
 * @param at - 점검한 때(ms).
 * @param now - 지금(ms).
 * @param t - 번역 함수.
 * @returns '방금' · 'N분 전' · 'N시간 전' · 'N일 전'.
 */
export function checkedAgo(at: number, now: number, t: LiteracyT): string {
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) return t('checks.ago.now')
  if (minutes < 60) return t('checks.ago.minutes', { count: minutes })
  const hours = Math.floor(minutes / 60)
  return hours < 24 ? t('checks.ago.hours', { count: hours }) : t('checks.ago.days', { count: Math.floor(hours / 24) })
}

/** 점검 줄 하나의 글. */
interface ItemText {
  readonly title: string
  readonly sub?: string
}

/**
 * 점검 줄의 글.
 * @param item - 점검 줄.
 * @param t - 번역 함수.
 * @returns 제목과 덧붙임.
 */
export function checkItemText(item: CheckItem, t: LiteracyT): ItemText {
  switch (item.code) {
    case 'activities-staged': return { title: t('check.activities-staged', { count: item.count }) }
    case 'activities-missing': return { title: t('check.activities-missing') }
    case 'rubric-linked': return { title: t('check.rubric-linked', { count: item.count }) }
    case 'rubric-missing': return { title: t('check.rubric-missing') }
    case 'rubric-unlinked': return { title: t('check.rubric-unlinked', { criterion: item.criterion }), sub: t('check.rubric-unlinked.sub', { domain: t(`domain.${item.domain}`) }) }
    case 'tools-in-scope': return { title: t('check.tools-in-scope') }
    case 'tool-off': {
      const tool = t(`studio.scope.tool.${item.tool}`)
      return { title: t('check.tool-off', { activity: item.activity, name: item.name, tool }), sub: t('check.tool-off.sub', { tool }) }
    }
    case 'write-read-only': return { title: t('check.write-read-only') }
    case 'diagnostic': {
      const { diagnostic } = item
      return { title: `${diagnostic.file}${diagnostic.line === undefined ? '' : `:${String(diagnostic.line)}`}`, sub: t(`diag.${diagnostic.code}`) }
    }
    case 'tests-passed': return { title: t('check.tests-passed', { count: item.count }), ...item.note === null ? {} : { sub: t('check.tests-passed.note', { say: item.note.say, reason: item.note.reason }) } }
    case 'test-failed': return { title: t('check.test-failed', { say: item.say }), sub: t('check.test-failed.sub', { expect: item.expect, reason: item.reason }) }
    case 'test-unjudged': return { title: t('check.test-unjudged', { say: item.say }), sub: t(`check.unjudged.${item.reason}`) }
    case 'tests-none': return { title: t('check.tests-none'), sub: t('check.tests-none.sub') }
    case 'tests-skipped': return { title: t('check.tests-skipped', { count: item.count }) }
  }
}

/**
 * 배포 잠금 문장.
 * @param lock - 잠금. 아직 읽지 못했으면 `null`.
 * @param t - 번역 함수.
 * @returns 아래 줄 글.
 */
export function lockText(lock: CheckLock | null, t: LiteracyT): string {
  if (lock === null) return t('studio.loading')
  switch (lock.state) {
    case 'warnings': return t('lock.warnings', { count: lock.warnings })
    case 'unchecked': return t('lock.unchecked')
    case 'stale': return t('lock.stale')
    case 'tests-pending': return t('lock.tests-pending')
    case 'ready': return t('lock.ready')
  }
}

function CheckRow({ item, bundle, source, busy, t }: {
  readonly item: CheckItem
  readonly bundle: LessonBundle
  readonly source: CheckSource
  readonly busy: boolean
  readonly t: LiteracyT
}): ReactNode {
  const text = checkItemText(item, t)
  const icon = item.kind === 'ok' ? 'checkC' : 'alert'
  return (
    <li className={css.item} data-kind={item.kind}>
      <StudioIcon name={icon} size={16} />
      <span>{text.title}</span>
      {text.sub === undefined ? null : <small>{text.sub}</small>}
      {item.code === 'tool-off' && bundle.activities.some(activity => activity.order === item.activity) ? (
        <div className={css.actions}>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => { void source.fix({ activity: item.activity, tool: item.tool, action: 'remove' }) }}>
            {t('check.fix.remove')}
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => { void source.fix({ activity: item.activity, tool: item.tool, action: 'enable' }) }}>
            {t('check.fix.enable', { tool: t(`studio.scope.tool.${item.tool}`) })}
          </Button>
        </div>
      ) : null}
    </li>
  )
}

/**
 * '점검' 탭의 본문과 아래 줄을 만든다.
 * @param deps - 점검 원천 · 배포 창 · 시계.
 * @returns 본문과 아래 줄 컴포넌트.
 */
export function createChecksTab(deps: ChecksTabDeps): {
  readonly Body: ComponentType<StudioBodyProps>
  readonly Status: ComponentType<StudioBodyProps>
} {
  function ChecksBody({ draft, bundle, t }: StudioBodyProps): ReactNode {
    const source = deps.sourceFor(draft.detail.summary.id)
    // 수업 파일이 바뀔 때마다 다시 읽어 잠금이 `stale`로 바뀌게 한다. 아래 줄은 같은 원천을 본다.
    useEffect(() => { void source.refresh() }, [source, draft.revision])
    const view = useCheck(source)
    const report = view.status?.report ?? null
    const meta = report === null ? t('checks.never') : `${checkedAgo(report.checkedAt, deps.now(), t)} · v${bundle.manifest.version}`
    return (
      <>
        <div className={studio.title}>
          <b>{t('checks.title')}</b>
          <span className={studio.spacer}>{meta}</span>
          <Button variant="outline" size="sm" disabled={view.running} onClick={() => { void source.run() }}>
            {report === null ? t('checks.run') : t('checks.rerun')}
          </Button>
        </div>
        {view.running ? <p className={studio.notice} role="status">{t('checks.running', { count: bundle.tests.length })}</p> : null}
        {view.error === null ? null : <p className={studio.notice} role="alert">{t('checks.failed')}</p>}
        {report === null ? null : (
          <ul className={css.chk} aria-label={t('checks.title')}>
            {report.items.map((item, index) => (
              <CheckRow key={index} item={item} bundle={bundle} source={source} busy={view.running} t={t} />
            ))}
          </ul>
        )}
      </>
    )
  }
  function ChecksStatus({ draft, t }: StudioBodyProps): ReactNode {
    const lessonId = draft.detail.summary.id
    const view = useCheck(deps.sourceFor(lessonId))
    const lock = view.status?.gate ?? null
    const deploy = deps.deploy()
    return (
      <>
        <span className={css.status} role="status">{lockText(lock, t)}</span>
        <Button variant="primary" size="sm" disabled={lock?.state !== 'ready' || deploy === undefined} onClick={() => { (deploy as DeployOpener).open(lessonId) }}>
          {t('checks.deploy')}
        </Button>
      </>
    )
  }
  return { Body: ChecksBody, Status: ChecksStatus }
}
