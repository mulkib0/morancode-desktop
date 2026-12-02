/**
 * 수업 대화 값의 zod 검증기. Remote로 들어오는 카드 · 반 전체 적용(wire 경계)과 projection 상태 · view(영속 경계)를 검증한다.
 * @module @morancode/literacy/runtime/schema
 */

import { brandString } from '@deepseek-ai/dsh-brand'
import { z, type ZodType } from 'zod'
import { ACTIVITY_KIND_IDS, DOMAIN_IDS, LESSON_TOOL_IDS, PERMISSION_CEILINGS, TEACHER_VIEWS } from '../bundle/catalog.ts'
import type { LessonId } from '../bundle/model.ts'
import type { TeacherControlAction } from '../classroom/model.ts'
import type { LessonCard, LessonSessionState } from './model.ts'

const text = z.string()
const nonEmpty = z.string().trim().min(1)
const order = z.number().int().min(1)
const tool = z.enum(LESSON_TOOL_IDS)

/** 학생이 남긴 카드. 글 칸은 앞뒤 공백을 지우고 비지 않아야 한다. */
export const lessonCardSchema: ZodType<LessonCard> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('prediction'), text: nonEmpty }).strict(),
  z.object({ kind: z.literal('comparison'), unexpected: z.array(nonEmpty), toCheck: z.array(nonEmpty) }).strict(),
  z.object({
    kind: z.literal('question-refine'),
    questionA: nonEmpty,
    questionB: nonEmpty,
    conditions: z.array(z.enum(['target', 'length', 'evidence', 'format'])),
    difference: text,
  }).strict(),
  z.object({
    kind: z.literal('verification'),
    claims: z.array(z.object({
      text: nonEmpty,
      verdict: z.enum(['supported', 'wrong', 'check-source']),
      source: z.object({ material: nonEmpty, page: z.number().int().min(1).nullable() }).strict().nullable(),
      reason: text,
    }).strict()).min(1),
    rewrite: text,
  }).strict(),
  z.object({
    kind: z.literal('work-division'),
    tasks: z.array(z.object({ task: nonEmpty, owner: z.enum(['me', 'together', 'ai']), reason: text }).strict()).min(1),
  }).strict(),
  z.object({ kind: z.literal('criteria-plan'), criteria: z.array(nonEmpty).min(1), plan: z.array(nonEmpty), approved: z.boolean() }).strict(),
  z.object({ kind: z.literal('criteria-check'), results: z.array(z.object({ criterion: nonEmpty, met: z.boolean() }).strict()).min(1) }).strict(),
  z.object({ kind: z.literal('reflection'), answers: z.array(z.object({ prompt: text, text: nonEmpty }).strict()).min(1) }).strict(),
])

/** 반 서비스가 받은 지시(서버 계약 `TeacherControlAction`). */
export const classControlActionSchema: ZodType<TeacherControlAction, TeacherControlAction> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hint'), text: z.string() }),
  z.object({ type: z.literal('pause_ai') }),
  z.object({ type: z.literal('resume_ai') }),
  z.object({ type: z.literal('goto_activity'), activityId: z.string() }),
  z.object({ type: z.literal('tool_on'), tool: z.string() }),
  z.object({ type: z.literal('tool_off'), tool: z.string() }),
  z.object({ type: z.literal('clear') }),
])

const domain = z.enum(DOMAIN_IDS)

const bindingSchema = z.object({
  lessonId: z.string().transform(value => brandString<LessonId>(value)),
  version: z.string(),
  digest: z.string(),
  mode: z.enum(['student', 'test']),
  excluded: z.boolean(),
  name: z.string(),
  grade: z.string(),
  subject: z.string(),
  rules: z.array(z.string()),
  stages: z.array(z.string()),
  activities: z.array(z.object({
    order,
    id: z.string(),
    name: z.string(),
    description: z.string(),
    kind: z.enum(ACTIVITY_KIND_IDS),
    domains: z.array(domain),
    stage: z.number().int().min(0),
    card: z.string(),
    prompt: z.string(),
  })),
  materials: z.array(z.string()),
  scope: z.object({
    permission: z.enum(PERMISSION_CEILINGS),
    tools: z.record(tool, z.boolean()),
    model: z.string(),
    holdAnswers: z.boolean(),
    teacherView: z.enum(TEACHER_VIEWS),
    alerts: z.object({ repeatedAnswer: z.number().nullable(), idleMinutes: z.number().nullable(), helpRequest: z.boolean() }),
  }),
  locks: z.object({
    agentPreset: z.string(),
    model: z.object({ provider: z.string(), model: z.string() }),
    ceiling: z.enum(PERMISSION_CEILINGS),
    tools: z.array(tool),
  }),
})

const timed = <T extends z.ZodType>(value: T) => z.object({ time: z.number(), value })

const milestoneSchema = z.union([
  z.object({ kind: z.literal('prediction'), time: z.number(), activity: order, text: z.string() }),
  z.object({ kind: z.literal('comparison'), time: z.number(), activity: order, unexpected: z.number(), toCheck: z.number() }),
  z.object({ kind: z.literal('question-refine'), time: z.number(), activity: order, conditions: z.array(z.enum(['target', 'length', 'evidence', 'format'])) }),
  z.object({
    kind: z.literal('verification'),
    time: z.number(),
    activity: order,
    counts: z.object({ 'supported': z.number(), 'wrong': z.number(), 'check-source': z.number() }),
  }),
  z.object({ kind: z.literal('work-division'), time: z.number(), activity: order, tasks: z.number() }),
  z.object({ kind: z.literal('criteria-plan'), time: z.number(), activity: order, criteria: z.number() }),
  z.object({ kind: z.literal('criteria-check'), time: z.number(), activity: order, met: z.number(), total: z.number() }),
  z.object({ kind: z.literal('reflection'), time: z.number(), activity: order, text: z.string() }),
])

/** projection 상태(= view) 검증기. 수업 대화가 아니면 `null`. */
export const lessonStateSchema: ZodType<LessonSessionState | null> = z.object({
  binding: bindingSchema,
  stage: z.number().int().min(0),
  activity: order.nullable(),
  activities: z.array(z.enum(['pending', 'active', 'done'])),
  cards: z.array(z.object({ activity: order, time: z.number(), card: lessonCardSchema })),
  milestones: z.array(milestoneSchema),
  alerts: z.array(timed(z.object({
    kind: z.enum(['risk', 'repeated-answer', 'idle', 'help']),
    activity: order.nullable(),
    detector: z.string(),
    detail: z.string(),
  }))),
  hints: z.array(timed(z.object({ text: z.string(), activity: order.nullable() }))),
  classControl: z.object({ paused: z.boolean(), toolGrants: z.array(z.string()) }),
  composerLock: z.enum(['predict-first', 'class-paused']).nullable(),
  teacherView: z.enum(TEACHER_VIEWS),
}).nullable()
