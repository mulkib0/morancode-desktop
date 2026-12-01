/**
 * MoRanCode 디자인 팔레트(밝은 화면). 값은 리브랜딩 시트
 * (`dsh-rebrand-a01-detail/template.html`의 `:root` 토큰)를 그대로 옮긴 것이다.
 * 어두운 화면 값은 `palette-dark.ts` 한 파일에 따로 둔다.
 */

/** 디자인 색 이름 하나에 CSS 색 값 하나. 밝은 판과 어두운 판이 같은 이름을 가진다. */
export interface MoranPalette {
  /** 본문 판 바탕(`--bg`). */
  bg: string
  /** 카드 머리·옅은 면(`--side`). */
  side: string
  /** 선택기·메뉴·대화상자처럼 띄운 판. 밝은 화면은 `bg`와 같고 어두운 화면은 한 단계 밝다. */
  raised: string
  /** 레일·사이드바 한 면(`--chrome`). */
  chrome: string
  /** 흐린 면·배지·내 말풍선(`--fill`). */
  fill: string
  /** 회색 한 면·인라인 코드(`--fill2`). */
  fill2: string
  /** 띄운 판(`raised`) 위에서 고른 줄의 바탕(모델 선택기). 밝은 화면은 `fill2`, 어두운 화면은 `fill`. */
  pickedRow: string
  /** 글자·주 단추(`--fg`). */
  fg: string
  /** 보조 글자(`--fg2`). */
  fg2: string
  /** 흐린 글자(`--fg3`). */
  fg3: string
  /** 나눔 선(`--line`). */
  line: string
  /** 뜨는 것의 테두리(`--line2`). */
  line2: string
  /** 올림(hover) 바탕(`--sel`). */
  sel: string
  /** 하나뿐인 포인트 색 로즈(`--accent`). */
  accent: string
  /** 로즈의 진한 짝(`--accent-strong`): 누름·차트 둘째 계열. */
  accentStrong: string
  /** 짙은 잉크 면(토스트) 위의 로즈. */
  accentOnInk: string
  /** 로고 타일·강조 배지 바탕(`--tile`). */
  tile: string
  /** 주 단추 바탕(`--primary`). */
  primary: string
  /** 보내기 단추처럼 흰 글자를 얹는 주 단추 바탕. 밝은 화면은 `primary`와 같다. */
  primaryOnColor: string
  /** 연결됨·완료(`--ok`, `--ok-bg`). */
  ok: string
  okBg: string
  /** 경고(`--warn`, `--warn-bg`). */
  warn: string
  warnBg: string
  /** 끊김·오류(`--err`, `--err-bg`). */
  err: string
  errBg: string
  /** 로고 타일과 로고 선(`--logo-tile`, `--logo-line`). */
  logoTile: string
  logoLine: string
  /** 모델 단계 색 1~4(`--t1`~`--t4`). 모델 선택기 안에서만 쓴다. */
  tier1: string
  tier2: string
  tier3: string
  tier4: string
  /** 입력창 시안 08의 파랑·분홍 번짐과 보내기 단추 그라디언트(사용자 확정, 두 판 같은 값). */
  composerMeshBlue: string
  composerMeshPink: string
}

/** 밝은 화면(사용자 확정). */
export const LIGHT: MoranPalette = {
  bg: '#ffffff',
  side: '#f9fafb',
  raised: '#ffffff',
  chrome: '#f3f4f6',
  fill: '#ebeef2',
  fill2: '#f3f4f6',
  pickedRow: '#f3f4f6',
  fg: '#0f1115',
  fg2: '#61666b',
  fg3: '#81858c',
  line: 'rgba(0, 0, 0, 0.10)',
  line2: 'rgba(0, 0, 0, 0.14)',
  sel: 'rgba(38, 49, 72, 0.08)',
  accent: '#b7465a',
  accentStrong: '#8e2a3e',
  // 밝은 화면의 토스트는 짙은 면이라 어두운 판의 로즈를 쓴다(시트 어두운 값, 제안).
  accentOnInk: '#e0667b',
  tile: '#f6f1f2',
  primary: '#0f1115',
  primaryOnColor: '#0f1115',
  ok: '#1f7a4d',
  okBg: '#edf7f1',
  warn: '#8a5a00',
  warnBg: '#fbf3df',
  err: '#c43a31',
  errBg: '#fbeeed',
  logoTile: '#f6f1f2',
  logoLine: '#b7465a',
  tier1: '#f0a01f',
  tier2: '#ee6a3a',
  tier3: '#db3a69',
  tier4: '#84205a',
  // 입력창 시안 08(사용자 디자인 세션 확정): 파랑은 그 세션이 고른 upstream 팔레트 450 단계와 같은 값.
  composerMeshBlue: 'rgb(86, 134, 254)',
  composerMeshPink: '#f472b6',
}
