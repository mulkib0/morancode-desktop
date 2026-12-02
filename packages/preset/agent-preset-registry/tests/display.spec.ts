/**
 * Display resolution: shipped presets resolve through dictionary keys, and
 * user-authored metadata is never translated.
 */

import { describe, expect, it } from 'vitest'
import { isBuiltInPreset, presetDisplayText, type BuiltInPresetCopyKey, type PresetLocalizedText } from '../src/display.ts'

const t = (key: BuiltInPresetCopyKey): string => `t:${key}`

describe('presetDisplayText', () => {
  it('resolves a shipped preset through its dictionary keys', () => {
    expect(presetDisplayText({ id: 'standard' }, t)).toEqual({
      name: 't:presetStandardName',
      description: 't:presetStandardDescription',
    })
  })

  it('keeps user-authored metadata untranslated', () => {
    expect(presetDisplayText({ id: 'mine', name: '我的模式', description: '自述' }, t))
      .toEqual({ name: '我的模式', description: '自述' })
  })

  it('falls back to the id for a preset publishing no metadata', () => {
    // A system id outside the shipped set behaves like authored metadata:
    // there is no dictionary copy to resolve.
    expect(presetDisplayText({ id: 'future' }, t)).toEqual({ name: 'future' })
    expect(presetDisplayText({ id: 'bare' }, t)).toEqual({ name: 'bare' })
  })

  describe('per-language copy', () => {
    const preset = {
      id: 'lesson-authoring',
      name: 'Lesson authoring',
      description: 'Writes lesson files.',
      localizedName: { en: 'Lesson authoring', ko: '수업 제작' },
      localizedDescription: { en: 'Writes lesson files.', ko: '수업 파일을 써요.' },
    }
    const korean = (text: PresetLocalizedText): string => text.ko ?? text.en

    it('picks the active language through the resolver', () => {
      expect(presetDisplayText(preset, t, korean)).toEqual({ name: '수업 제작', description: '수업 파일을 써요.' })
    })

    it('keeps the plain fields when the surface cannot resolve a language', () => {
      expect(presetDisplayText(preset, t)).toEqual({ name: 'Lesson authoring', description: 'Writes lesson files.' })
    })

    it('falls back to the English entry when only per-language copy is published', () => {
      expect(presetDisplayText({ id: 'x', localizedName: { en: 'X', ko: '엑스' } }, t)).toEqual({ name: 'X' })
    })

    it('treats a shipped id that publishes per-language copy as its own copy', () => {
      const own = { id: 'standard', localizedName: { en: 'Mine', ko: '내 것' } }
      expect(isBuiltInPreset(own)).toBe(false)
      expect(presetDisplayText(own, t, korean)).toEqual({ name: '내 것' })
    })
  })
})
