/** 단계 배정: 모델 개수를 가정하지 않고 목록에서의 자리로 단계 색·마침표·머리 세기를 고른다. */
import { describe, expect, it } from 'vitest'
import { positionOf, splitCompound, tierMarkOf, tierOf } from '../src/client/tier.ts'

const tiers = (count: number) => Array.from({ length: count }, (_, i) => tierOf(i, count))
const marks = (count: number) => Array.from({ length: count }, (_, i) => tierMarkOf(i, count))

describe('tierOf', () => {
  it('n=1~6에서 첫째는 단계 1, 마지막은 단계 4(n=1은 하나뿐이라 1)', () => {
    expect(tiers(1)).toEqual([1])
    expect(tiers(2)).toEqual([1, 4])
    expect(tiers(3)).toEqual([1, 3, 4])
    expect(tiers(4)).toEqual([1, 2, 3, 4])
    expect(tiers(5)).toEqual([1, 2, 3, 3, 4])
    expect(tiers(6)).toEqual([1, 2, 2, 3, 3, 4])
  })

  it('자리가 뒤로 갈수록 단계가 줄지 않는다(n=1~12)', () => {
    for (let n = 1; n <= 12; n++) {
      const list = tiers(n)
      for (let i = 1; i < list.length; i++) expect(list[i]).toBeGreaterThanOrEqual(list[i - 1]!)
    }
  })

  it('목록 밖 자리도 1~4 안에 머문다', () => {
    expect(tierOf(-3, 4)).toBe(1)
    expect(tierOf(9, 4)).toBe(4)
    expect(positionOf(0, 0)).toBe(0)
  })
})

describe('tierMarkOf', () => {
  it('n=4면 41번 시안 값 그대로다(알약 3·4·5·6.5, 줄 +1, 세기 1~4)', () => {
    expect(marks(4).map(m => m.pillDot)).toEqual([3, 4, 5, 6.5])
    expect(marks(4).map(m => m.rowDot)).toEqual([4, 5, 6, 7.5])
    expect(marks(4).map(m => m.level)).toEqual([1, 2, 3, 4])
  })

  it('n=5면 마침표가 다섯 단계로 고르게 커진다', () => {
    expect(marks(5).map(m => m.pillDot)).toEqual([3, 3.75, 4.5, 5.38, 6.5])
    expect(marks(5).map(m => m.tier)).toEqual([1, 2, 3, 3, 4])
  })

  it('n=1~6에서 마침표는 자리마다 더 커지고 양 끝은 3과 6.5다', () => {
    for (let n = 1; n <= 6; n++) {
      const list = marks(n)
      expect(list[0]!.pillDot).toBe(3)
      if (n > 1) expect(list[n - 1]!.pillDot).toBe(6.5)
      for (let i = 1; i < n; i++) expect(list[i]!.pillDot).toBeGreaterThan(list[i - 1]!.pillDot)
      for (const mark of list) {
        expect(mark.rowDot).toBe(mark.pillDot + 1)
        expect(mark.level).toBeGreaterThanOrEqual(1)
        expect(mark.level).toBeLessThanOrEqual(4)
      }
    }
  })
})

describe('splitCompound', () => {
  it('시안의 네 이름을 시안처럼 나눈다', () => {
    expect(splitCompound('Ultrafast')).toEqual(['Ultra', 'fast'])
    expect(splitCompound('Basic')).toEqual(['Basic', ''])
    expect(splitCompound('Deep')).toEqual(['Deep', ''])
    expect(splitCompound('SuperDeep')).toEqual(['Super', 'Deep'])
  })

  it('다섯째 이름과 모르는 이름은 통째로 둔다', () => {
    expect(splitCompound('Fast')).toEqual(['Fast', ''])
    expect(splitCompound('Ultra')).toEqual(['Ultra', ''])
    expect(splitCompound('gpt-5')).toEqual(['gpt-5', ''])
    expect(splitCompound('기본')).toEqual(['기본', ''])
  })
})
