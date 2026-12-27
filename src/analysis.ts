import { cleanWithCounts, stats, type Settings } from './clean.ts'
import { buildReport } from './analytics.ts'
import { suggest, recommend, type Correction } from './smart.ts'
import type { Span } from './ranges.ts'

// Keep both execution paths on the same functions. In particular, never
// approximate graphemes or change the cleaning rules for long documents.
export const operations = {
  clean: (source: string, rules: Settings, ranges: Span[], approved: Correction[]) =>
    cleanWithCounts(source, rules, undefined, ranges, approved),
  stats,
  report: buildReport,
  hints: (source: string, ranges: Span[]) => ({
    ...suggest(source, ranges), advice: recommend(source, ranges),
  }),
}
export type Operation = keyof typeof operations
export type Task<K extends Operation = Operation> = {
  [P in K]: { kind: P, args: Parameters<typeof operations[P]> }
}[K]
export type Answer<K extends Operation> = ReturnType<typeof operations[K]>

export function execute(task: Task) {
  switch (task.kind) {
    case 'clean': return operations.clean(...task.args)
    case 'stats': return operations.stats(...task.args)
    case 'report': return operations.report(...task.args)
    case 'hints': return operations.hints(...task.args)
  }
}
