/** 제출 묶음 만들기 · 자르기 규칙(`src/submit/bundle.ts`): 칸 대응, 학생이 뺀 칸, 서버 수 · 글 한도, 본문 크기 맞추기. */

import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { describe, expect, it } from 'vitest'
import type { LessonCard, LessonSessionState } from '../src/runtime/model.ts'
import {
  buildSubmissionBundle, CONDITIONS_MAX, fitSubmission, LIST_MAX, reflectionOf, SUBMISSION_PARTS, submissionBytes, submissionCounts,
  TEXT_MAX, TRANSCRIPT_MAX,
} from '../src/submit/bundle.ts'

const ACTIVITIES = ['01-예측', '02-질문', '03-검증', '04-기준', '05-돌아보기'].map((id, index) => ({
  order: index + 1, id, name: id, description: '', kind: 'reflect' as const, domains: ['d1' as const], stage: 0, card: '', prompt: '',
}))

function state(cards: readonly { activity: number; card: LessonCard }[]): LessonSessionState {
  return {
    binding: { activities: ACTIVITIES } as Partial<LessonSessionState['binding']>,
    cards: cards.map((entry, index) => ({ ...entry, time: index })),
  } as Pick<LessonSessionState, 'binding' | 'cards'> as LessonSessionState
}

function hint(seq: number, text: string): SessionEvent {
  return { type: 'literacy/hint', seq, time: Date.UTC(2026, 11, 2, 0, 0, seq), data: { text } } as Pick<SessionEvent, 'type' | 'seq' | 'time' | 'data'> as SessionEvent
}

describe('submission bundle', () => {
  it('maps every card kind to its contract field, keeps only checked parts, and caps lists and text at the server limits', () => {
    const long = 'x'.repeat(TEXT_MAX.question + 10)
    const lessonState = state([
      { activity: 1, card: { kind: 'prediction', text: '예측' } },
      { activity: 2, card: { kind: 'question-refine', questionA: long, questionB: 'B', conditions: Array(CONDITIONS_MAX + 3).fill('evidence'), difference: '근거가 붙었다' } },
      { activity: 3, card: { kind: 'verification', claims: Array.from({ length: LIST_MAX + 2 }, (_, index) => ({
        text: `주장 ${String(index)}`, verdict: 'wrong' as const, source: { material: '자료/a.pdf', page: null }, reason: '틀림',
      })), rewrite: '고침' } },
      { activity: 4, card: { kind: 'criteria-check', results: [{ criterion: '버튼이 있다', met: true }, { criterion: '평균을 낸다', met: false }] } },
      { activity: 5, card: { kind: 'reflection', answers: [{ prompt: '무엇을?', text: '출처' }, { prompt: '다음엔?', text: '쪽수' }] } },
      { activity: 1, card: { kind: 'comparison', unexpected: ['a'], toCheck: [] } },
    ])
    expect(submissionCounts(lessonState)).toEqual({
      predictions: 1, questionComparisons: 1, verifications: 1, claims: LIST_MAX + 2, criteriaChecks: 1, reflection: true,
    })
    const { bundle, omittedMessages } = buildSubmissionBundle({ state: lessonState, events: [hint(1, '힌트')], transcript: false, parts: SUBMISSION_PARTS, sessionId: 's' })
    expect(omittedMessages).toBe(0)
    expect(bundle.transcript).toEqual([])
    expect(bundle.questionComparisons).toEqual([{
      activityId: '02-질문', questionA: 'x'.repeat(TEXT_MAX.question), questionB: 'B', conditions: Array(CONDITIONS_MAX).fill('evidence'), note: '근거가 붙었다',
    }])
    expect(bundle.verifications[0]?.claims).toHaveLength(LIST_MAX)
    expect(bundle.verifications[0]?.claims[0]).toEqual({ text: '주장 0', verdict: 'contradicted', evidence: '자료/a.pdf', reason: '틀림' })
    expect(bundle.criteriaChecks).toEqual([{ activityId: '04-기준', criteria: [{ text: '버튼이 있다', met: true }, { text: '평균을 낸다', met: false }] }])
    expect(bundle.reflection).toBe('무엇을?\n출처\n\n다음엔?\n쪽수')
    expect(reflectionOf(state([]))).toBe('')

    const none = buildSubmissionBundle({ state: lessonState, events: [], transcript: false, parts: [], sessionId: 's' }).bundle
    expect(none).toEqual({ transcript: [], predictions: [], questionComparisons: [], verifications: [], criteriaChecks: [], reflection: '' })
  })

  it('keeps the newest transcript messages within the server count', () => {
    const events = Array.from({ length: TRANSCRIPT_MAX + 3 }, (_, index) => hint(index, `힌트 ${String(index)}`))
    const { bundle, omittedMessages } = buildSubmissionBundle({ state: state([]), events, transcript: true, parts: [], sessionId: 's' })
    expect(omittedMessages).toBe(3)
    expect(bundle.transcript).toHaveLength(TRANSCRIPT_MAX)
    expect(bundle.transcript[0]).toEqual({ at: new Date(Date.UTC(2026, 11, 2, 0, 0, 3)).toISOString(), role: 'teacher_hint', text: '힌트 3' })
  })

  it('fits the request body by dropping the oldest messages, and reports what still does not fit', () => {
    const events = [hint(1, '가'.repeat(100)), hint(2, '나'.repeat(100)), hint(3, '다')]
    const { bundle } = buildSubmissionBundle({ state: state([]), events, transcript: true, parts: [], sessionId: 's' })
    const whole = submissionBytes(bundle)
    expect(fitSubmission(bundle, whole)).toEqual({ bundle, omittedMessages: 0, bytes: whole })
    const fitted = fitSubmission(bundle, whole - 1)
    expect(fitted.omittedMessages).toBe(1)
    expect(fitted.bundle.transcript.map(entry => entry.text)).toEqual(['나'.repeat(100), '다'])
    expect(fitted.bytes).toBeLessThanOrEqual(whole - 1)
    const empty = submissionBytes({ ...bundle, transcript: [] })
    expect(fitSubmission(bundle, empty)).toMatchObject({ omittedMessages: 3, bytes: empty })
    expect(fitSubmission(bundle, empty - 1).bytes).toBeGreaterThan(empty - 1)
  })
})
