/**
 * MoRan 연수 코드의 입력 정규화와 화면 표기. 환영 창 렌더러와 main이 같이 쓰므로 Node·Electron 모듈을 가져오지 않는다.
 *
 * 코드는 대문자·숫자 6자이고 화면에는 `ABC-123`으로 보인다. 입력은 대소문자·하이픈·공백을 무시한다(서버·앱 계약).
 * 서버는 헷갈리는 글자(0 O 1 I L)를 빼고 코드를 만들지만, 그 글자를 앱이 미리 거르지는 않는다: 없는 코드인지는 서버가 `invalid_code`로 답한다.
 * 한글 자판 상태로 친 글자(`ㅁㅠㅊ`, 조합된 `뮻`)는 두벌식 자리의 영문 글쇠로 바꾼다. 연수장 컴퓨터는 한글 입력 상태인 때가 많다.
 */

/** 코드 글자 수. */
export const TRAINING_CODE_LENGTH = 6

/** 표기에서 하이픈 앞 글자 수(`ABC-123`). */
const GROUP_LENGTH = 3

/** 두벌식 자모 → 영문 글쇠(소문자). 겹모음·겹받침은 두 글쇠로 친다. */
const JAMO_KEYS: Readonly<Record<string, string>> = {
  ㄱ: 'r', ㄲ: 'R', ㄳ: 'rt', ㄴ: 's', ㄵ: 'sw', ㄶ: 'sg', ㄷ: 'e', ㄸ: 'E', ㄹ: 'f', ㄺ: 'fr', ㄻ: 'fa', ㄼ: 'fq', ㄽ: 'ft',
  ㄾ: 'fx', ㄿ: 'fv', ㅀ: 'fg', ㅁ: 'a', ㅂ: 'q', ㅃ: 'Q', ㅄ: 'qt', ㅅ: 't', ㅆ: 'T', ㅇ: 'd', ㅈ: 'w', ㅉ: 'W', ㅊ: 'c',
  ㅋ: 'z', ㅌ: 'x', ㅍ: 'v', ㅎ: 'g',
  ㅏ: 'k', ㅐ: 'o', ㅑ: 'i', ㅒ: 'O', ㅓ: 'j', ㅔ: 'p', ㅕ: 'u', ㅖ: 'P', ㅗ: 'h', ㅘ: 'hk', ㅙ: 'ho', ㅚ: 'hl', ㅛ: 'y',
  ㅜ: 'n', ㅝ: 'nj', ㅞ: 'np', ㅟ: 'nl', ㅠ: 'b', ㅡ: 'm', ㅢ: 'ml', ㅣ: 'l',
}

/** 완성형 음절의 첫소리·가운뎃소리·끝소리 차례(유니코드 한글 음절 배열). */
const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
const MEDIALS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'
const FINALS = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'.split('')]
const SYLLABLE_FIRST = 0xac00
const SYLLABLE_LAST = 0xd7a3

/** 하이픈처럼 보이는 글자(붙여 넣은 글의 en dash 등)와 공백. */
const IGNORED = /[\s\-‐-―−]/gu

/**
 * 한글 자판 상태로 친 글자를 영문 글쇠로 바꾼다. 다른 글자는 그대로 둔다.
 * @param input - 입력 글.
 * @returns 바꾼 글.
 */
function hangulToKeys(input: string): string {
  let out = ''
  for (const char of input) {
    const point = char.codePointAt(0) ?? 0
    if (point >= SYLLABLE_FIRST && point <= SYLLABLE_LAST) {
      const offset = point - SYLLABLE_FIRST
      const initial = INITIALS[Math.floor(offset / 588)] ?? ''
      const medial = MEDIALS[Math.floor((offset % 588) / 28)] ?? ''
      const final = FINALS[offset % 28] ?? ''
      out += [initial, medial, final].map(jamo => JAMO_KEYS[jamo] ?? '').join('')
    } else {
      out += JAMO_KEYS[char] ?? char
    }
  }
  return out
}

/**
 * 입력 글에서 코드 글자만 남긴다.
 * @param input - 사용자가 넣은 글.
 * @returns 대문자·숫자만 남긴 글(길이는 자르지 않는다). 하이픈·공백 밖의 글자도 지운다.
 */
function codeCharacters(input: string): string {
  return hangulToKeys(input).toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/**
 * 서버에 낼 코드로 바꾼다. 대소문자·하이픈·공백은 무시하고, 그 밖의 글자가 있으면 코드가 아니다.
 * @param input - 사용자가 넣은 글.
 * @returns 대문자·숫자 6자(`ABC123`). 꼴이 맞지 않으면 undefined.
 */
export function normalizeTrainingCode(input: string): string | undefined {
  const compact = hangulToKeys(input).replace(IGNORED, '').toUpperCase()
  return new RegExp(`^[A-Z0-9]{${String(TRAINING_CODE_LENGTH)}}$`).test(compact) ? compact : undefined
}

/**
 * 입력 칸에 보일 값. 코드 글자만 앞에서 6자까지 남기고 셋째 글자 뒤에 하이픈을 넣는다.
 * @param input - 칸에 지금 들어 있는 글.
 * @returns `ABC-123` 꼴(덜 쳤으면 `AB`, `ABC-1`).
 */
export function trainingCodeInput(input: string): string {
  const chars = codeCharacters(input).slice(0, TRAINING_CODE_LENGTH)
  return chars.length > GROUP_LENGTH ? `${chars.slice(0, GROUP_LENGTH)}-${chars.slice(GROUP_LENGTH)}` : chars
}
