import { moveRanges, type Span } from './ranges.ts'
import { cleanWithCounts, plural } from './clean.ts'
import { codeOf, type Settings } from './unicode.ts'
import type { ChangeRule, Correction } from './smart.ts'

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

export function compare(source: string, options: Settings, ranges: Span[] = [], approved: Correction[] = []) {
  const passes: Edit[][] = []
  const history: ChangeRule[] = []
  const run = cleanWithCounts(source, options, (pass, item) => {
    const edits = passes[pass + 1] ??= []
    const last = edits.at(-1)
    const from = item.start + (last ? last.to - last.end : 0)
    edits.push({ start: item.start, end: item.end, from, to: from + item.replacement!.length, steps: [history.length] })
    history.push(item.rule!)
  }, ranges, approved)
  const { text } = run
  const firstPass = (passes[0]?.length ?? 0) + (passes[1]?.length ?? 0)
  const before = lineCounter(source), after = lineCounter(text)
  // Adjacent deletions can share an offset and be encountered out of order.
  const edits = passes.reduce(compose, []).map(({ steps, ...range }) => ({
    ...range, restored: false, followUps: steps.filter(step => step >= firstPass).length,
    sourceLine: before(range.start), resultLine: after(range.from),
    rules: steps.sort((a, b) => a - b).map(index => history[index]),
  }))
  const removed = edits.reduce((n, edit) => n + Number(edit.from === edit.to), 0)
  return { ...run, edits, removed }
}

export type ComparisonData = ReturnType<typeof compare>

// A quote pair is one decision, even with separate edits between its marks.
export function toggleReview(base: ComparisonData, approved: Correction[], kept: ReadonlySet<number>, index: number) {
  const next = new Set(kept)
  const target = base.edits[index]
  const restore = !next.has(index)
  function change(at: number) {
    if (restore) next.add(at)
    else next.delete(at)
  }
  change(index)
  if (target.rules.includes('quotes')) {
    const mate = approved.find(c => c.start === target.start)?.mate
    const other = base.edits.findIndex(e => e.start === mate)
    if (other >= 0) change(other)
  }
  return next
}

// Replay the original non-overlapping edits. Rerunning the cleaner on the
// output would silently erase restored text or change its neighbours.
export function review(source: string, base: ComparisonData, locks: Span[], restored: ReadonlySet<number>): ComparisonData {
  if (!restored.size) return base
  const byRule = { ...base.byRule }
  let { changes, followUps, removed } = base
  const parts: string[] = []
  const moved = moveRanges(locks)
  const kept: Span[] = []
  let cursor = 0, delta = 0
  const edits = base.edits.map((edit, index) => {
    const { start, end } = edit
    const skip = restored.has(index)
    const replacement = skip ? source.slice(start, end) : base.text.slice(edit.from, edit.to)
    parts.push(source.slice(cursor, start), replacement)
    const from = start + delta, to = from + replacement.length
    if (skip) {
      kept.push({ start: from, end: to, restored: true })
      if (edit.from === edit.to) removed--
      changes -= edit.rules.length
      followUps -= edit.followUps
      for (const rule of edit.rules) byRule[rule] = byRule[rule]! - 1
    } else moved.change(start, replacement.length - (end - start))
    delta = to - end
    cursor = end
    return { ...edit, from, to, restored: skip }
  })
  const text = parts.join('') + source.slice(cursor)
  const line = lineCounter(text)
  for (const edit of edits) edit.resultLine = line(edit.from)
  const ranges = moved.finish().concat(kept).sort((a,b) => a.start - b.start)
  return { ...base, byRule, changes, followUps, removed, text, edits, ranges }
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
  if (value === '"') return 'Прямая кавычка'
  if (value === '«' || value === '»') return value === '«' ? 'Открывающая «' : 'Закрывающая »'
  if (/[\p{L}\p{P}\p{S}\p{M}]/u.test(value)) {
    const visible = [...value.slice(0, 65)].slice(0, 32).join('').replace(/\r?\n/g, '↵').replace(/ /g, '␣').replace(/\u2800/g, 'BRL')
    return '«' + visible + (value.length > 32 ? '…' : '') + '»'
  }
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
