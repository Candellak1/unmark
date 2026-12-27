import { stats, type cleanWithCounts } from './clean.ts'
import { findings, rules, type Rule, type Settings } from './unicode.ts'
import { titles, type SmartRule } from './smart.ts'

export const modes = { gentle: 'Бережная', deep: 'Глубокая', custom: 'Свой режим' }
export type Mode = keyof typeof modes
export type Run = ReturnType<typeof cleanWithCounts>
export const metrics = {
  characters: 'Символы',
  words: 'Слова',
  lines: 'Строки',
  bytes: 'Байты UTF-8',
  findings: 'Находки',
}
export const metricKeys = Object.keys(metrics) as (keyof typeof metrics)[]
export const reasons = {
  protected: 'Защищённый фрагмент',
  restored: 'Правка отменена',
  manual: 'Ручная проверка',
  disabled: 'Правило выключено',
  pending: 'Осталось после очистки',
}
export type Reason = keyof typeof reasons
interface Group {
  name: string
  code: string
  reason: Reason
  count: number
}

function measurements(value: string, count: number) {
  const [characters, words, lines] = stats(value)
  return { characters, words, lines, bytes: new TextEncoder().encode(value).length, findings: count }
}

// Inspect the final text only when the report opens. A replacement can reveal
// another finding, so "remaining" cannot be inferred by subtracting edits.
export function buildReport(source: string, run: Run, options: Settings, mode: Mode) {
  const groups = new Map<string, Group>()
  let remaining = 0
  for (const item of findings(run.text, run.ranges)) {
    const reason: Reason = item.restored ? 'restored' : !item.rule ? 'manual' : item.locked ? 'protected'
      : options[item.rule] ? 'pending' : 'disabled'
    const name = item.locked && item.rule && !item.restored ? item.name + ' · ' + item.locked : item.name
    const key = [item.code, name, reason].join('|')
    const group = groups.get(key)
    if (group) group.count++
    else groups.set(key, { name, code: item.code, reason, count: 1 })
    remaining++
  }
  const ruleKeys = Object.keys(rules) as Rule[]
  const basic = ruleKeys.map(id => ({
    id, name: rules[id][0], enabled: options[id], count: run.byRule[id] ?? 0,
  }))
  const extra = (Object.keys(titles) as SmartRule[]).filter(id => id in run.byRule).map(id => ({
    id, name: titles[id], enabled: true, count: run.byRule[id] ?? 0,
  }))
  const breakdown = [...basic, ...extra]
  return {
    schema: 1,
    mode,
    before: measurements(source, run.initial),
    after: measurements(run.text, remaining),
    changes: run.changes,
    followUps: run.followUps,
    rules: breakdown,
    remaining: [...groups.values()].sort((a,b) => b.count - a.count),
  }
}

export type ReportData = ReturnType<typeof buildReport>

export function formatReport(report: ReportData, format: 'txt' | 'json') {
  if (format === 'json') return JSON.stringify(report, null, 2) + '\n'
  const out = [
    'unmark • Отчёт об очистке', modes[report.mode], '',
    'Показатель\tДо\tПосле\tРазница',
    ...metricKeys.map(key => {
      const a = report.before[key], b = report.after[key]
      return [metrics[key], a, b, (b > a ? '+' : '') + (b - a)].join('\t')
    }),
    '', 'Всего замен\t' + report.changes,
    'Из них при повторной проверке пробелов и строк\t' + report.followUps, '',
    'Правило\tВключено\tЗамен',
    ...report.rules.map(rule => [rule.name, rule.enabled ? 'Да' : 'Нет', rule.count].join('\t')),
    '', 'Находки в результате',
  ]
  if (report.remaining.length) {
    out.push('Код\tТип\tПричина\tКоличество')
    for (const item of report.remaining) {
      out.push([item.code, item.name, reasons[item.reason], item.count].join('\t'))
    }
  } else out.push('Совпадений нет')
  out.push('', 'Символы считаются по графемам. Серия пробелов может быть одной заменой.')
  return out.join('\n') + '\n'
}
