import { Fragment, useLayoutEffect, useRef, type RefObject } from 'react'
import { LockKeyholeOpen, ShieldCheck } from 'lucide-react'
import type { Span } from './ranges'

export function Highlight({ value, ranges, input }: {
  value: string, ranges: Span[], input: RefObject<HTMLTextAreaElement | null>
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const field = input.current!, copy = ref.current!
    function sync() {
      copy.style.width = field.clientWidth + 'px'
      copy.scrollTop = field.scrollTop
      copy.scrollLeft = field.scrollLeft
    }
    const observer = new ResizeObserver(sync)
    observer.observe(field)
    field.addEventListener('scroll', sync)
    sync()
    return () => { observer.disconnect(); field.removeEventListener('scroll', sync) }
  }, [input, value, ranges])
  return <div className="lock-layer" aria-hidden="true" ref={ref} dir="auto">
    {ranges.map((r, i) => <Fragment key={r.start}>
      {value.slice(ranges[i-1]?.end ?? 0, r.start)}<mark>{value.slice(r.start, r.end)}</mark>
    </Fragment>)}
    {value.slice(ranges.at(-1)!.end)}{'\u200b'}
  </div>
}

export function Protected({ value, ranges, remove, locate }: {
  value: string, ranges: Span[], remove: (index?: number) => void, locate: (range: Span) => void
}) {
  return <div className="lock-list">
    <p>Выбери фрагмент, чтобы найти его в исходнике. Очистка пропускает все замены, которые его затрагивают.</p>
    <ul>{ranges.map((range, i) => {
      const excerpt = value.slice(range.start, Math.min(range.end, range.start + 100))
        .replace(/ /g, '·').replace(/\n/g, '↵').replace(/\t/g, '⇥').replace(/[\u200b\ufeff\u00ad]/g,'◇')
      return <li key={range.start}>
        <button onClick={() => locate(range)}><ShieldCheck/><bdi>{excerpt}{range.end - range.start > 100 && '…'}</bdi></button>
        <button className="icon" aria-label={'Снять защиту с фрагмента ' + (i + 1)}
          title="Снять защиту" onClick={() => remove(i)}><LockKeyholeOpen/></button>
      </li>
    })}</ul>
    <button className="short" onClick={() => remove()}>Снять всю защиту</button>
  </div>
}

export function Keys({ mod }: { mod: string }) {
  const combos = [
    ['Очистить текст', mod + ' + Enter'],
    ['Скопировать результат', mod + ' + Shift + Enter'],
    ['Защитить выделение', 'Alt + L'],
    ['Бережная очистка', 'Alt + 1'],
    ['Глубокая очистка', 'Alt + 2'],
    ['Настроить свой режим', 'Alt + 3'],
    ['Отменить действие', mod + ' + Z'],
    ['Вернуть действие', mod + ' + Shift + Z'],
    ['Листать правки в сравнении', '←  →'],
    ['Закрыть окно', 'Esc'],
  ]
  return <dl className="keys">{combos.map(([action, key]) =>
    <div key={key}><dt>{action}</dt><dd><kbd>{key}</kbd></dd></div>)}</dl>
}
