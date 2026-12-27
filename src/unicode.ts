import type { Span } from './ranges.ts'
import { protectedText } from './protection.ts'

export const rules = {
  invisible: ['Пробелы нулевой ширины и BOM', 'Убрать U+200B и U+FEFF в обычном тексте.'],
  hyphens: ['Мягкие переносы', 'Убрать невидимые точки переноса U+00AD.'],
  spaces: ['Повторяющиеся пробелы', 'Оставить один обычный пробел между словами.'],
  trailing: ['Пробелы в конце строк', 'Убрать пробелы и табуляцию перед переносом строки и в конце текста.'],
  special: ['Особые пробелы', 'Заменить типографские пробелы обычными, сохранив связь числа с единицей измерения.'],
  tabs: ['Табуляция', 'Заменить табуляцию пробелом вне отступов и распознанных таблиц.'],
  lines: ['Пустые строки', 'Оставить максимум одну пустую строку между абзацами.'],
  breaks: ['Разделители строк и абзацев', 'Заменить NEL, LS и PS переносами строк. Абзацы разделить пустой строкой.'],
  controls: ['Управляющие коды', 'Убрать отдельные непечатные коды C0 и C1. Не применять к данным терминала.'],
  join: ['Запрет разрыва', 'Убрать U+2060. Это может изменить перенос слов.'],
} as const
export type Rule = keyof typeof rules
export type Settings = Record<Rule, boolean>
export const gentle: Settings = {
  invisible: true, hyphens: true, spaces: true, trailing: true, special: false,
  tabs: false, lines: false, breaks: false, controls: false, join: false,
}
export const deep: Settings = { ...gentle, special: true, tabs: true, lines: true, breaks: true }

interface Description {
  tag: string
  name: string
  detail: string
  rule?: Rule
  replacement?: string
}
export interface Finding extends Description {
  code: string
  start: number
  end: number
  locked: string
  restored?: boolean
}
export function codeOf(point: number) {
  return 'U+' + point.toString(16).toUpperCase().padStart(4, '0')
}
const spaces: Record<number, string> = {
  0xA0: 'No-Break Space', 0x1680: 'Ogham Space Mark', 0x2000: 'En Quad', 0x2001: 'Em Quad',
  0x2002: 'En Space', 0x2003: 'Em Space', 0x2004: 'Three-Per-Em Space', 0x2005: 'Four-Per-Em Space',
  0x2006: 'Six-Per-Em Space', 0x2007: 'Figure Space', 0x2008: 'Punctuation Space',
  0x2009: 'Thin Space', 0x200A: 'Hair Space', 0x202F: 'Narrow No-Break Space',
  0x205F: 'Medium Mathematical Space', 0x3000: 'Ideographic Space',
}
const direction: Record<number, string> = {
  0x61C: 'ALM', 0x200E: 'LRM', 0x200F: 'RLM', 0x202A: 'LRE', 0x202B: 'RLE', 0x202C: 'PDF',
  0x202D: 'LRO', 0x202E: 'RLO', 0x2066: 'LRI', 0x2067: 'RLI', 0x2068: 'FSI', 0x2069: 'PDI',
}
const symbols: Record<number, Description> = {
  0x2800: { tag: 'BRL', name: 'Пустая ячейка Брайля', detail: 'Выглядит как пробел. В тексте Брайля и символьных рисунках её стоит сохранить.' },
  0xFFA0: { tag: 'HWHF', name: 'Полуширинный заполнитель хангыль', detail: 'Может быть частью корейского текста.' },
  0xFFF9: { tag: 'IAA', name: 'Начало межстрочной аннотации', detail: 'Задаёт начало фрагмента с пояснением.' },
  0xFFFA: { tag: 'IAS', name: 'Разделитель межстрочной аннотации', detail: 'Отделяет пояснение от основного текста.' },
  0xFFFB: { tag: 'IAT', name: 'Конец межстрочной аннотации', detail: 'Завершает фрагмент с пояснением.' },
  0x200B: { tag: 'ZWSP', name: 'Zero Width Space', detail: 'Пробел нулевой ширины. Может задавать место переноса слова.', rule: 'invisible', replacement: '' },
  0xFEFF: { tag: 'BOM', name: 'Zero Width No-Break Space', detail: 'В начале текста может быть меткой порядка байтов. Внутри строки запрещает разрыв.', rule: 'invisible', replacement: '' },
  0xAD: { tag: 'SHY', name: 'Soft Hyphen', detail: 'Мягкий перенос. Дефис виден только при переносе слова.', rule: 'hyphens', replacement: '' },
  0x2060: { tag: 'WJ', name: 'Word Joiner', detail: 'Не даёт разделить соседние символы при переносе строки.', rule: 'join', replacement: '' },
  0x200C: { tag: 'ZWNJ', name: 'Zero Width Non-Joiner', detail: 'Разделяет начертания букв, например в персидском письме.' },
  0x200D: { tag: 'ZWJ', name: 'Zero Width Joiner', detail: 'Связывает части эмодзи или буквы. Удаление может изменить их вид.' },
  0x180E: { tag: 'MVS', name: 'Mongolian Vowel Separator', detail: 'Влияет на форму букв монгольского письма.' },
  0x115F: { tag: 'HCF', name: 'Hangul Choseong Filler', detail: 'Может быть частью слога корейского письма.' },
  0x1160: { tag: 'HJF', name: 'Hangul Jungseong Filler', detail: 'Может быть частью слога корейского письма.' },
  0x3164: { tag: 'HF', name: 'Hangul Filler', detail: 'Заполнитель корейского письма выглядит как пустое место.' },
  0x034F: { tag: 'CGJ', name: 'Combining Grapheme Joiner', detail: 'Влияет на порядок комбинируемых знаков.' },
  0xFFFD: { tag: '�', name: 'Replacement Character', detail: 'Возможная потеря данных при декодировании. Исходный знак нельзя определить по этой замене.' },
  0x85: { tag: 'NEL', name: 'Next Line', detail: 'Переход на следующую строку.', rule: 'breaks', replacement: '\n' },
  0x2028: { tag: 'LS', name: 'Line Separator', detail: 'Разделитель строк Unicode.', rule: 'breaks', replacement: '\n' },
  0x2029: { tag: 'PS', name: 'Paragraph Separator', detail: 'Разделитель абзацев Unicode.', rule: 'breaks', replacement: '\n\n' },
  0x0B: { tag: 'VT', name: 'Vertical Tabulation', detail: 'Вертикальная табуляция влияет на вёрстку.' },
  0x0C: { tag: 'FF', name: 'Form Feed', detail: 'Разрыв страницы может быть нужен для печати.' },
  0x1B: { tag: 'ESC', name: 'Escape', detail: 'Может начинать управляющую последовательность терминала.' },
}
export function describe(point: number): Description {
  if (symbols[point]) return symbols[point]
  if (spaces[point]) return {
    tag: ({ 160: 'NBSP', 8239: 'NNBSP', 8201: 'THIN', 8199: 'FIG' } as Record<number, string>)[point] ?? 'SP',
    name: spaces[point], detail: 'Типографский пробел. Замена может изменить ширину отступа или перенос строки.', rule: 'special', replacement: ' ',
  }
  if (direction[point]) return { tag: direction[point], name: 'Направление письма', detail: 'Управляет порядком отображения текста. Проверь смешанные направления чтения.' }
  if ((point >= 0xfe00 && point <= 0xfe0f) || (point >= 0xe0100 && point <= 0xe01ef)) {
    const n = point < 0x10000 ? point - 0xfe00 + 1 : point - 0xe0100 + 17
    return { tag: 'VS' + n, name: 'Variation Selector ' + n, detail: 'Меняет вариант начертания символа или отображение эмодзи.' }
  }
  if (point >= 0xd800 && point <= 0xdfff) return { tag: 'UTF', name: 'Непарный суррогат UTF-16', detail: 'Повреждённая пара кодовых единиц. Проверь исходный файл перед экспортом.' }
  if (point < 0x20 || (point >= 0x7f && point < 0xa0)) return {
    tag: point === 0 ? 'NUL' : 'CTRL', name: 'Управляющий символ ' + (point < 0x20 ? 'C0' : 'C1'),
    detail: 'Непечатный код. Удаляй только в обычном тексте.', rule: 'controls', replacement: '',
  }
  if (point >= 0x2061 && point <= 0x2064) return { tag: 'MATH', name: 'Невидимый оператор', detail: 'Может обозначать применение функции, умножение, разделитель или сложение.' }
  if (point >= 0xe0020 && point <= 0xe007f) return { tag: 'TAG', name: 'Unicode Tag', detail: 'Служебная часть составного символа, например флага.' }
  return { tag: 'FMT', name: 'Служебный знак Unicode', detail: 'Может влиять на начертание и разметку. Проверь его роль вручную.' }
}

// Distinguish an ordinary direction control from an unbalanced one in a paragraph.
function unmatchedBidi(text: string) {
  const dangling = new Set<number>()
  if (!/[\u202A-\u202E\u2066-\u2069]/.test(text)) return dangling
  const scopes: { at: number, isolate: boolean }[] = []
  const reset = () => {
    for (const entry of scopes) dangling.add(entry.at)
    scopes.length = 0
  }
  for (const part of text.matchAll(/[\u202A-\u202E\u2066-\u2069\r\n\u2029]/g)) {
    const cp = part[0].charCodeAt(0)
    if (cp < 0x202a) { reset(); continue }
    if (cp === 0x202c) {
      if (!scopes.length || scopes.at(-1)?.isolate) dangling.add(part.index)
      else scopes.pop()
    } else if (cp === 0x2069) {
      while (scopes.length && !scopes.at(-1)?.isolate) scopes.pop()
      if (!scopes.pop()) dangling.add(part.index)
    } else scopes.push({ at: part.index, isolate: cp >= 0x2066 })
  }
  reset()
  return dangling
}

// Match whole letter runs for mixed-script review, but never rewrite lookalikes.
const tokens = /[\p{Script=Latin}\p{Script=Cyrillic}]+|(?:\r?\n){3,}|(?<![ \t])[ \t]+(?=$|[\r\n\u0085\u2028\u2029])| +|\t|\u0301{2,}|\u0300{2,}|[\u2800\p{Cf}\p{Cs}\p{Zs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFFFD]/gu
export function* findings(text: string, ranges: Span[] = []): Generator<Finding> {
  const protectedAt = protectedText(text)
  let rangeIndex = 0
  const unbalanced = unmatchedBidi(text)
  for (const match of text.matchAll(tokens)) {
    const raw = match[0], start = match.index, end = start + raw.length
    const point = raw.codePointAt(0)!
    let code = ''
    let info: Description
    if (/^[\p{Script=Latin}\p{Script=Cyrillic}]/u.test(raw)) {
      if (!/\p{Script=Latin}/u.test(raw) || !/\p{Script=Cyrillic}/u.test(raw)) continue
      code = 'Latn + Cyrl'
      info = { tag: 'ABC', name: 'Смешение алфавитов', detail: 'В одном слове есть и кириллица, и латиница. Проверь написание по оригиналу.' }
    } else if (point === 0x20 || point === 9) {
      const trailing = end === text.length || /[\r\n\u0085\u2028\u2029]/.test(text[end])
      if (trailing && raw.includes(' ') && raw.includes('\t')) code = 'U+0020 + U+0009'
      if (trailing) info = { tag: point === 9 ? 'TAB' : 'SP', name: 'Пробелы в конце строки', detail: 'Остаток горизонтального отступа перед новой строкой.', rule: 'trailing', replacement: '' }
      else if (point === 9) info = { tag: 'TAB', name: 'Tabulation', detail: 'Табуляция выравнивает колонки или задаёт отступ.', rule: 'tabs', replacement: ' ' }
      else {
        if (raw.length < 2) continue
        info = { tag: 'SP', name: 'Повторяющиеся пробелы', detail: 'Несколько обычных пробелов подряд.', rule: 'spaces', replacement: ' ' }
      }
    } else if (point === 10 || point === 13) {
      code = point === 13 ? 'CRLF' : 'U+000A'
      info = { tag: 'LF', name: 'Пустые строки', detail: 'Несколько пустых строк между абзацами.', rule: 'lines', replacement: point === 13 ? '\r\n\r\n' : '\n\n' }
    } else if (point === 0x300 || point === 0x301) {
      info = { tag: 'ACC', name: 'Повторный знак ударения', detail: 'Несколько одинаковых знаков над одной буквой. Проверь начертание в оригинале.' }
    } else if (unbalanced.has(start)) {
      info = { tag: direction[point], name: 'Непарный знак направления', detail: 'В абзаце нет парного знака. Это может изменить порядок чтения. Сверь фрагмент с оригиналом.' }
    } else info = describe(point)
    while (ranges[rangeIndex]?.end <= start) rangeIndex++
    const range = ranges[rangeIndex]
    const manual = range?.start < end
    const locked = manual ? (range.restored ? 'Правка отменена' : 'Защищено вручную') :
      protectedAt(start) || (!info.rule ? 'Только проверка' : '')
    yield { ...info, start, end, code: code || codeOf(point), locked, ...(manual && range.restored ? { restored: true } : {}) }
  }
}

export function inspect(value: string, ranges?: Span[]) {
  return Array.from(findings(value, ranges))
}
