import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ArrowRightLeft, ChevronLeft, ChevronRight, CircleCheck, Minus, Undo2, Redo2 } from 'lucide-react'
import { plural } from './clean'
import { describeEdit, type ComparisonData } from './comparison'
import { codeOf, describe, rules } from './unicode'
import { titles, type SmartRule } from './smart'
import { excerpt } from './context'
import './comparison.css'

const pageSize = 60
const segmenter = new Intl.Segmenter('ru', { granularity: 'grapheme' })
type Changes = ComparisonData['edits']

function tag(value: string) {
  const count = (n: number) => n > 1 ? ' × ' + n.toLocaleString('ru-RU') : ''
  if (/^ +$/.test(value)) return '␣' + count(value.length)
  if (/^\t+$/.test(value)) return 'TAB' + count(value.length)
  if (/^(?:\r?\n)+$/.test(value)) return '↵' + count(value.split('\n').length - 1)
  if (/^[\u0300\u0301]+$/.test(value)) return '◌' + value[0] + count(value.length)
  if (/[\p{L}\p{P}\p{M}\u2800]/u.test(value)) return (value.length > 80 ? value.slice(0,36) + '…' + value.slice(-36) : value).replace(/\r?\n/g, '↵').replace(/ /g, '␣').replace(/\u2800/g, 'BRL')
  if (value.length === 1) return describe(value.charCodeAt(0)).tag
  return '× ' + value.length.toLocaleString('ru-RU')
}

function Side({ value, edits, after, index, select }: {
  value: string, edits: Changes, after: boolean, index: number, select: (i: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const clusters = useMemo(() => segmenter.segment(value), [value])
  const first = Math.floor(index / pageSize) * pageSize
  const stop = Math.min(first + pageSize, edits.length)
  const left = after ? 'from' : 'start'
  const right = after ? 'to' : 'end'
  // Only draw one page of markers. Keep some surrounding context at each edge.
  const start = first ? Math.max(edits[first - 1][right], edits[first][left] - 160) : 0
  const end = stop === edits.length ? value.length : Math.min(edits[stop][left], edits[stop - 1][right] + 160)
  let cursor = clusters.containing(start)?.index ?? start
  const last = clusters.containing(end - 1)
  const limit = last ? last.index + last.segment.length : end
  useLayoutEffect(() => {
    const reveal = () => {
      const field = box.current
      if (!field) return
      const mark = field.querySelector<HTMLElement>('[aria-pressed=true]')
      if (!mark) return
      if (field.querySelector('.edit-mark:focus') && document.activeElement !== mark) mark.focus({ preventScroll: true })
      const top = mark.offsetTop - field.scrollTop
      if (top < 8 || top + mark.offsetHeight > field.clientHeight - 8)
        field.scrollTop = mark.offsetTop - (field.clientHeight - mark.offsetHeight) / 2
    }
    const observer = new ResizeObserver(reveal)
    observer.observe(box.current!)
    const frame = requestAnimationFrame(reveal)
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [index, edits])

  const markers = edits.slice(first, stop).map((edit, position) => {
    const n = first + position
    const deleted = edit.from === edit.to
    const gap = after && deleted
    const raw = value.slice(edit[left], edit[right])
    const label = (edit.restored ? 'Оставлено как в исходнике. ' : '') + describeEdit(raw)
    // Removing a separator can join a base and a combining mark into a
    // single grapheme. Keep that grapheme together when drawing the caret.
    let at = edit[left]
    if (gap && at) {
      const cluster = clusters.containing(at - 1)!
      at = cluster.index + cluster.segment.length
    }
    const prefix = excerpt(value, clusters, cursor, at)
    cursor = Math.max(cursor, at, edit[right])
    return <Fragment key={n}>
      {prefix}
      <button className={'edit-mark ' + (edit.restored ? 'kept' : gap ? 'gap' : after ? 'added' : deleted ? 'deleted' : 'changed')}
        title={label} aria-label={'Правка ' + (n + 1) + '. ' + label} aria-pressed={index === n}
        tabIndex={index === n ? 0 : -1} onClick={() => select(n)}>
        {gap ? null : tag(raw)}
      </button>
      {raw.includes('\n') && '\n'}
    </Fragment>
  })
  return <section className={after ? 'after' : 'before'}>
    <h3>{after ? 'После очистки' : 'До очистки'}
      {value && <span>Строка {after ? edits[index].resultLine : edits[index].sourceLine}</span>}
    </h3>
    <div ref={box} className="edit-copy" tabIndex={0} dir="auto" aria-label={after ? 'Очищенный текст с метками' : 'Исходный текст с метками'}>
      {start > 0 && '…'}{markers}{excerpt(value, clusters, cursor, limit)}{limit < value.length && '…'}
      {!value && <span className="nothing-left">После очистки поле пустое</span>}
    </div>
  </section>
}

export function Comparison({ source, data, close, toggle }: {
  source: string, data: ComparisonData, close: () => void, toggle: (index: number) => void
}) {
  const { text, edits, removed } = data
  const kept = useMemo(() => edits.reduce((n, edit) => n + Number(edit.restored), 0), [edits])
  const replaced = edits.length - removed - kept
  const [index, select] = useState(0)
  const total = edits.length
  useLayoutEffect(() => {
    function key(e: KeyboardEvent) {
      if (!total || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault()
        select(i => e.key === 'Home' ? 0 : e.key === 'End' ? total - 1 :
          Math.max(0, Math.min(total - 1, i + (e.key === 'ArrowRight' ? 1 : -1))))
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [total])
  if (!total) return <div className="clear-report">
    <CircleCheck/><h3>Тексты совпадают</h3>
    <p>Выбранные правила ничего не изменили.</p>
    <button className="short" onClick={close}>Готово</button>
  </div>

  function jump(deletion: boolean | null) {
    for (let step = 1; step <= total; step++) {
      const n = (index + step) % total
      if ((edits[n].restored ? null : edits[n].from === edits[n].to) === deletion) return select(n)
    }
  }
  const current = edits[index]
  const before = source.slice(current.start, current.end)
  const after = text.slice(current.from, current.to)
  const reasons = [...new Set(current.rules)].map(rule => rule in titles ? titles[rule as SmartRule] : rules[rule as keyof typeof rules][0]).join(' → ')
  const letter = current.rules.includes('letters') && !current.restored ? [...before].findIndex((ch,i) => ch !== after[i]) : -1
  const codes = letter < 0 ? '' : ' · ' + codeOf(before.charCodeAt(letter)) + ' → ' + codeOf(after.charCodeAt(letter))
  return <div className="comparison">
    <div className="edit-top">
      <div className="edit-legend">
        <button className="deleted" disabled={!removed} onClick={() => jump(true)} title="К следующему удалению">
          <Minus/>Удалено <b>{removed}</b>
        </button>
        <button className="changed" disabled={!replaced} onClick={() => jump(false)} title="К следующей замене">
          <ArrowRightLeft/>Заменено <b>{replaced}</b>
        </button>
        {!!kept && <button className="kept" onClick={() => jump(null)}><Undo2/>Отменено <b>{kept}</b></button>}
      </div>
      <div className="edit-nav">
        <button className="short" disabled={!index} aria-label="Предыдущая правка" title="Назад (←)" onClick={() => select(index - 1)}><ChevronLeft/>Назад</button>
        <span>{index + 1} из {total}</span>
        <button className="short" disabled={index === total - 1} aria-label="Следующая правка" title="Дальше (→)" onClick={() => select(index + 1)}>Дальше<ChevronRight/></button>
      </div>
    </div>
    <div className="edit-sides">
      <Side value={source} edits={edits} after={false} index={index} select={select}/>
      <Side value={text} edits={edits} after index={index} select={select}/>
    </div>
    <div className="edit-decision">
      <div className="edit-info" aria-live="polite" aria-atomic="true">
        <div className={current.restored ? 'kept' : after ? 'changed' : 'deleted'}>
          <strong>{describeEdit(before)}</strong><ArrowRight/><strong>{current.restored ? 'Как в исходнике' : describeEdit(after)}</strong>
        </div>
        <p>{current.rules.length > 1 && plural(current.rules.length, ['действие','действия','действий']) + ' · '}{reasons}{codes}{current.rules.includes('quotes') && ' · Обе кавычки меняются вместе'}</p>
      </div>
      <button className="short" onClick={() => toggle(index)}>{current.restored ?
        <><Redo2/>Применить снова</> : <><Undo2/>Отменить правку</>}</button>
    </div>
  </div>
}
