/**
 * 수업 편집 판의 기본 탭 다섯: 수업(`lesson.yml`) · 지침(`AGENTS.md`) · 활동(`activities/`) · 허용 범위(`scope.yml`) · 평가(`rubric.md`).
 * 시안 `lessonTab()` · `agentsTab()` · `activitiesTab()` · `scopeTab()` · `rubricTab()`을 옮겼다. 고친 값은 `edit`로 넘기고, 파일 쓰기는 원천이 맡는다.
 */

import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import type { DomainId, LessonDiagnostic, LessonToolId } from '@morancode/literacy/types'
import type { LiteracyT } from '../parts.tsx'
import { STUDIO_ACTIVITY_KINDS, STUDIO_DOMAINS, STUDIO_PERMISSIONS, STUDIO_TOOLS, STUDIO_VIEWS } from './catalog.ts'
import {
  addActivity, addCriterion, diagnosticsAt, insertRule, moveActivity, removeActivity, removeRule, toggleDomain, toggleFromRecord,
  withAlerts, withManifest, withPart, withRubricCell, withRule, withScope, withTool,
} from './edit.ts'
import { StudioIcon, type StudioIconName } from './icons.tsx'
import type { StudioBodyProps } from './registry.ts'
import css from './Studio.module.css'

/**
 * 영역 꼬리표.
 * @param props - 영역과 번역 함수.
 * @returns 영역 색 꼬리표.
 */
export function StudioDomainTag({ domain, t }: { readonly domain: DomainId; readonly t: LiteracyT }): ReactNode {
  return <span className={`${css.dtag} ${css[domain]}`}>{t(`domain.${domain}`)}</span>
}

/**
 * 진단을 칸 옆에 보인다.
 * @param props - 진단과 번역 함수.
 * @returns 진단 줄들. 없으면 아무것도 그리지 않는다.
 */
export function DiagnosticNotes({ items, t }: { readonly items: readonly LessonDiagnostic[]; readonly t: LiteracyT }): ReactNode {
  return items.map((item, index) => (
    <p key={`${item.code}:${String(index)}`} className={css.diag} data-severity={item.severity} role={item.severity === 'error' ? 'alert' : undefined}>
      {t(`diag.${item.code}`)}{item.line === undefined ? '' : ` · ${t('studio.line', { line: item.line })}`}
    </p>
  ))
}

function PaneTitle({ name, file }: { readonly name: string; readonly file: string }): ReactNode {
  return <div className={css.title}><b>{name}</b><span>{file}</span></div>
}

/**
 * 수업 탭: 이름 · 대상 · 차시 · 영역 · 자료 · 성취기준.
 * @param props - 탭 본문 값.
 * @returns 탭 본문.
 */
export function LessonPane({ bundle, edit, diagnostics, t }: StudioBodyProps): ReactNode {
  const { manifest } = bundle
  const at = (field: string): readonly LessonDiagnostic[] => diagnosticsAt(diagnostics, 'lesson.yml', field)
  const count = (value: string): number => Math.max(1, Math.trunc(Number(value)) || 1)
  return (
    <>
      <PaneTitle name={manifest.name} file={t('studio.lesson.file', { version: manifest.version })} />
      <label className={css.field}>
        <span>{t('studio.lesson.name')}</span>
        <input
          className={css.box}
          value={manifest.name}
          onChange={(event) => { edit(withManifest(bundle, { name: event.target.value })) }}
        />
        <DiagnosticNotes items={at('name')} t={t} />
      </label>
      <div className={css.split}>
        <fieldset className={css.field}>
          <legend>{t('studio.lesson.target')}</legend>
          <div className={css.inline}>
            <input className={css.box} aria-label={t('create.grade')} value={manifest.grade} onChange={(event) => { edit(withManifest(bundle, { grade: event.target.value })) }} />
            <input className={css.box} aria-label={t('create.subject')} value={manifest.subject} onChange={(event) => { edit(withManifest(bundle, { subject: event.target.value })) }} />
          </div>
          <DiagnosticNotes items={[...at('grade'), ...at('subject')]} t={t} />
        </fieldset>
        <fieldset className={css.field}>
          <legend>{t('studio.lesson.sessions')}</legend>
          <div className={css.inline}>
            <input className={`${css.box} ${css.num}`} type="number" min={1} aria-label={t('studio.lesson.sessionCount')} value={manifest.sessions} onChange={(event) => { edit(withManifest(bundle, { sessions: count(event.target.value) })) }} />
            <input
              className={`${css.box} ${css.num}`}
              type="number"
              min={1}
              aria-label={t('studio.lesson.minutes')}
              placeholder={t('studio.lesson.minutes')}
              value={manifest.minutes ?? ''}
              onChange={(event) => {
                const { minutes: _minutes, ...rest } = manifest
                edit({ ...bundle, manifest: event.target.value === '' ? rest : { ...rest, minutes: count(event.target.value) } })
              }}
            />
          </div>
          <DiagnosticNotes items={[...at('sessions'), ...at('minutes')]} t={t} />
        </fieldset>
      </div>
      <fieldset className={css.field}>
        <legend>{t('studio.lesson.parts')}</legend>
        <div className={css.parts}>
          {/* 차시 수보다 긴 이름도 보여야 그 칸의 진단을 고칠 수 있다. */}
          {Array.from({ length: Math.max(manifest.sessions, manifest.parts?.length ?? 0) }, (_, index) => {
            const label = t('studio.lesson.part', { n: index + 1 })
            const notes = at(`parts[${String(index)}]`)
            return (
              <div key={index} className={css.part}>
                <span className={css.partNo} aria-hidden="true">{label}</span>
                <input
                  className={css.box}
                  aria-label={label}
                  aria-invalid={notes.some(item => item.severity === 'error') || undefined}
                  placeholder={manifest.name}
                  value={manifest.parts?.[index] ?? ''}
                  onChange={(event) => { edit(withPart(bundle, index, event.target.value)) }}
                />
                <DiagnosticNotes items={notes} t={t} />
              </div>
            )
          })}
        </div>
        {/* 칸 하나에 매이지 않는 진단(목록 꼴 등). */}
        <DiagnosticNotes items={diagnostics.filter(item => item.file === 'lesson.yml' && item.field === 'parts')} t={t} />
      </fieldset>
      <fieldset className={css.field}>
        <legend>{t('studio.lesson.domains')}</legend>
        <div className={css.chips}>
          {STUDIO_DOMAINS.map((domain) => {
            const on = manifest.domains.includes(domain)
            return (
              <button key={domain} type="button" className={css.cx} aria-pressed={on} onClick={() => { edit(toggleDomain(bundle, domain)) }}>
                {on ? <StudioIcon name="check" size={12} /> : null}{t(`domain.${domain}`)}
              </button>
            )
          })}
        </div>
        <DiagnosticNotes items={at('domains')} t={t} />
      </fieldset>
      <div className={css.field}>
        <span>{t('studio.lesson.materials')}</span>
        {bundle.materials.length === 0 ? <p className={css.notice}>{t('studio.lesson.materials.empty')}</p> : (
          <div className={css.chips}>
            {bundle.materials.map(file => (
              <span key={file} className={css.fchip}><StudioIcon name="file" size={14} /><span>{file.slice(file.indexOf('/') + 1)}</span></span>
            ))}
          </div>
        )}
      </div>
      <label className={css.field}>
        <span>{t('studio.lesson.standards')}</span>
        <textarea
          className={css.box}
          rows={2}
          placeholder={t('studio.lesson.standards.placeholder')}
          value={manifest.standards ?? ''}
          onChange={(event) => {
            const { standards: _standards, ...rest } = manifest
            edit({ ...bundle, manifest: event.target.value === '' ? rest : { ...rest, standards: event.target.value } })
          }}
        />
      </label>
    </>
  )
}

/**
 * 지침 탭: `AGENTS.md` 줄 번호 편집기. 판 밖에서 바뀐 줄을 강조한다.
 * Enter는 아래에 줄을 넣고, 빈 줄에서 Backspace는 그 줄을 뺀다.
 * @param props - 탭 본문 값.
 * @returns 탭 본문.
 */
export function AgentsPane({ bundle, edit, diagnostics, agentRules, t }: StudioBodyProps): ReactNode {
  const { agents } = bundle
  const offset = agents.title === undefined ? 0 : 2
  const keyDown = (index: number) => (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      edit(insertRule(bundle, index))
    } else if (event.key === 'Backspace' && event.currentTarget.value === '' && agents.rules.length > 1) {
      event.preventDefault()
      edit(removeRule(bundle, index))
    }
  }
  return (
    <>
      <PaneTitle name={t('studio.tab.agents')} file="AGENTS.md" />
      <DiagnosticNotes items={diagnosticsAt(diagnostics, 'AGENTS.md')} t={t} />
      <div className={css.editor} role="group" aria-label={t('studio.tab.agents')}>
        {agents.title === undefined ? null : (
          <>
            <div className={css.line}><span className={css.ln}>1</span><span className={css.heading}>{`# ${agents.title}`}</span></div>
            <div className={css.line}><span className={css.ln}>2</span><span /></div>
          </>
        )}
        {(agents.rules.length === 0 ? [''] : agents.rules).map((rule, index) => (
          <div key={index} className={css.line} data-agent={agentRules.includes(index)}>
            <span className={css.ln}>{offset + index + 1}</span>
            <span>{`${String(index + 1)}.`}</span>
            <input
              className={css.lineText}
              aria-label={t('studio.agents.rule', { number: index + 1 })}
              value={rule}
              onChange={(event) => {
                edit(withRule(agents.rules.length === 0 ? insertRule(bundle, -1) : bundle, index, event.target.value))
              }}
              onKeyDown={keyDown(index)}
            />
          </div>
        ))}
      </div>
    </>
  )
}

/**
 * 활동 탭: 끌어서 순서를 바꾸는 활동 목록과 '활동 더하기' 메뉴.
 * @param props - 탭 본문 값.
 * @returns 탭 본문.
 */
export function ActivitiesPane({ bundle, edit, diagnostics, t }: StudioBodyProps): ReactNode {
  const [menu, setMenu] = useState(false)
  const [dragging, setDragging] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const drop = (to: number): void => {
    if (dragging !== null) edit(moveActivity(bundle, dragging, to))
    setDragging(null)
    setOver(null)
  }
  return (
    <>
      <PaneTitle name={t('studio.tab.activities')} file={t('studio.activities.file', { count: bundle.activities.length })} />
      <DiagnosticNotes items={[...diagnosticsAt(diagnostics, 'stages.yml'), ...diagnosticsAt(diagnostics, 'activities/')]} t={t} />
      <ol className={css.alist} aria-label={t('studio.tab.activities')}>
        {bundle.activities.map((activity, index) => (
          <li
            key={activity.file}
            className={css.arow}
            draggable
            data-dragging={dragging === index}
            data-over={over === index && dragging !== index}
            onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; setDragging(index) }}
            onDragOver={(event) => { event.preventDefault(); setOver(index) }}
            onDrop={(event) => { event.preventDefault(); drop(index) }}
            onDragEnd={() => { setDragging(null); setOver(null) }}
          >
            <span className={css.grip} title={t('studio.activities.drag')}><StudioIcon name="grip" /></span>
            <span className={css.no}>{index + 1}</span>
            <span>{activity.name}</span>
            <span className={css.tags}>
              <span className={css.tag}>{activity.stage}</span>
              {activity.domains.map(domain => <StudioDomainTag key={domain} domain={domain} t={t} />)}
            </span>
            <button type="button" className={css.iconButton} aria-label={t('studio.activities.remove', { name: activity.name })} onClick={() => { edit(removeActivity(bundle, index)) }}>
              <StudioIcon name="close" size={14} />
            </button>
            <small>{activity.description}</small>
          </li>
        ))}
      </ol>
      <button type="button" className={css.addRow} aria-expanded={menu} onClick={() => { setMenu(!menu) }}>
        <StudioIcon name="plus" />{t('studio.activities.add')}
      </button>
      {menu ? (
        <div className={css.menu} role="menu" aria-label={t('studio.activities.add')}>
          {STUDIO_ACTIVITY_KINDS.map(([kind, domain]) => (
            <button
              key={kind}
              type="button"
              role="menuitem"
              className={css.menuItem}
              onClick={() => {
                edit(addActivity(bundle, kind, { name: t(`activity.${kind}`), description: t(`activity.${kind}.desc`) }))
                setMenu(false)
              }}
            >
              <StudioIcon name="target" size={15} />
              <span>{t(`activity.${kind}`)}</span>
              <StudioDomainTag domain={domain} t={t} />
              <small>{t(`activity.${kind}.desc`)}</small>
            </button>
          ))}
        </div>
      ) : null}
    </>
  )
}

/** 잠긴 칸(전체 권한 · 위험 신호 알림)의 변경 처리. 잠긴(disabled) 입력은 변경을 알리지 않는다. */
/* v8 ignore next */
function ignoreLocked(): void {}

const TOOL_ICONS: Readonly<Record<LessonToolId, StudioIconName>> = {
  'read-files': 'file',
  'write-files': 'pencil',
  'preview': 'eye',
  'web-search': 'globe',
  'run-commands': 'terminal',
}

function ToolRow(props: {
  readonly icon: StudioIconName
  readonly label: string
  readonly sub?: string
  readonly children: ReactNode
}): ReactNode {
  return (
    <div className={css.toolrow}>
      <StudioIcon name={props.icon} />
      <span>{props.label}</span>
      {props.sub === undefined ? null : <small>{props.sub}</small>}
      <span className={css.control}>{props.children}</span>
    </div>
  )
}

function Threshold(props: {
  readonly value: number | null
  readonly fallback: number
  readonly label: string
  readonly onChange: (value: number | null) => void
}): ReactNode {
  return (
    <>
      {props.value === null ? null : (
        <input
          className={`${css.box} ${css.num}`}
          type="number"
          min={1}
          aria-label={props.label}
          value={props.value}
          onChange={(event) => { props.onChange(Math.max(1, Math.trunc(Number(event.target.value)) || 1)) }}
        />
      )}
      <Switch checked={props.value !== null} label={props.label} onChange={(next) => { props.onChange(next ? props.fallback : null) }} />
    </>
  )
}

/**
 * 허용 범위 탭: 권한 · 도구 · 모델 · 답을 바로 주지 않기, 선생님이 보는 것, 알림.
 * @param props - 탭 본문 값.
 * @returns 탭 본문.
 */
export function ScopePane({ bundle, edit, diagnostics, t }: StudioBodyProps): ReactNode {
  const { scope } = bundle
  const { alerts } = scope
  return (
    <>
      <PaneTitle name={t('studio.tab.scope')} file="scope.yml" />
      <DiagnosticNotes items={diagnosticsAt(diagnostics, 'scope.yml')} t={t} />
      <fieldset className={css.field}>
        <legend className={css.boxHead}>{t('studio.scope.permission')}</legend>
        <div className={css.opts}>
          {STUDIO_PERMISSIONS.map(mode => (
            <label key={mode} className={css.opt}>
              <input
                type="radio"
                name="lesson-permission"
                checked={scope.permission === mode}
                disabled={mode === 'full'}
                onChange={mode === 'full' ? ignoreLocked : () => { edit(withScope(bundle, { permission: mode })) }}
              />
              <span>{t(`studio.scope.permission.${mode}`)}</span>
              <small>{t(`studio.scope.permission.${mode}.desc`)}</small>
            </label>
          ))}
        </div>
      </fieldset>
      <h5 className={css.boxHead}>{t('studio.scope.tools')}</h5>
      <div>
        {STUDIO_TOOLS.map(tool => (
          <ToolRow key={tool} icon={TOOL_ICONS[tool]} label={t(`studio.scope.tool.${tool}`)} {...tool === 'write-files' ? { sub: t('studio.scope.tool.write-files.desc') } : tool === 'web-search' ? { sub: t('studio.scope.tool.web-search.desc') } : {}}>
            <Switch checked={scope.tools[tool]} label={t(`studio.scope.tool.${tool}`)} onChange={(next) => { edit(withTool(bundle, tool, next)) }} />
          </ToolRow>
        ))}
      </div>
      <div className={css.setrow}>
        <div><span>{t('studio.scope.model')}</span><small>{t('studio.scope.model.desc')}</small></div>
        <span className={css.model}><StudioIcon name="lock" size={13} />{scope.model}</span>
      </div>
      <div className={css.setrow}>
        <div><span>{t('studio.scope.holdAnswers')}</span><small>{t('studio.scope.holdAnswers.desc')}</small></div>
        <Switch checked={scope.holdAnswers} label={t('studio.scope.holdAnswers')} onChange={(next) => { edit(withScope(bundle, { holdAnswers: next })) }} />
      </div>
      <fieldset className={css.field}>
        <legend className={css.boxHead}>{t('studio.scope.view')}</legend>
        <div className={css.opts}>
          {STUDIO_VIEWS.map(view => (
            <label key={view} className={css.opt}>
              <input type="radio" name="lesson-teacher-view" checked={scope.teacherView === view} onChange={() => { edit(withScope(bundle, { teacherView: view })) }} />
              <span>{t(`studio.scope.view.${view}`)}</span>
              <small>{t(`studio.scope.view.${view}.desc`)}</small>
            </label>
          ))}
        </div>
      </fieldset>
      <h5 className={css.boxHead}>{t('studio.scope.alerts')}</h5>
      <div>
        <ToolRow icon="alert" label={t('studio.scope.alert.risk')} sub={t('studio.scope.alert.risk.desc')}>
          <Switch checked label={t('studio.scope.alert.risk')} disabled title={t('studio.scope.alert.locked')} onChange={ignoreLocked} />
        </ToolRow>
        <ToolRow icon="hand" label={t('studio.scope.alert.repeated')} sub={alerts.repeatedAnswer === null ? t('studio.scope.alert.off') : t('studio.scope.alert.repeated.desc', { count: alerts.repeatedAnswer })}>
          <Threshold value={alerts.repeatedAnswer} fallback={3} label={t('studio.scope.alert.repeated')} onChange={(value) => { edit(withAlerts(bundle, { repeatedAnswer: value })) }} />
        </ToolRow>
        <ToolRow icon="clock" label={t('studio.scope.alert.idle')} sub={alerts.idleMinutes === null ? t('studio.scope.alert.off') : t('studio.scope.alert.idle.desc', { count: alerts.idleMinutes })}>
          <Threshold value={alerts.idleMinutes} fallback={10} label={t('studio.scope.alert.idle')} onChange={(value) => { edit(withAlerts(bundle, { idleMinutes: value })) }} />
        </ToolRow>
        <ToolRow icon="question" label={t('studio.scope.alert.help')} sub={t('studio.scope.alert.help.desc')}>
          <Switch checked={alerts.helpRequest} label={t('studio.scope.alert.help')} onChange={(next) => { edit(withAlerts(bundle, { helpRequest: next })) }} />
        </ToolRow>
      </div>
    </>
  )
}

/**
 * 평가 탭: 기준 · 영역 · 기초/중간/심화 표. '기록에서 채움'은 눌러서 바꾼다.
 * @param props - 탭 본문 값.
 * @returns 탭 본문.
 */
export function RubricPane({ bundle, edit, diagnostics, t }: StudioBodyProps): ReactNode {
  const levels = [t('level.basic'), t('level.intermediate'), t('level.advanced')] as const
  return (
    <>
      <PaneTitle name={t('studio.rubric.title')} file="rubric.md" />
      <DiagnosticNotes items={diagnosticsAt(diagnostics, 'rubric.md')} t={t} />
      {bundle.rubric.length === 0 ? <p className={css.notice}>{t('studio.rubric.empty')}</p> : (
        <div className={css.scrollX}>
          <table className={css.rubric}>
            <thead><tr><th>{t('studio.rubric.criterion')}</th>{levels.map(level => <th key={level}>{level}</th>)}</tr></thead>
            <tbody>
              {bundle.rubric.map((row, index) => (
                <tr key={index}>
                  <td>
                    <div className={css.criterion}>
                      <textarea className={css.cell} rows={1} aria-label={t('studio.rubric.criterion')} value={row.criterion} onChange={(event) => { edit(withRubricCell(bundle, index, 'criterion', event.target.value)) }} />
                      <StudioDomainTag domain={row.domain} t={t} />
                      <button type="button" className={css.auto} aria-pressed={row.fromRecord} onClick={() => { edit(toggleFromRecord(bundle, index)) }}>
                        {row.fromRecord ? <StudioIcon name="check" size={11} /> : null}{t('studio.rubric.fromRecord')}
                      </button>
                    </div>
                  </td>
                  {([0, 1, 2] as const).map(level => (
                    <td key={level}>
                      <textarea
                        className={css.cell}
                        rows={1}
                        aria-label={levels[level]}
                        value={row.levels[level]}
                        onChange={(event) => { edit(withRubricCell(bundle, index, level, event.target.value)) }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <button type="button" className={css.addRow} onClick={() => { edit(addCriterion(bundle, t('studio.rubric.newCriterion'))) }}>
        <StudioIcon name="plus" />{t('studio.rubric.add')}
      </button>
    </>
  )
}
