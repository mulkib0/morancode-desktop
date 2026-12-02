/**
 * 스튜디오 '시험' 탭(시안 `testsTab`): `tests.yml`의 시험 문장 목록과 '시험 문장 더하기'. 더한 문장은 판의 `edit`로 파일에 쓴다.
 */

import { useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { StudioIcon } from '../studio/icons.tsx'
import type { StudioBodyProps } from '../studio/registry.ts'
import studio from '../studio/Studio.module.css'
import css from './Tests.module.css'

/**
 * 시험 문장 목록과 더하기.
 * @param props - 판 본문 속성.
 * @returns 탭 본문.
 */
export function TestsPane({ bundle, edit, t }: StudioBodyProps): ReactNode {
  const [adding, setAdding] = useState(false)
  const [say, setSay] = useState('')
  const [expect, setExpect] = useState('')
  const [added, setAdded] = useState<number | null>(null)
  const ready = say.trim() !== '' && expect.trim() !== ''
  const add = (): void => {
    edit({ ...bundle, tests: [...bundle.tests, { say: say.trim(), expect: expect.trim() }] })
    setAdded(bundle.tests.length)
    setSay('')
    setExpect('')
    setAdding(false)
  }
  return (
    <>
      <div className={studio.title}><b>{t('tests.title')}</b><span>tests.yml</span></div>
      {bundle.tests.length === 0 ? <p className={studio.notice}>{t('tests.empty')}</p> : (
        <ul className={css.list} aria-label={t('tests.title')}>
          {bundle.tests.map((test, index) => (
            <li key={index} className={css.li} data-current={index === added}>
              <div><span>{`“${test.say}”`}</span><small>{test.expect}</small></div>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <div className={css.form}>
          <input className={css.box} aria-label={t('tests.say')} placeholder={t('tests.say')} value={say} onChange={(event) => { setSay(event.target.value) }} />
          <input className={css.box} aria-label={t('tests.expect')} placeholder={t('tests.expect')} value={expect} onChange={(event) => { setExpect(event.target.value) }} />
          <div className={`${css.actions} ${css.end}`}>
            <Button variant="ghost" size="sm" onClick={() => { setAdding(false) }}>{t('tests.cancel')}</Button>
            <Button variant="primary" size="sm" disabled={!ready} onClick={add}>{t('tests.save')}</Button>
          </div>
        </div>
      ) : (
        <div>
          <Button variant="outline" size="sm" icon={<StudioIcon name="plus" size={14} />} onClick={() => { setAdding(true) }}>{t('tests.add')}</Button>
        </div>
      )}
    </>
  )
}
