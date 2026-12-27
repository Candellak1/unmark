import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import type { PdfResult } from './fileTypes'

export function PdfPreview({ pdf, openText }: { pdf: PdfResult, openText: (file: File) => void }) {
  const { pages } = pdf
  const [index, setIndex] = useState(0)
  const [original, showOriginal] = useState(false)
  const preview = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => preview.current?.scrollIntoView({ block: 'nearest' }))
    return () => cancelAnimationFrame(frame)
  }, [])
  const page = pages[index]
  const text = original ? page.text : page.cleaned
  function open() {
    const source = pages.map(p => p.text).filter(Boolean).join('\n\n')
    openText(new File([source], 'extracted.txt', { type: 'text/plain;charset=utf-8' }))
  }
  return <section ref={preview} className="pdf-preview" aria-label="Текст PDF">
    <div className="pdf-tools">
      <div className="pdf-switch" role="group" aria-label="Версия текста">
        <button aria-pressed={original} onClick={() => showOriginal(true)}>Исходник</button>
        <button aria-pressed={!original} onClick={() => showOriginal(false)}>Результат</button>
      </div>
      <div className="pdf-nav">
        <button className="icon" aria-label="Предыдущая страница PDF" disabled={!index}
          onClick={() => setIndex(index-1)}><ChevronLeft/></button>
        <select aria-label="Страница PDF" value={index} onChange={e => setIndex(Number(e.target.value))}>
          {pages.map((p,i) => <option key={p.number} value={i}>Стр. {p.number}{p.text ? '' : ' · нет текста'}</option>)}
        </select>
        <button className="icon" aria-label="Следующая страница PDF" disabled={index === pages.length-1}
          onClick={() => setIndex(index+1)}><ChevronRight/></button>
      </div>
    </div>
    <pre key={index} dir="auto" tabIndex={0}>{text || 'На этой странице нет текста для извлечения.'}</pre>
    <div className="pdf-open">
      <button className="short" onClick={open}>Открыть в редакторе<ArrowUpRight/></button>
      <span>Исходный текст всех выбранных страниц</span>
    </div>
  </section>
}
