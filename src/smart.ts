import { protectedText } from './protection.ts'
import { deep, gentle, findings, type Rule, type Settings } from './unicode.ts'
import type { Span } from './ranges.ts'

export const profiles = {
  ai: ['Нейросети', 'Пробелы и пустые строки. Отступы в распознанном коде останутся.', { ...gentle, special: true, lines: true }],
  word: ['Word', 'Разделители абзацев и мягкие переносы. Сохраним типографские пробелы.', { ...gentle, breaks: true }],
  pdf: ['PDF', 'Очистим пробелы и разрывы. Проверь склейку слов и строк ниже.', deep],
  web: ['Сайты', 'Особые пробелы, табуляция и разделители строк вне ссылок.', { ...deep, lines: false }],
  chat: ['Мессенджеры', 'Уберём лишние пустые строки. Повторы пробелов и эмодзи останутся.', { ...gentle, spaces: false, lines: true, breaks: true }],
} as const

export const titles = {
  letters: 'Похожие буквы', hyphenation: 'Переносы слов', wrap: 'Разрывы строк',
  paragraphs: 'Границы абзацев', quotes: 'Кавычки', dash: 'Тире', dots: 'Многоточия',
  punctuation: 'Пробелы у знаков', blank: 'Пустые символы', accents: 'Повторные акценты',
}
export type SmartRule = keyof typeof titles
export type ChangeRule = Rule | SmartRule
export interface Correction extends Span { rule: SmartRule, replacement: string, mate?: number }
export interface Suggestion {
  rule: SmartRule
  start: number
  end: number
  detail: string
  edits: Correction[]
}
export function recommend(value: string, ranges: Span[]) {
  const counts: Partial<Record<Rule, number>> = {}
  const settings: Settings = { ...gentle }
  for (const item of findings(value, ranges)) {
    if (!item.rule || item.locked) continue
    const id = item.rule
    counts[id] = (counts[id] ?? 0) + 1
    if (deep[id]) settings[id] = true
  }
  return { counts, settings }
}

const latin = 'ABCEHKMOPTXaceopxy'
const cyrillic = 'АВСЕНКМОРТХасеорху'
function homogeneous(word: string) {
  const count = word.match(/[A-Za-z]/g)?.length ?? 0
  if (!count || count === word.length || count * 2 === word.length) return
  const toLatin = count * 2 > word.length
  const from = toLatin ? cyrillic : latin, to = toLatin ? latin : cyrillic
  const output = word.replace(toLatin ? /[а-яё]/gi : /[a-z]/gi, ch => to[from.indexOf(ch)] ?? ch)
  if ((toLatin ? /[а-яё]/i : /[a-z]/i).test(output)) return
  return { output, detail: toLatin ? 'Привести к латинице' : 'Привести к кириллице' }
}

// Keep review costs bounded even for pasted machine-generated data.
export const maxSuggestions = 5000
export function suggest(text: string, ranges: Span[] = []) {
  const protectedAt = protectedText(text)
  const taken = new Uint8Array(text.length) // 1 = locked, 2 = proposed edit
  for (const r of ranges) taken.fill(1, r.start, r.end)
  const items: Suggestion[] = []
  let truncated = false
  function free(start: number, end: number) {
    for (let i = start; i < end; i++) if (taken[i] === 1 || protectedAt(i)) return false
    return true
  }
  function add(rule: SmartRule, start: number, end: number, replacement: string, detail: string, pair = false) {
    if (!free(start, end)) return
    if (items.length >= maxSuggestions) { truncated = true; return }
    const edits = pair ? [
      { rule, start, end: start + 1, replacement: '«', mate: end - 1 },
      { rule, start: end - 1, end, replacement: '»', mate: start },
    ] : [{ rule, start, end, replacement }]
    for (const edit of edits) if (taken.subarray(edit.start, edit.end).includes(2)) return
    for (const edit of edits) taken.fill(2, edit.start, edit.end)
    items.push({ rule, start, end, detail, edits })
  }

  // A pair is a single choice. Its contents can have independent suggestions.
  for (const m of text.matchAll(/(?<![\p{L}\p{N}\\])(?:"[^"\r\n]{1,180}"|“[^“”\r\n]{1,180}”|„[^„“\r\n]{1,180}“)(?![\p{L}\p{N}])/gu)) {
    if (/[а-яё]/i.test(m[0])) add('quotes', m.index, m.index + m[0].length, '', 'Парные русские кавычки', true)
  }
  for (const m of text.matchAll(/(?<![\p{L}\p{N}\p{M}_@./-])[а-яёa-z]{3,64}(?![\p{L}\p{N}\p{M}_@/-]|\.[\p{L}\p{N}])/giu)) {
    const next = homogeneous(m[0])
    if (next) add('letters', m.index, m.index + m[0].length, next.output, next.detail)
  }

  // Work at line boundaries. Don't cross empty lines, bullets, headings,
  // recognised code, quoted replies, or table rows.
  let offset = 0, previous = ''
  for (const line of text.split(/(?<=\n|\u2028|\u0085)/)) {
    // Strip exactly one line ending and its horizontal padding. trimEnd()
    // would also consume a page break, paragraph separator or nonbreaking space.
    let stop = previous.length - (previous.endsWith('\r\n') ? 2 : 1)
    while (stop > 0 && (previous[stop-1] === ' ' || previous[stop-1] === '\t')) stop--
    const left = previous.slice(0, Math.max(0, stop))
    const before = offset - previous.length, end = before + left.length
    const bullet = /^(?:\s|[-*+#>•–—|]|\d+[.)]\s)/
    if (left && !bullet.test(left) && !bullet.test(line) &&
        !left.includes('|') && !line.includes('|') && free(end - 1, offset + 1)) {
      if (/[а-яёa-z]{2}[-\u2010\u00ad]$/i.test(left) && /^[а-яёa-z]{2}/.test(line)) {
        add('hyphenation', end - 1, offset, '', 'Склеить части слова, если дефис был переносом')
      } else if (/[\p{Ll},;]$/u.test(left) && /^\p{Ll}/u.test(line) && /\s/u.test(left)) {
        add('wrap', end, offset, ' ', 'Продолжить предложение на той же строке')
      } else if (/[.!?…][»”)]?$/u.test(left) && /^\p{Lu}/u.test(line) && /\s/u.test(left)) {
        add('paragraphs', end, offset, previous.endsWith('\r\n') ? '\r\n\r\n' : '\n\n', 'Отделить новый абзац пустой строкой')
      }
    }
    previous = line
    offset += line.length
  }

  for (const m of text.matchAll(/(?<=[\p{L}»”"] )(-{1,2}|–)(?= [\p{L}«“"])/gu))
    add('dash', m.index, m.index + m[0].length, '—', 'Длинное тире между словами')
  for (const m of text.matchAll(/(?<![.\d])\.{3}(?![.\d])/g))
    add('dots', m.index, m.index + 3, '…', 'Один знак вместо трёх точек')
  for (const m of text.matchAll(/(?<=[\p{L}»”"]) *([,;:!?]|\.(?!\.))(?=[\p{L}«“\s]|$)/gu)) {
    const end = m.index + m[0].length
    const next = text[end] ?? ''
    if (m[1] === '.' && /\p{L}/u.test(next)) continue // Domains and initials.
    const replacement = m[1] + (/[\p{L}«“]/u.test(next) ? ' ' : '')
    if (replacement !== m[0]) add('punctuation', m.index, end, replacement, 'Проверить пробелы у знака')
  }
  for (const m of text.matchAll(/(?<=[а-яёa-z])\u2800+(?=[а-яёa-z])/giu))
    add('blank', m.index, m.index + m[0].length, ' ', 'Пустая ячейка Брайля между буквами')
  for (const m of text.matchAll(/(?<=[а-яёa-z])([\u0300\u0301])\1+/giu))
    add('accents', m.index, m.index + m[0].length, m[1], 'Оставить один знак ударения')
  items.sort((a, b) => a.start - b.start)
  return { items, truncated }
}

export function corrections(items: Suggestion[]) {
  return items.flatMap(item => item.edits).sort((a,b) => a.start - b.start)
}
