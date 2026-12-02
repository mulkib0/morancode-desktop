/** Client 거울 목록(스튜디오 카탈로그 · 제작 칩 문구)이 Host 정본과 같은지 본다. */

import { describe, expect, it } from 'vitest'
import {
  AUTHORING_PLUGIN, AUTHORING_PRESET_NAME, CHECK_LESSON_TOOL as HOST_CHECK_LESSON_TOOL, LESSON_AUTHORING_PRESET, lessonAuthoringPreset,
} from '../src/authoring/preset.ts'
import { ACTIVITY_KINDS, LESSON_TEMPLATES } from '../src/bundle/catalog.ts'
import * as hubCopy from '../src/client/locales.ts'
import { AUTHORING_PRESET, STUDIO_ACTIVITY_KINDS, STUDIO_TEMPLATES } from '../src/client/studio/catalog.ts'
import { CHECK_LESSON_TOOL } from '../src/client/studio/CheckLessonRow.tsx'

describe('수업 제작 Client 거울', () => {
  it('Client 거울 목록은 Host 목록과 같다', () => {
    expect(AUTHORING_PRESET).toBe(LESSON_AUTHORING_PRESET)
    expect(CHECK_LESSON_TOOL).toBe(HOST_CHECK_LESSON_TOOL)
    expect(STUDIO_ACTIVITY_KINDS).toEqual(ACTIVITY_KINDS.map(info => [info.kind, info.domain]))
    expect(STUDIO_TEMPLATES).toEqual(LESSON_TEMPLATES.map(template => [template.id, template.activities.map(item => item.kind)]))
    // 프리셋 이름(프리셋 자리 · 대화 머리)과 제작 칩 문구는 언어마다 같은 말이다.
    const chip = {
      en: hubCopy.en, ko: hubCopy.ko, zh: hubCopy.zh, ja: hubCopy.ja, es: hubCopy.es,
      fr: hubCopy.fr, de: hubCopy.de, ru: hubCopy.ru, pt: hubCopy.pt,
    }
    expect(AUTHORING_PRESET_NAME).toEqual(Object.fromEntries(Object.entries(chip).map(([locale, dict]) => [locale, dict['chip.authoring']])))
    expect(lessonAuthoringPreset(AUTHORING_PLUGIN)).toMatchObject({ name: 'Lesson authoring', localizedName: AUTHORING_PRESET_NAME })
  })
})
