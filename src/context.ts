// Only trim unmarked gaps in the inspector and comparison. All offsets,
// numbers, downloads and clipboard data still refer to the full strings.
export function excerpt(value: string, clusters: Intl.Segments, start: number, end: number) {
  if (end - start <= 1200) return value.slice(start, end)
  const left = clusters.containing(start + 180)!
  const right = clusters.containing(end - 180)!
  const head = left.index + left.segment.length
  if (head >= right.index) return value.slice(start, end)
  return value.slice(start, head) + ' […] ' + value.slice(right.index, end)
}
