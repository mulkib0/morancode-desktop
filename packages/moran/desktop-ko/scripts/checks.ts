/** 영어 문구와 한국어 문구를 견주는 검사들(`translate`와 `validate`가 같이 쓴다). */

/** 문구 안의 자리표시자·태그·줄바꿈·인쇄 지정자를 차례대로 모은다. */
export function placeholders(text: string): string[] {
  return text.match(/\{\{\w+\}\}|\{\w+\}|%[sd%]|<\/?[a-zA-Z][^>]*>|\n/g) ?? []
}

/** 순서와 상관없이 같은 것을 같은 개수만큼 가졌는가. */
export function sameMultiset(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const sorted = (x: string[]): string => [...x].sort().join('\u0000')
  return sorted(a) === sorted(b)
}

/** 금지어: 제품 화면에 남으면 안 되는 말. DeepSeek은 `DEEPSEEK`로 따로 센다(모델·회사 이름으로는 남을 수 있다). */
export const FORBIDDEN = [/공동체/, /커뮤니티/]

/** 모델·회사 이름 DeepSeek. 대개 레이어가 끈 화면의 문구다. */
export const DEEPSEEK = /DeepSeek/i

/**
 * 번역이 영어 그대로여도 되는 값인가: 한글이 없어도 되는 고유명사·단위·코드·주소·자리표시자뿐인 값.
 * @param en - 영어 원문.
 */
export function englishIsFine(en: string): boolean {
  const stripped = en
    .replace(/\{\w+\}/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/`[^`]*`/g, '')
    .replace(/\b(MoRan(Code)?|DeepSeek|Cordis|OpenAI|Anthropic|Gemini|Chat Completions|Responses|Messages|Bash|Pwsh|PowerShell|Grep|Glob|Cron|API|JSON|YAML|Markdown|PDF|HTML|CSS|MCP|PTC|SSH|URL|HTTPS?|Git|npm|Node\.js|Python|macOS|Windows|Linux|localStorage|Base URL|ID|UTF-8|CSV|XLSX?|DOCX?|PPTX?|PNG|JPE?G|SVG|GIF|WebP|OK|EXP|Enter|Shift|Ctrl|Alt|Cmd|Esc|Tab|⌘|⇧|⌥|KB|MB|GB|ms|px|dsh|\/\w+|[A-Z_]{3,}|[\w.-]+\.(json|yml|yaml|md|ts|js))\b/g, '')
  return !/[a-zA-Z]{2,}/.test(stripped)
}

/** 한글이 하나라도 있는가. */
export function hasHangul(text: string): boolean {
  return /[가-힣]/.test(text)
}
