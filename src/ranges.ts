// Sorted, disjoint, half-open UTF-16 ranges, just like textarea selections.
export type Span = { start: number, end: number, restored?: boolean }

const graphemes = new Intl.Segmenter('ru', { granularity: 'grapheme' })
export function protect(text: string, ranges: Span[], start: number, end: number) {
  if (start >= end || start < 0 || end > text.length) return ranges
  const clusters = graphemes.segment(text)
  const last = clusters.containing(end - 1)!
  start = clusters.containing(start)!.index
  end = last.index + last.segment.length
  if (ranges.some(r => r.start <= start && r.end >= end)) return ranges
  const result: Span[] = []
  for (const range of ranges) {
    if (range.end <= start || range.start >= end) result.push(range)
    else {
      start = Math.min(start, range.start)
      end = Math.max(end, range.end)
    }
  }
  return [...result, { start, end }].sort((a, b) => a.start - b.start)
}

// Anchor the change at the post-input caret when possible. A plain common
// prefix is ambiguous when inserting/deleting inside a run of identical spaces.
export function reanchor(ranges: Span[], before: string, after: string, caret: number) {
  if (!ranges.length || before === after) return ranges
  const delta = after.length - before.length
  let left = 0, right = before.length
  const at = Math.max(0, Math.min(after.length, caret))
  while (right > 0 && right + delta > at && before[right-1] === after[right+delta-1]) right--
  while (left < right && left < right + delta && before[left] === after[left]) left++
  return ranges.flatMap(({ start, end }) => {
    if (end <= left) return [{ start, end }]
    if (start >= right) return [{ start: start + delta, end: end + delta }]
    if (left <= start && right >= end) return []
    return [{ start: start < left ? start : right + delta, end: end > right ? end + delta : left }]
  })
}

// Called in document order. Edits that touch a protected span are skipped,
// so only the cumulative length difference before the span is relevant.
export function moveRanges(ranges: Span[]) {
  const moved: Span[] = []
  let index = 0, delta = 0
  function flush(until: number) {
    while (index < ranges.length && ranges[index].end <= until) {
      const r = ranges[index++]
      moved.push({ start: r.start + delta, end: r.end + delta })
    }
  }
  return {
    change(start: number, difference: number) {
      flush(start)
      delta += difference
    },
    finish() { flush(Infinity); return moved },
  }
}
