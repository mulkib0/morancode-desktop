/**
 * `slash.menu` namespace dictionaries: group titles keyed by source name
 * (the lookup chain returns the key itself, so an unknown source shows its
 * raw name), the pending row, the key legend, and the listbox and header
 * aria labels.
 */

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'command': '指令',
  'skill': '技能',
  'subagent': '子智能体',
  'loading': '正在加载…',
  'drill.aria': '进入目录',
  'drill.hint': '进入目录',
  'drill.key': 'Tab',
  'crumbs.aria': '目录导航',
  'suggestions.aria': '触发候选建议',
  'keys.move': '移动',
  'keys.moveKey': '↑↓',
  'keys.pick': '选择',
  'keys.pickKey': 'Enter',
  'keys.close': '关闭',
  'keys.closeKey': 'Esc',
} satisfies Record<string, string>

/** The slash.menu namespace key union. */
export type MenuKey = keyof typeof zh

/** English dictionary, checked complete against the zh key set. */
export const en = {
  'command': 'Commands',
  'skill': 'Skills',
  'subagent': 'Subagents',
  'loading': 'Loading…',
  'drill.aria': 'Browse folder',
  'drill.hint': 'Browse folder',
  'drill.key': 'Tab',
  'crumbs.aria': 'Folder navigation',
  'suggestions.aria': 'Trigger suggestions',
  'keys.move': 'Move',
  'keys.moveKey': '↑↓',
  'keys.pick': 'Select',
  'keys.pickKey': 'Enter',
  'keys.close': 'Close',
  'keys.closeKey': 'Esc',
} satisfies Record<MenuKey, string>

/** Japanese copy, checked against the English keys. */
export const ja = {
  'command': 'コマンド',
  'skill': 'スキル',
  'subagent': 'サブエージェント',
  'loading': '読み込み中…',
  'drill.aria': 'フォルダを参照',
  'drill.hint': 'フォルダを参照',
  'drill.key': 'Tab',
  'crumbs.aria': 'フォルダナビゲーション',
  'suggestions.aria': '候補を表示',
  'keys.move': '移動',
  'keys.moveKey': '↑↓',
  'keys.pick': '選択',
  'keys.pickKey': 'Enter',
  'keys.close': '閉じる',
  'keys.closeKey': 'Esc',
} satisfies Record<keyof typeof en, string>

/** Spanish dictionary, checked against the English keys. */
export const es = {
  'command': 'Comandos',
  'skill': 'Habilidades',
  'subagent': 'Subagentes',
  'loading': 'Cargando…',
  'drill.aria': 'Explorar carpeta',
  'drill.hint': 'Explorar carpeta',
  'drill.key': 'Pestaña',
  'crumbs.aria': 'Navegación de carpetas',
  'suggestions.aria': 'Sugerencias de activación',
  'keys.move': 'Mover',
  'keys.moveKey': '↑↓',
  'keys.pick': 'Elegir',
  'keys.pickKey': 'Enter',
  'keys.close': 'Cerrar',
  'keys.closeKey': 'Esc',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  'command': 'Commandes',
  'skill': 'Compétences',
  'subagent': 'Sous-agents',
  'loading': 'Chargement…',
  'drill.aria': 'Parcourir le dossier',
  'drill.hint': 'Parcourir le dossier',
  'drill.key': 'Onglet',
  'crumbs.aria': 'Navigation dans les dossiers',
  'suggestions.aria': 'Suggestions de déclenchement',
  'keys.move': 'Déplacer',
  'keys.moveKey': '↑↓',
  'keys.pick': 'Choisir',
  'keys.pickKey': 'Enter',
  'keys.close': 'Fermer',
  'keys.closeKey': 'Esc',
} satisfies Record<keyof typeof en, string>

/** German dictionary, checked against the English keys. */
export const de = {
  'command': 'Befehle',
  'skill': 'Fähigkeiten',
  'subagent': 'Subagenten',
  'loading': 'Laden…',
  'drill.aria': 'Ordner durchsuchen',
  'drill.hint': 'Ordner durchsuchen',
  'drill.key': 'Tab',
  'crumbs.aria': 'Ordnernavigation',
  'suggestions.aria': 'Trigger-Vorschläge',
  'keys.move': 'Bewegen',
  'keys.moveKey': '↑↓',
  'keys.pick': 'Auswählen',
  'keys.pickKey': 'Enter',
  'keys.close': 'Schließen',
  'keys.closeKey': 'Esc',
} satisfies Record<keyof typeof en, string>

/** Russian dictionary, checked against the English keys. */
export const ru = {
  'command': 'Команды',
  'skill': 'Навыки',
  'subagent': 'Субагенты',
  'loading': 'Загрузка…',
  'drill.aria': 'Просмотреть папку',
  'drill.hint': 'Просмотреть папку',
  'drill.key': 'Вкладка',
  'crumbs.aria': 'Навигация по папкам',
  'suggestions.aria': 'Триггерные предложения',
  'keys.move': 'Перейти',
  'keys.moveKey': '↑↓',
  'keys.pick': 'Выбрать',
  'keys.pickKey': 'Enter',
  'keys.close': 'Закрыть',
  'keys.closeKey': 'Esc',
} satisfies Record<keyof typeof en, string>

/** Portuguese dictionary, checked against the English keys. */
export const pt = {
  'command': 'Comandos',
  'skill': 'Habilidades',
  'subagent': 'Subagentes',
  'loading': 'Carregando…',
  'drill.aria': 'Navegar na pasta',
  'drill.hint': 'Navegar na pasta',
  'drill.key': 'Guia',
  'crumbs.aria': 'Navegação de pastas',
  'suggestions.aria': 'Sugestões de gatilho',
  'keys.move': 'Mover',
  'keys.moveKey': '↑↓',
  'keys.pick': 'Escolher',
  'keys.pickKey': 'Enter',
  'keys.close': 'Fechar',
  'keys.closeKey': 'Esc',
} satisfies Record<keyof typeof en, string>
