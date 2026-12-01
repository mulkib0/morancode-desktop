/**
 * 한국어 화면의 어절 줄바꿈(사용자 결정 2026-12-01). 화면 언어가 `ko`일 때(`packages/client/locale`이 `<html lang>`을 정한다)
 * 본문 글을 낱말 중간이 아니라 띄어쓰기에서 꺾고, 한 낱말이 줄보다 길면 그 안에서 꺾어 판 밖으로 넘치지 않게 한다.
 *
 * 두 규칙 모두 `:where()`로 선택자 우선순위를 0으로 둔다. upstream이 요소에 직접 준 `word-break`·`overflow-wrap`
 * (코드 블록의 `break-all` 등)은 그대로 이긴다. 글자 단위로 꺾여야 하는 코드·터미널(`pre`, `code`, `kbd`, `samp`, xterm)은
 * 물려받은 값을 끊어 브라우저 기본값으로 되돌린다.
 */
export const KOREAN_WORD_WRAP_CSS = ':where(:root:lang(ko) body){word-break:keep-all;overflow-wrap:break-word}'
  + ':where(:root:lang(ko)) :where(pre,code,kbd,samp,.xterm){word-break:normal;overflow-wrap:normal}'
