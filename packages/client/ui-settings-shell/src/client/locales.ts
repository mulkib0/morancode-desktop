/** Locale bundles for the shell executor's settings page. */

import type { SettingsFormLabels } from '@deepseek-ai/dsh-client-ui-primitives'

/** Locale keys the page renders. */
export type ShellSettingsLocaleKey =
  | 'title' | 'description' | 'valueSummary'
  | 'milliseconds' | 'seconds' | 'minutes' | 'bytes' | 'kilobytes' | 'megabytes'
  | 'timeoutMs' | 'timeoutMsHint' | 'maxOutputBytes' | 'maxOutputBytesHint'
  | 'overridden' | 'reset' | 'readOnly' | 'unavailable'
  | 'save' | 'saving' | 'saveFailed'

/** English copy. */
export const en: Record<ShellSettingsLocaleKey, string> = {
  title: 'Shell',
  description: 'Limit how long each command may run and how much it may output.',
  valueSummary: '{time} · {size}',
  milliseconds: '{count} ms',
  seconds: '{count} s',
  minutes: '{count} min',
  bytes: '{count} B',
  kilobytes: '{count} KB',
  megabytes: '{count} MB',
  timeoutMs: 'Command timeout',
  timeoutMsHint: 'How long one command may run before it is terminated.',
  maxOutputBytes: 'Output cap per stream',
  maxOutputBytesHint: 'Output beyond this spills to a temporary file rather than being lost.',
  overridden: 'Overridden',
  reset: 'Reset to default',
  readOnly: 'This deployment stores settings read-only.',
  unavailable: 'This plugin is not loaded, so it cannot be configured right now.',
  save: 'Save',
  saving: 'Saving…',
  saveFailed: 'The deployment did not accept these values; they were left for you to correct.',
}

/** Simplified Chinese copy. */
export const zh: Record<ShellSettingsLocaleKey, string> = {
  title: '终端',
  description: '限制每条命令最多能跑多久、最多输出多少内容。',
  valueSummary: '{time} · {size}',
  milliseconds: '{count} 毫秒',
  seconds: '{count} 秒',
  minutes: '{count} 分钟',
  bytes: '{count} 字节',
  kilobytes: '{count} KB',
  megabytes: '{count} MB',
  timeoutMs: '命令超时',
  timeoutMsHint: '单条命令允许运行多久，超时即终止。',
  maxOutputBytes: '单流输出上限',
  maxOutputBytesHint: '超出部分会转存到临时文件，而不是被丢弃。',
  overridden: '已覆盖',
  reset: '恢复默认',
  readOnly: '本部署的设置为只读。',
  unavailable: '该插件当前未加载，暂时无法配置。',
  save: '保存',
  saving: '保存中…',
  saveFailed: '本部署没有接受这些值，已保留供你修改。',
}

/**
 * The form frame's copy, read from this page's dictionary.
 * @param t - the page's locale reader.
 * @returns the labels the shared settings form renders.
 */
export function formLabels(t: (key: ShellSettingsLocaleKey) => string): SettingsFormLabels {
  return { unavailable: t('unavailable'), readOnly: t('readOnly'), saveFailed: t('saveFailed'), save: t('save'), saving: t('saving') }
}

/** Japanese copy, checked against the English keys. */
export const ja = {
  'title': 'シェル',
  'description': '各コマンドの実行時間と出力量を制限します。',
  'valueSummary': '{time} · {size}',
  'milliseconds': '{count} ミリ秒',
  'seconds': '{count} 秒',
  'minutes': '{count} 分',
  'bytes': '{count} バイト',
  'kilobytes': '{count} KB',
  'megabytes': '{count} MB',
  'timeoutMs': 'コマンドのタイムアウト',
  'timeoutMsHint': '1つのコマンドが強制終了されるまでに実行できる時間。',
  'maxOutputBytes': 'ストリームごとの出力上限',
  'maxOutputBytesHint': 'この上限を超えた出力は失われず、一時ファイルに書き出されます。',
  'overridden': '上書き済み',
  'reset': 'デフォルトに戻す',
  'readOnly': 'このデプロイでは設定が読み取り専用で保存されます。',
  'unavailable': 'このプラグインは読み込まれていないため、現在設定できません。',
  'save': '保存',
  'saving': '保存中…',
  'saveFailed': 'デプロイがこれらの値を受け付けませんでした。修正のため残されています。',
} satisfies Record<keyof typeof en, string>

/** Spanish dictionary, checked against the English keys. */
export const es = {
  title: 'Concha',
  description: 'Limite cuánto tiempo puede ejecutarse cada comando y cuánto puede generar.',
  valueSummary: '{time} · {size}',
  milliseconds: '{count} ms',
  seconds: '{count} s',
  minutes: '{count} min',
  bytes: '{count} B',
  kilobytes: '{count} KB',
  megabytes: '{count} MB',
  timeoutMs: 'Tiempo de espera del comando',
  timeoutMsHint: 'Cuánto tiempo puede ejecutarse un comando antes de finalizar.',
  maxOutputBytes: 'Límite de salida por flujo',
  maxOutputBytesHint: 'La salida más allá de esto se transfiere a un archivo temporal en lugar de perderse.',
  overridden: 'Anulado',
  reset: 'Restablecer los valores predeterminados',
  readOnly: 'Esta implementación almacena configuraciones de solo lectura.',
  unavailable: 'Este complemento no está cargado, por lo que no se puede configurar en este momento.',
  save: 'Guardar',
  saving: 'Guardando…',
  saveFailed: 'El despliegue no aceptó estos valores; quedaron para que usted los corrigiera.',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  title: 'Coquille',
  description: "Limitez la durée d'exécution de chaque commande et le volume de résultats qu'elle peut générer.",
  valueSummary: '{time} · {size}',
  milliseconds: '{count} ms',
  seconds: '{count} s',
  minutes: '{count} min',
  bytes: '{count} o',
  kilobytes: '{count} ko',
  megabytes: '{count} Mo',
  timeoutMs: "Délai d'expiration de la commande",
  timeoutMsHint: "Combien de temps une commande peut s'exécuter avant d'être terminée.",
  maxOutputBytes: 'Limite de sortie par flux',
  maxOutputBytesHint: "La sortie au-delà de cela se déverse dans un fichier temporaire plutôt que d'être perdue.",
  overridden: 'Remplacé',
  reset: 'Réinitialiser aux valeurs par défaut',
  readOnly: 'Ce déploiement stocke les paramètres en lecture seule.',
  unavailable: "Ce plugin n'est pas chargé, il ne peut donc pas être configuré pour le moment.",
  save: 'Enregistrer',
  saving: 'Sauvegarde…',
  saveFailed: "Le déploiement n'a pas accepté ces valeurs ; ils vous ont été laissés à corriger.",
} satisfies Record<keyof typeof en, string>

/** German dictionary, checked against the English keys. */
export const de = {
  title: 'Muschel',
  description: 'Begrenzen Sie, wie lange jeder Befehl ausgeführt werden darf und wie viel er ausgeben darf.',
  valueSummary: '{time} · {size}',
  milliseconds: '{count} ms',
  seconds: '{count} s',
  minutes: '{count} Min.',
  bytes: '{count} B',
  kilobytes: '{count} KB',
  megabytes: '{count} MB',
  timeoutMs: 'Befehls-Timeout',
  timeoutMsHint: 'Wie lange ein Befehl ausgeführt werden darf, bevor er beendet wird.',
  maxOutputBytes: 'Ausgabeobergrenze pro Stream',
  maxOutputBytesHint: 'Darüber hinausgehende Ausgaben werden in eine temporäre Datei übertragen und gehen nicht verloren.',
  overridden: 'Überschrieben',
  reset: 'Auf Standard zurücksetzen',
  readOnly: 'Diese Bereitstellung speichert Einstellungen schreibgeschützt.',
  unavailable: 'Dieses Plugin ist nicht geladen und kann daher derzeit nicht konfiguriert werden.',
  save: 'Speichern',
  saving: 'Speichern…',
  saveFailed: 'Die Bereitstellung hat diese Werte nicht akzeptiert. Sie mussten sie korrigieren.',
} satisfies Record<keyof typeof en, string>

/** Russian dictionary, checked against the English keys. */
export const ru = {
  title: 'Ракушка',
  description: 'Ограничьте продолжительность выполнения каждой команды и объем вывода.',
  valueSummary: '{time} · {size}',
  milliseconds: '{count} мс',
  seconds: '{count} с',
  minutes: '{count} мин',
  bytes: '{count} Б',
  kilobytes: '{count} КБ',
  megabytes: '{count} МБ',
  timeoutMs: 'Таймаут команды',
  timeoutMsHint: 'Как долго может выполняться одна команда до ее завершения.',
  maxOutputBytes: 'Ограничение вывода на поток',
  maxOutputBytesHint: 'Вывод, выходящий за пределы этого, сохраняется во временный файл, а не теряется.',
  overridden: 'Переопределено',
  reset: 'Сбросить настройки по умолчанию',
  readOnly: 'В этом развертывании параметры сохраняются только для чтения.',
  unavailable: 'Этот плагин не загружен, поэтому его невозможно настроить прямо сейчас.',
  save: 'Сохранить',
  saving: 'Сохранение…',
  saveFailed: 'Развертывание не приняло эти значения; их оставили вам на исправление.',
} satisfies Record<keyof typeof en, string>

/** Portuguese dictionary, checked against the English keys. */
export const pt = {
  title: 'Concha',
  description: 'Limite quanto tempo cada comando pode ser executado e quanto ele pode gerar.',
  valueSummary: '{time} · {size}',
  milliseconds: '{count} ms',
  seconds: '{count} s',
  minutes: '{count} min',
  bytes: '{count} B',
  kilobytes: '{count} KB',
  megabytes: '{count} MB',
  timeoutMs: 'Tempo limite do comando',
  timeoutMsHint: 'Quanto tempo um comando pode ser executado antes de ser encerrado.',
  maxOutputBytes: 'Limite de saída por stream',
  maxOutputBytesHint: 'A saída além disso é transferida para um arquivo temporário em vez de ser perdida.',
  overridden: 'Substituído',
  reset: 'Redefinir para o padrão',
  readOnly: 'Esta implantação armazena configurações somente leitura.',
  unavailable: 'Este plugin não está carregado, portanto não pode ser configurado agora.',
  save: 'Salvar',
  saving: 'Salvando…',
  saveFailed: 'A implantação não aceitou esses valores; eles foram deixados para você corrigir.',
} satisfies Record<keyof typeof en, string>
