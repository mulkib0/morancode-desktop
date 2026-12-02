/**
 * '반 전체에 적용' 창(시안 `#w10` 4단계): AI 멈추기 · 활동 N으로 함께 넘어가기 · 도구 잠깐 켜기 가운데 하나를 골라 보낸다.
 * 이미 걸린 것(AI 멈춤 · 켠 도구)은 고를 수 없고, 거두기는 머리 줄의 적용 상태 칩이 맡는다.
 */

import { useState, type ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ClassLessonSummary, ClassState, LessonToolId, LiveStudent } from '@morancode/literacy/types'
import css from './Live.module.css'
import { activityOf, gotoKey, grantableTools, suggestedActivity, type ApplyChoice, type ClassControlRequest, type LiveT } from './model.ts'

/**
 * 반 전체 적용 창.
 * @param props - 요약 · 학생 · 지금 상태 · 도구 이름 · 보내기 · 닫기.
 * @returns 창.
 */
export function ApplyDialog(props: {
  readonly summary: ClassLessonSummary | null
  readonly students: readonly LiveStudent[]
  readonly state: ClassState
  readonly t: LiveT
  readonly toolLabel: (tool: LessonToolId) => string
  /** 지시를 보낸다. 실패하면 보일 글, 됐으면 `null`. */
  readonly onApply: (request: ClassControlRequest) => Promise<string | null>
  readonly onClose: () => void
}): ReactNode {
  const { t, summary, state } = props
  const activities = summary?.activities ?? []
  const tools = grantableTools(summary, state)
  const [choice, setChoice] = useState<ApplyChoice | null>(state.aiPaused ? null : 'pause')
  const [activityId, setActivityId] = useState(() => suggestedActivity(summary, props.students))
  const [tool, setTool] = useState<LessonToolId | undefined>(tools[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const activity = activityOf(summary, activityId)

  const requests: Readonly<Record<ApplyChoice, ClassControlRequest | null>> = {
    pause: { type: 'pause_ai' },
    goto: activityId === null ? null : { type: 'goto_activity', activityId },
    tool: tool === undefined ? null : { type: 'tool_on', tool },
  }
  const ready = choice === null ? null : requests[choice]

  const apply = async (request: ClassControlRequest): Promise<void> => {
    setBusy(true)
    const failure = await props.onApply(request)
    setBusy(false)
    setError(failure)
    if (failure === null) props.onClose()
  }

  return (
    <Modal
      open
      className={String(css.dialog)}
      title={t('apply.title')}
      closeLabel={t('panel.close')}
      onClose={props.onClose}
      footer={(
        <>
          <Button variant="outline" onClick={props.onClose}>{t('apply.cancel')}</Button>
          <Button variant="primary" disabled={ready === null || busy} onClick={ready === null ? undefined : () => { void apply(ready) }}>{t('apply.submit')}</Button>
        </>
      )}
    >
      <div className={`${css.root} ${css.opts}`} role="radiogroup" aria-label={t('apply.title')}>
        <label className={css.opt}>
          <input type="radio" name="literacy-apply" checked={choice === 'pause'} disabled={state.aiPaused} onChange={() => { setChoice('pause') }} />
          <span>{t('apply.pause')}</span>
          <span className={css.desc}>{t('apply.pause.desc')}</span>
        </label>
        <label className={css.opt}>
          <input type="radio" name="literacy-apply" checked={choice === 'goto'} disabled={activityId === null} onChange={() => { setChoice('goto') }} />
          <span>{activity === null ? t('apply.goto', { order: '–' }) : t(gotoKey(activity.order), { order: activity.order })}</span>
          {activity === null ? null : <span className={css.desc}>{t('apply.goto.desc', { name: activity.title })}</span>}
          {activityId === null || choice !== 'goto' ? null : (
            <select aria-label={t('apply.activity')} value={activityId} onChange={(event) => { setActivityId(event.target.value) }}>
              {activities.map((item, index) => <option key={item.id} value={item.id}>{`${String(index + 1)}. ${item.title}`}</option>)}
            </select>
          )}
        </label>
        <label className={css.opt}>
          <input type="radio" name="literacy-apply" checked={choice === 'tool'} disabled={tools.length === 0} onChange={() => { setChoice('tool') }} />
          <span>{t('apply.tool', { tool: tool === undefined ? '–' : props.toolLabel(tool) })}</span>
          <span className={css.desc}>{t('apply.tool.desc')}</span>
          {tools.length < 2 || choice !== 'tool' ? null : (
            <select aria-label={t('apply.toolPick')} value={tool} onChange={(event) => { setTool(event.target.value as LessonToolId) }}>
              {tools.map(item => <option key={item} value={item}>{props.toolLabel(item)}</option>)}
            </select>
          )}
        </label>
        {error === null ? null : <p className={css.error} role="alert">{error}</p>}
      </div>
    </Modal>
  )
}
