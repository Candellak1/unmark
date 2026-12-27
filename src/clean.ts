import { moveRanges, type Span } from './ranges.ts'
import { findings, type Settings, type Finding } from './unicode.ts'
import type { ChangeRule, Correction } from './smart.ts'
export { rules, deep, gentle, type Settings } from './unicode.ts'

export function clean(source: string, options: Settings) {
  const { text, changes } = cleanWithCounts(source, options)
  return { text, changes }
}

// Count committed edits at the same point where they enter the output.
// Only the comparison view requests the exact positions of those edits.
export function cleanWithCounts(source: string, options: Settings,
  onChange?: (pass: number, item: Finding | Correction) => void, ranges: Span[] = [], approved: Correction[] = []) {
  let changes = 0, initial = 0, followUps = 0
  const byRule: Partial<Record<ChangeRule, number>> = {}
  let text = source
  // The dialog supplies disjoint, explicitly approved edits in source coordinates.
  // Run them before whitespace cleanup so a soft hyphen at a line end is still visible.
  if (approved.length) {
    for (const _ of findings(source, ranges)) initial++
    const moved = moveRanges(ranges)
    const parts: string[] = []
    let cursor = 0, lock = 0
    for (const item of approved) {
      while (ranges[lock]?.end <= item.start) lock++
      if (item.start < cursor || item.end <= item.start || item.end > source.length ||
          ranges[lock]?.start < item.end) continue
      moved.change(item.start, item.replacement.length - (item.end - item.start))
      onChange?.(-1, item)
      parts.push(source.slice(cursor, item.start), item.replacement)
      cursor = item.end
      changes++
      byRule[item.rule] = (byRule[item.rule] ?? 0) + 1
    }
    text = parts.join('') + source.slice(cursor)
    ranges = moved.finish()
  }
  // Removing a soft hyphen can bring two spaces together. Re-evaluate only
  // whitespace on subsequent passes, always using the current protection map.
  for (let pass = 0; pass < 3; pass++) {
    const moved = ranges.length ? moveRanges(ranges) : null
    let cursor = 0
    const parts: string[] = []
    for (const item of findings(text, ranges)) {
      if (pass === 0 && !approved.length) initial++
      if (item.locked || !item.rule || !options[item.rule] || item.replacement === undefined) continue
      if (pass && !['spaces', 'trailing', 'lines'].includes(item.rule)) continue
      moved?.change(item.start, item.replacement.length - (item.end - item.start))
      onChange?.(pass, item)
      parts.push(text.slice(cursor, item.start), item.replacement)
      cursor = item.end
      changes++
      byRule[item.rule] = (byRule[item.rule] ?? 0) + 1
      if (pass > 0) followUps++
    }
    if (!cursor) break
    parts.push(text.slice(cursor))
    text = parts.join('')
    if (moved) ranges = moved.finish()
    if (!options.spaces && !options.trailing && !options.lines) break
    if (!/ {2}|[ \t]($|[\n\r\u0085\u2028\u2029])|(?:\r?\n){3}/.test(text)) break
  }
  return { text, changes, initial, followUps, byRule, ranges }
}

const graphemes = new Intl.Segmenter('ru', { granularity: 'grapheme' })
const words = new Intl.Segmenter('ru', { granularity: 'word' })

export function stats(value: string) {
  // Plain Russian / Latin prose has one UTF-16 unit per grapheme except
  // CRLF. Combining marks, emoji and other scripts use the full segmenter.
  let chars = value.length
  if (/[^\u0000-\u00ff\u0400-\u0482\u048a-\u052f\u2000-\u200b\u2010-\u206f\ufeff]/.test(value)) {
    chars = 0
    for (const _ of graphemes.segment(value)) chars++
  } else if (value.includes('\r')) {
    for (let at = value.indexOf('\r\n'); at >= 0; at = value.indexOf('\r\n', at + 2)) chars--
  }
  let count = 0
  for (const word of words.segment(value)) if (word.isWordLike) count++
  let lines = value ? 1 : 0
  const breaks = /\r\n?|[\n\u0085\u2028\u2029]/g
  while (breaks.test(value)) lines++
  return [chars, count, lines]
}

export function plural(n: number, forms: string[]) {
  const units = n % 10
  const teens = n % 100 >= 11 && n % 100 <= 14
  const index = teens ? 2 : units === 1 ? 0 : units >= 2 && units <= 4 ? 1 : 2
  return n.toLocaleString('ru-RU') + ' ' + forms[index]
}
