import { useMemo, useState } from 'react'
import { ChartNoAxesColumn, ChevronDown, Download, Eye, LockKeyhole, ShieldCheck } from 'lucide-react'
import { plural, type Settings } from './clean'
import { useAnalysis, Waiting } from './useAnalysis'
import type { Task } from './analysis'
import { formatReport, metricKeys, metrics, modes, reasons, type Mode, type Run, type ReportData } from './analytics'
import { downloadFile } from './download'
import './analytics.css'

const formatNumber = new Intl.NumberFormat('ru-RU')
const number = (n: number) => formatNumber.format(n)

function Changes({ report }: { report: ReportData }) {
  const applied = report.rules.filter(row => row.count).sort((a,b) => b.count - a.count)
  const [selected, setSelected] = useState<string | null>(null)
  const total = report.changes
  const active = applied.find(row => row.id === selected)
  const unit = plural(total, ['замена','замены','замен']).split(' ').at(-1)
  const percent = active ? 100 * active.count / total : 0
  const value = active
    ? (percent < 1 ? '<1' : percent > 99 && percent < 100 ? '>99' : Math.round(percent)) + '%'
    : number(total)
  let offset = 0
  const chart = applied.map((row, i) => {
    const length = row.count * 100 / total
    const gap = applied.length === 1 ? 0 : Math.min(.95, length * .12)
    const start = offset
    offset += length
    return { ...row, length: length - gap, start, color: i < 10 ? 'var(--slice-' + i + ')' : 'hsl(' + (i * 137 % 360) + ' 54% 54%)' }
  })
  return <section className="changes-visual">
    <h3>Замены по правилам</h3>
    <div className="chart-and-key">
      <div className="change-ring" aria-live="polite">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="52" stroke="var(--stroke)"/>
          {chart.map(slice => <circle key={slice.id} cx="60" cy="60" r="52"
            pathLength="100" stroke={slice.color} strokeDasharray={slice.length + ' ' + (100 - slice.length)}
            opacity={active && active.id !== slice.id ? .2 : 1}
            transform={`rotate(${slice.start * 3.6} 60 60)`}/>)}
        </svg>
        <strong className={value.length > 5 ? 'long-total' : ''}>{value}</strong>
        <span>{active ? number(active.count) + ' из ' + number(total) : unit}</span>
      </div>
      {chart.length ? <ul>
        {chart.map(slice => <li key={slice.id}>
          <button type="button" aria-pressed={selected === slice.id}
            title="Показать долю замен" onClick={() => setSelected(selected === slice.id ? null : slice.id)}>
            <i style={{ backgroundColor: slice.color }} aria-hidden="true"/>
            <span>{slice.name}</span><b>{number(slice.count)}</b>
          </button>
        </li>)}
      </ul> : <p>Выбранные правила не изменили текст.</p>}
    </div>
    {report.followUps > 0 && <p className="count-note">Из них при повторной проверке пробелов и строк — {number(report.followUps)}.</p>}
  </section>
}

function Comparison({ report }: { report: ReportData }) {
  return <section className="compare-metrics">
    <h3>До и после</h3>
    <table aria-label="Сравнение текста">
      <thead><tr><th scope="col">Показатель</th><th scope="col">До</th><th scope="col">После</th><th scope="col">Разница</th></tr></thead>
      <tbody>{metricKeys.map(key => {
        const a = report.before[key], b = report.after[key]
        return <tr key={key}>
          <th scope="row">{metrics[key]}</th>
          <td>{number(a)}</td><td>{number(b)}</td>
          <td className={b === a ? 'identical' : 'different'}>{b > a ? '+' : ''}{number(b-a)}</td>
        </tr>
      })}</tbody>
    </table>
  </section>
}

export function CleanupReport({ source, result, mode, options, inspect }: {
  source: string, result: Run, mode: Mode, options: Settings, inspect: () => void
}) {
  const task = useMemo<Task<'report'>>(() => {
    // Drop the comparison's potentially large list of edit positions.
    const { text, changes, initial, followUps, byRule, ranges } = result
    return { kind: 'report', args: [source, { text, changes, initial, followUps, byRule, ranges }, options, mode] }
  }, [source, result, options, mode])
  const report = useAnalysis(task)
  if (!report) return <Waiting>Собираю отчёт…</Waiting>
  function save(format: 'txt' | 'json') {
    downloadFile('unmark-report.' + format, formatReport(report!, format),
      format === 'json' ? 'application/json' : 'text/plain')
  }
  return <div className="analysis-view">
    <div className="run-settings">
      <ChartNoAxesColumn/>{modes[mode]}{mode === 'custom' ? '' : ' очистка'}
      <span>Правила · {report.rules.filter(row => row.enabled).length} из {report.rules.length}</span>
    </div>
    <div className="analysis-grid"><Changes report={report}/><Comparison report={report}/></div>
    {report.remaining.length ? <details className="leftovers">
      <summary><ChevronDown/>Находки в результате <b>{number(report.after.findings)}</b></summary>
      <ul>{report.remaining.map(group =>
        <li key={group.reason + group.code + group.name}>
          <code>{group.code}</code><span>{group.name}</span>
          <small>{reasons[group.reason]}</small><b>{number(group.count)}</b>
        </li>)}
      </ul>
      <button className="short" onClick={inspect}><Eye/>Показать в тексте</button>
    </details> : <div className="no-hits"><ShieldCheck/>В результате нет совпадений по проверенным признакам.</div>}
    <div className="exports">
      <p><LockKeyhole/>Отчёт не содержит фрагментов текста</p>
      <div>
        <button className="short" aria-label="Скачать отчёт в TXT" onClick={() => save('txt')}><Download/>TXT</button>
        <button className="short" aria-label="Скачать отчёт в JSON" onClick={() => save('json')}><Download/>JSON</button>
      </div>
    </div>
  </div>
}
