export const rules = {
  invisible: ['Скрытые символы', 'Убрать пробелы нулевой ширины, BOM и мягкие переносы.'],
  spaces: ['Повторяющиеся пробелы', 'Оставить один обычный пробел между словами.'],
  trailing: ['Пробелы в конце строк', 'Убрать пробелы и табуляцию перед переносом строки и в конце текста.'],
  special: ['Особые пробелы', 'Заменить неразрывные, узкие и другие типографские пробелы обычными.'],
  tabs: ['Табуляция', 'Заменить табуляцию обычными пробелами.'],
  lines: ['Пустые строки', 'Оставить максимум одну пустую строку между абзацами.'],
} as const

export type Settings = Record<keyof typeof rules, boolean>
export const gentle: Settings = {
  invisible: true, spaces: true, trailing: true, special: false, tabs: false, lines: false,
}
export const deep: Settings = { ...gentle, special: true, tabs: true, lines: true }

export function clean(source: string, options: Settings) {
  let text = source
  let changes = 0
  function apply(pattern: RegExp, replacement: string) {
    text = text.replace(pattern, () => {
      changes++
      return replacement
    })
  }
  // Keep joiners, variation selectors and directional marks intact.
  if (options.invisible) apply(/[\u200B\uFEFF\u00AD]/gu, '')
  if (options.special) apply(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/gu, ' ')
  if (options.tabs) apply(/\t/g, ' ')
  if (options.trailing) apply(/(?<![ \t])[ \t]+$/gm, '')
  if (options.spaces) apply(/(?<=\S) {2,}(?=\S)/gu, ' ')
  if (options.lines) apply(/(?:\r?\n){3,}/g, source.includes('\r\n') ? '\r\n\r\n' : '\n\n')
  return { text, changes }
}

const graphemes = new Intl.Segmenter('ru', { granularity: 'grapheme' })
const words = new Intl.Segmenter('ru', { granularity: 'word' })

export function stats(value: string) {
  let chars = 0
  let count = 0
  for (const _ of graphemes.segment(value)) chars++
  for (const word of words.segment(value)) if (word.isWordLike) count++
  return [chars, count, value ? value.split(/\r\n?|\n/).length : 0]
}

export function plural(n: number, forms: string[]) {
  const units = n % 10
  const teens = n % 100 >= 11 && n % 100 <= 14
  const index = teens ? 2 : units === 1 ? 0 : units >= 2 && units <= 4 ? 1 : 2
  return n.toLocaleString('ru-RU') + ' ' + forms[index]
}
