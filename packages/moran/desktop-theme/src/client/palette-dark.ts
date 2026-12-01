/**
 * MoRanCode 어두운 화면 팔레트. 사용자 확정(2026-12-01): 시안 면 2번 · 로고 0번 · 로즈 6번
 * (`.review/아티팩트/MoRanCode Desktop 어두운 화면 시안/`, 벌 번호 → 값은 `work/p4-dark/토큰-후보.md`).
 * 면·글자·선·상태 바탕·`raised`는 2번, 로고 타일은 0번(지금 값), 로즈·로고 선·단계 색은 6번이다.
 * `tile`(강조 배지 바탕)은 6번 로즈 14% + 2번 판 86%(srgb)로 다시 섞은 값이다.
 */
import type { MoranPalette } from './palette.ts'

/** 어두운 화면(사용자 확정 2026-12-01). */
export const DARK: MoranPalette = {
  bg: '#2a2d32',
  side: '#34373d',
  chrome: '#070809',
  fill: '#40434a',
  fill2: '#35383e',
  // 선택기에서 고른 줄: fill2는 raised와 거의 같아(1.02:1) 한 단계 밝은 fill로 둔다(사용자 결정 2026-12-01).
  pickedRow: '#40434a',
  // 선택기·메뉴·대화상자 판(--dsw-alias-bg-layer-1~3): 본문 판보다 한 단계 밝게 띄운다.
  raised: '#33363c',
  fg: '#f1f3f5',
  fg2: '#b0b5bc',
  fg3: '#90959c',
  line: 'rgba(255, 255, 255, 0.10)',
  line2: 'rgba(255, 255, 255, 0.16)',
  sel: 'rgba(255, 255, 255, 0.08)',
  accent: '#eb7d94',
  accentStrong: '#f6a4b3',
  accentOnInk: '#e0667b',
  tile: '#453840',
  primary: '#f1f3f5',
  // 보내기 단추는 흰 화살표(--dsw-alias-label-on-color)를 얹으므로 밝은 primary를 못 쓴다.
  // 시트의 fg3 값으로 둔다(흰 글자 대비 약 3.7:1). 시안 2·6번도 이 값을 바꾸지 않았다.
  primaryOnColor: '#7f848c',
  ok: '#4fc08a',
  okBg: '#2e3f3d',
  warn: '#e2b04a',
  warnBg: '#403d35',
  err: '#f0786e',
  errBg: '#423639',
  logoTile: '#101010',
  logoLine: '#eb7d94',
  tier1: '#ffc04a',
  tier2: '#ff8a5c',
  tier3: '#ff5f8c',
  tier4: '#c65aa6',
  // 입력창 시안 08: 밝은 판과 같은 값(사용자 확정).
  composerMeshBlue: 'rgb(86, 134, 254)',
  composerMeshPink: '#f472b6',
}
