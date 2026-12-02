/**
 * 돌아보기 활동 카드(시안 `#w11` `act(4, 4, '돌아보기', …)`): 활동 안내 글의 물음마다 글 칸, '남기기'.
 * 남기면 돌아보기 카드(`reflection`)를 남기고 활동을 마친다. 마친 뒤의 '선생님께 내기'는 입력창 위 내기 칸(`SubmitPanel.tsx`)이 그린다.
 */

import { useState, type ReactNode } from 'react'
import { ActivityFrame, SaveRow, TextField, useSave } from '../lesson/parts.tsx'
import type { LessonActivityViewProps } from '../lesson/registry.ts'
import { reflectionPrompts } from './model.ts'

/**
 * 돌아보기 카드.
 * @param props - 활동 카드 값.
 * @returns 카드.
 */
export function ReflectCard(props: LessonActivityViewProps): ReactNode {
  const { activity, state, t, actions } = props
  const prompts = reflectionPrompts(activity.card, activity.name)
  const [answers, setAnswers] = useState<readonly string[]>(() => prompts.map(() => ''))
  const save = useSave()
  const filled = prompts.every((_, index) => (answers[index] as string).trim() !== '')
  const onSave = async (): Promise<boolean> => {
    const card = { kind: 'reflection' as const, answers: prompts.map((prompt, index) => ({ prompt, text: (answers[index] as string).trim() })) }
    return await actions.submit(card) && await actions.advance()
  }
  return (
    <ActivityFrame
      n={activity.order}
      total={state.binding.activities.length}
      name={activity.name}
      domains={activity.domains}
      domainLabel={props.domainLabel}
      t={t}
    >
      {prompts.map((prompt, index) => (
        <TextField
          key={prompt}
          label={prompt}
          value={answers[index] as string}
          rows={3}
          onChange={(value) => { setAnswers(answers.map((answer, at) => at === index ? value : answer)) }}
        />
      ))}
      <SaveRow label={t('action.save')} disabled={!filled} save={save} onSave={onSave} t={t} />
    </ActivityFrame>
  )
}
