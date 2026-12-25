import { cleanWithCounts, plural } from './clean.ts'
import { codeOf, type Rule, type Settings } from './unicode.ts'

// Half-open UTF-16 offsets, as in the two editors. A deletion has from === to.
interface Edit {
  start: number
  end: number
  from: number
  to: number
  steps: number[]
}

// Compose A → B and B → C in one sweep on their shared B axis. An edit
// consumed by a later pass belongs to the same visible change. Edits merely
// touching at a boundary (including two adjacent deletions) stay separate.
function compose(first: Edit[], second: Edit[]) {
  if (!first.length) return second
  const result: Edit[] = []
  let i = 0, j = 0, back = 0, forward = 0
  while (i < first.length || j < second.length) {
    const a = first[i], b = second[j]
    if (!b || (a && a.to <= b.start)) {
      result.push({ ...a, from: a.from + forward, to: a.to + forward })
      back = a.end - a.to
      i++
    } else if (!a || b.end <= a.from) {
      result.push({ ...b, start: b.start + back, end: b.end + back })
      forward = b.to - b.end
      j++
    } else {
      const left = Math.min(a.from, b.start)
      const start = left + back, from = left + forward
      let right = Math.max(a.to, b.end)
      const steps: number[] = []
      while (first[i]?.from < right || second[j]?.start < right) {
        while (first[i]?.from < right) {
          const prior = first[i++]
          right = Math.max(right, prior.to)
          back = prior.end - prior.to
          for (const step of prior.steps) steps.push(step)
        }
        while (second[j]?.start < right) {
          const next = second[j++]
          right = Math.max(right, next.end)
          forward = next.to - next.end
          for (const step of next.steps) steps.push(step)
        }
      }
      result.push({ start, end: right + back, from, to: right + forward, steps })
    }
  }
  return result
}

// Edits are monotonic on both sides, so each line break is visited once.
function lineCounter(text: string) {
  const breaks = text.matchAll(/\r\n?|[\n\u0085\u2028\u2029]/g)
  let line = 1, next = breaks.next()
  return (offset: number) => {
    while (!next.done && next.value.index < offset) {
      line++
      next = breaks.next()
    }
    return line
  }
}

export function compare(source: string, options: Settings) {
  const passes: Edit[][] = []
  const history: Rule[] = []
  const { text } = cleanWithCounts(source, options, (pass, item) => {
    const edits = passes[pass] ??= []
    const last = edits.at(-1)
    const from = item.start + (last ? last.to - last.end : 0)
    edits.push({ start: item.start, end: item.end, from, to: from + item.replacement!.length, steps: [history.length] })
    history.push(item.rule!)
  })
  const before = lineCounter(source), after = lineCounter(text)
  // Adjacent deletions can share an offset and be encountered out of order.
  const edits = passes.reduce(compose, []).map(({ steps, ...range }) => ({
    ...range, sourceLine: before(range.start), resultLine: after(range.from),
    rules: steps.sort((a, b) => a - b).map(index => history[index]),
  }))
  const removed = edits.reduce((n, edit) => n + Number(edit.from === edit.to), 0)
  return { text, edits, removed }
}

const names: Record<string, string> = {
  '\u200b': 'Пробел нулевой ширины', '\ufeff': 'Метка BOM', '\u00ad': 'Мягкий перенос',
  '\u2060': 'Запрет разрыва', '\u00a0': 'Неразрывный пробел', '\u202f': 'Узкий неразрывный пробел',
  '\u2028': 'Разделитель строк', '\u2029': 'Разделитель абзацев', '\u0085': 'Переход на новую строку',
}
export function describeEdit(value: string) {
  if (!value) return 'Удалено'
  if (/^ +$/.test(value)) return plural(value.length, ['пробел', 'пробела', 'пробелов'])
  if (/^\t+$/.test(value)) return plural(value.length, ['табуляция', 'табуляции', 'табуляций'])
  if (/^(?:\r?\n)+$/.test(value)) return plural(value.split('\n').length - 1, ['перенос строки', 'переноса строки', 'переносов строки'])
  if (value.length === 1) return (names[value] ?? (/\p{Zs}/u.test(value) ? 'Особый пробел' : 'Управляющий знак')) + ' · ' + codeOf(value.charCodeAt(0))
  const runs = value.matchAll(/(\r\n|[\s\S])\1*/gu)
  const parts: string[] = []
  for (const [run, unit] of runs) {
    if (parts.length === 5) return parts.join(' + ') + ' + …'
    parts.push(run.length === unit.length || /^[ \n\t\r]/.test(run)
      ? describeEdit(run) : describeEdit(unit) + ' × ' + run.length / unit.length)
  }
  return parts.join(' + ')
}
