import type { Span } from './ranges'
import { Fragment, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Eye, ShieldCheck, Check, LockKeyhole, AlertTriangle } from 'lucide-react'
import { plural } from './clean'
import { inspect, rules, codeOf, type Finding, type Settings } from './unicode'
import { excerpt } from './context'
import './inspector.css'

const tones = {
  fix: 'Исправить',
  choice: 'По выбору',
  review: 'Проверить',
}
const pageSize = 60
const segmenter = new Intl.Segmenter('ru', { granularity: 'grapheme' })
const types = Object.keys(tones) as (keyof typeof tones)[]
const keyOf = (item: Finding) => item.code + item.tag + item.name
function tone(item: Finding, options: Settings) {
  if (item.locked || !item.rule) return 'review'
  return options[item.rule] ? 'fix' : 'choice'
}
function label(item: Finding, value: string) {
  const size = item.end - item.start
  if (item.tag === 'ABC') return value.slice(item.start, item.end)
  if (item.code.includes(' + U+')) return 'SP/TAB ×' + size
  if (item.tag === 'LF') return '↵ ×' + (value.slice(item.start, item.end).match(/\n/g)?.length ?? 0)
  return item.tag === 'SP' && size > 1 ? 'SP ×' + size : item.tag
}
function replacement(item: Finding) {
  if (!item.replacement) return 'Удалить'
  return item.replacement === ' ' ? 'Заменить пробелом'
    : item.replacement === '\n' ? 'Заменить переносом строки' : 'Оставить одну пустую строку'
}
function Alphabets({ word }: { word: string }) {
  const chars = [...new Set(word)]
  return <div className="alphabets">{['Латиница','Кириллица'].map((name, idx) =>
    <div key={name}>{name}
      <b>{chars.filter(ch => /\p{Script=Latin}/u.test(ch) === !idx)
        .map(ch => ch + ' ' + codeOf(ch.codePointAt(0)!)).join(', ')}</b>
    </div>)}</div>
}

export function Inspector({ value, options, apply, close, ranges }: {
  value: string, options: Settings, ranges?: Span[], apply?: (next: Settings) => void, close: () => void
}) {
  const [draft, setDraft] = useState(options)
  const [selected, setSelected] = useState(0)
  const [preview, setPreview] = useState<number | null>(null)
  const display = useRef<HTMLDivElement>(null)
  const { items, counts, clusters } = useMemo(() => {
    const items = inspect(value, ranges)
    const counts = new Map<string, number>()
    for (const item of items) counts.set(keyOf(item), (counts.get(keyOf(item)) ?? 0) + 1)
    return { items, counts, clusters: segmenter.segment(value) }
  }, [value, ranges])
  const totals = useMemo(() => {
    const tally = { fix: 0, choice: 0, review: 0 }
    for (const item of items) tally[tone(item, draft)]++
    return tally
  }, [items, draft])

  if (!items.length) return <div className="clear-report">
    <ShieldCheck/><h3>Совпадений нет</h3>
    <p>Проверенные типы символов и смешанные слова не найдены.</p>
    <button className="short" onClick={close}>Готово</button>
  </div>

  const start = Math.floor(selected / pageSize) * pageSize
  const stop = Math.min(start + pageSize, items.length)
  function jump(index: number) {
    setPreview(null)
    setSelected(index)
    requestAnimationFrame(() => display.current?.querySelector<HTMLElement>('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }))
  }
  function nextOf(kind: keyof typeof tones) {
    for (let step = 1; step <= items.length; step++) {
      const index = (selected + step) % items.length
      if (tone(items[index], draft) === kind) return jump(index)
    }
  }
  const current = preview !== null && preview >= start && preview < stop ? preview : selected
  const active = items[current]
  const category = tone(active, draft)
  const kindCount = (item: Finding) => plural(counts.get(keyOf(item))!, ['совпадение','совпадения','совпадений'])
  const rule = active.rule
  let cursor = start ? Math.max(items[start - 1].end, items[start].start - 180) : 0
  const firstInCluster = clusters.containing(items[start].start)
  if (firstInCluster && firstInCluster.index < cursor) cursor = firstInCluster.index
  const markers = items.slice(start, stop).map((item, i) => {
    const index = start + i
    const from = cursor
    // Render the complete grapheme before its badges so a family or flag is never split.
    const partOfCluster = /^(ZWJ|ZWNJ|VS\d+|TAG|CGJ|ACC)$/.test(item.tag)
    if (partOfCluster) {
      const cluster = clusters.containing(item.start)!
      cursor = Math.max(cursor, cluster.index + cluster.segment.length)
    } else cursor = Math.max(cursor, item.end)
    const title = [item.code, item.name, kindCount(item)].join(' · ')
    const preceding = excerpt(value, clusters, from, partOfCluster ? cursor : item.start)
    return <Fragment key={index}>
      {preceding}
      <button className={'mark ' + tone(item, draft)} title={title} aria-label={title}
        aria-pressed={selected === index} data-active={current === index}
        onMouseEnter={() => setPreview(index)} onMouseLeave={() => setPreview(null)}
        onFocus={() => setSelected(index)} onClick={() => { setSelected(index); setPreview(null) }}>
        {label(item, value)}
      </button>
      {item.tag === 'LF' && '\n'}
    </Fragment>
  })
  return <div className="inspector">
    <div className="report-bar">
      <div className="legend">
        {types.map(kind => <button key={kind} className={kind} disabled={!totals[kind]}
          onClick={() => nextOf(kind)} title="Перейти к следующему совпадению этой группы">
          <i/>{tones[kind]} <b>{totals[kind]}</b>
        </button>)}
      </div>
      <div className="stepper">
        <button className="icon" aria-label="Предыдущий символ" disabled={selected === 0} onClick={() => jump(selected - 1)}><ChevronLeft/></button>
        <span>{current + 1} из {items.length}</span>
        <button className="icon" aria-label="Следующий символ" disabled={selected + 1 === items.length} onClick={() => jump(selected + 1)}><ChevronRight/></button>
      </div>
    </div>
    <div className="review-grid">
      <div className="reading" ref={display} dir="auto" tabIndex={0} aria-label="Текст с подсветкой">
        {start > 0 && '…'}{markers}{stop === items.length ? excerpt(value, clusters, cursor, value.length) : value.slice(cursor, Math.min(cursor + 180, items[stop].start)) + '…'}
      </div>
      <aside className={'detail ' + category}>
        <div className="char-code"><code>{active.code}</code><span>{kindCount(active)}</span></div>
        <h3>{active.name}</h3>
        <p>{active.detail}</p>
        {active.tag === 'ABC' && <Alphabets word={value.slice(active.start,active.end)}/>}
        {active.locked || !rule ?
          <div className="locked">
            <strong><LockKeyhole/>{active.locked}</strong>
            <p>Автоматическая замена отключена. Изменить можно вручную в исходнике.</p>
          </div> : apply ?
          <label className="rule-toggle">
            <input type="checkbox" checked={draft[rule]} onChange={event => setDraft({ ...draft, [rule]: event.target.checked })}/>
            <span>{replacement(active)}<small>Для всего правила «{rules[rule][0]}» вне защищённых участков</small></span>
          </label> :
          <div className="locked"><strong><Eye/>Только просмотр</strong><p>Действия можно выбрать в исходном тексте.</p></div>}
      </aside>
    </div>
    <div className="report-bottom">
      <p>{totals.review ? <AlertTriangle/> : <Eye/>}
        {totals.review ? 'Проверь выделенное красным. Эти фрагменты сохранятся.' : 'Нажми на метку, чтобы увидеть подробности.'}
      </p>
      {apply ? <button className="primary" onClick={() => apply(draft)}><Check/>Применить и очистить</button>
        : <button className="short" onClick={close}>Готово</button>}
    </div>
  </div>
}
