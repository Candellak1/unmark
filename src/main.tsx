import { useLayoutEffect, useMemo, useReducer, useRef, useState, useEffect, type ReactNode, type MouseEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUp, LoaderCircle, ArrowRight, ChartNoAxesColumn, Check, CircleHelp, Columns2, Clipboard, Copy, Download, Eye, Feather, FileCheck2, FileText,
  FlaskConical, FolderOpen, Layers, LockKeyhole, Maximize2, Moon, SlidersHorizontal, Sun, Trash2,
  Sparkles, Undo2, Redo2, ShieldPlus, ShieldCheck, Keyboard, WandSparkles, Zap, Waves, CirclePause,
} from 'lucide-react'
import { useAnalysis, Waiting } from './useAnalysis'
import type { Task } from './analysis'
import { plural, deep, gentle, type Settings } from './clean'
import { FileDesk, DragOverlay } from './FileDesk'
import { useFiles } from './useFiles'
import { Comparison } from './ComparisonView'
import { CleanupReport } from './CleanupReport'
import { downloadFile } from './download'
import { sameRules, initialHistory, historyReducer, preferencesKey, preferences, readPreferences, type Editor } from './editor'
import { compare, review, toggleReview } from './comparison'
import { protect, reanchor, type Span } from './ranges'
import { SmartReview } from './SmartReview'
import { Presets } from './Presets'
import { Highlight, Keys, Protected } from './Protected'
import { Inspector } from './Inspector'
import { DocumentArt, Ribbon, Sheets } from './Artwork'
import { Dialog, Filters, Guide, MotionOptions } from './Dialog'
import { useMotion } from './motion'
import './style.css'
import './effects.css'
import './glass.css'
import './editor.css'
import './polish.css'
import { Particles } from './Particles'

const sample = 'Добро\u200b пожаловать   в unmark!  \n\nЗдесь  есть невидимые символы,   лишние пробелы и мягкие пере\u00adносы.\n\n\n\nВ глубоком режиме\u00a0исчезнут и лишние пустые строки. Эмодзи 👩🏽‍💻 останется целым.\n\nПроверь слово «молoко» — одна буква в нём латинская.'
const mac = /Mac|iPhone|iPad/.test(navigator.platform)
const hotkey = mac ? '⌘' : 'Ctrl'
const titles = { smart: 'Умная очистка', keys: 'Горячие клавиши', locks: 'Защищённые фрагменты', files: 'Очистка файлов', compare: 'Сравнение текста', report: 'Отчёт об очистке', scanIn: 'Символы исходного текста', scanOut: 'Символы результата', motion: 'Визуальные эффекты', guide: 'Как это работает', filters: 'Свой режим', input: 'Исходный текст', output: 'Результат' }
const forms = [['символ', 'символа', 'символов'], ['слово', 'слова', 'слов'], ['строка', 'строки', 'строк']]

function Counters({ text }: { text: string }) {
  const task = useMemo<Task<'stats'>>(() => ({ kind: 'stats', args: [text] }), [text])
  const values = useAnalysis(task, 100)
  if (!values) return <div className="counts" aria-busy="true">Считаю символы…</div>
  return <div className={values[0] >= 10000 ? 'counts long' : 'counts'}>{values.map((n, i) => <span key={i} title={plural(n, forms[i])}>
    <span key={n}>{plural(n, forms[i])}</span>
    <small aria-hidden="true">{n.toLocaleString('ru-RU')} {['симв.', 'сл.', 'стр.'][i]}</small>
  </span>)}</div>
}

function Tool({ label, children, action, disabled }: {
  label: string, children: ReactNode, action: (e: MouseEvent<HTMLButtonElement>) => void, disabled?: boolean
}) {
  return <button type="button" aria-label={label} data-tip={label} className="icon" onClick={action} disabled={disabled}>{children}</button>
}

function App() {
  const [light, setLight] = useState(() => {
    try { return localStorage.getItem('theme') === 'light' } catch { return false }
  })
  const { animate, preferred, quality, reduced, revealTheme, select } = useMotion()
  const [storm, setStorm] = useState(false)
  const [dust, setDust] = useState(false)
  const taps = useRef<number[]>([])
  const expandedFrom = useRef<DOMRect | null>(null)
  const selection = useRef<{
    which: 'input' | 'output', start: number, end: number, top: number, height: number,
  } | null>(null)
  const previous = useRef<{ top: number, expandedTop: number, length: number } | null>(null)
  const [pulse, setPulse] = useState(0)
  const [copied, setCopied] = useState(false)
  const [initial] = useState(readPreferences)
  const [history, dispatch] = useReducer(historyReducer, initial, initialHistory)
  const { source, auto, mode, custom, done, locks, kept, approved } = history.current
  const [presets, savePresets] = useState(initial.presets)
  const [persistent, setPersistent] = useState(true)
  const [draft, setDraft] = useState(gentle)
  const [requested, setRequested] = useState(false)
  const [editingPreset, setEditingPreset] = useState(false)
  const [selected, setSelected] = useState(false)
  useEffect(() => {
    try {
      localStorage.setItem(preferencesKey, JSON.stringify(preferences({ mode, custom, auto, presets })))
      setPersistent(true)
    } catch { setPersistent(false) }
  }, [auto, mode, custom, presets])
  function settings(patch: Partial<Editor>) {
    dispatch({ type: 'change', kind: 'options', patch })
  }
  const [notice, setNotice] = useState('')
  const [action, setAction] = useState<'undo' | 'files' | null>(null)
  const [modal, setModal] = useState<keyof typeof titles | null>(null)
  const showFiles = () => setModal('files')
  const batch = useFiles(mode, custom, modal, showFiles, presets)
  const input = useRef<HTMLTextAreaElement>(null)
  const output = useRef<HTMLTextAreaElement>(null)
  const original = useRef<HTMLElement>(null)
  const panel = useRef<HTMLElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const options = { gentle, deep, custom }[mode]
  const ready = !!source && (auto || done)
  const needEdits = ready && (modal === 'compare' || kept.size > 0)
  const base = useMemo(() => needEdits ? compare(source, options, locks, approved) : null,
    [source, options, locks, approved, needEdits])
  const comparison = useMemo(() => base && review(source, base, locks, kept), [source, base, locks, kept])
  const task = useMemo<Task<'clean'> | null>(() => ready ? {
    kind: 'clean', args: [source, options, locks, approved],
  } : null, [source, ready, options, locks, approved])
  const cleaned = useAnalysis(task, auto && !done ? 100 : 0)
  const result = comparison ?? cleaned
  const processing = ready && !result
  function toggleEdit(index: number) {
    if (!base) return
    const next = toggleReview(base, approved, kept, index)
    dispatch({ type: 'change', kind: 'review', patch: { kept: next } })
  }
  const text = result?.text ?? ''
  async function importText(file: File) {
    if (source && !window.confirm('Заменить текущий текст в редакторе исходником из файла?')) return
    const dialog = document.querySelector('dialog')
    try {
      const value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer())
      if (!dialog?.isConnected) return
      edit(value.replace(/\r\n?/g, '\n'))
      close()
      requestAnimationFrame(() => input.current?.focus())
    } catch { if (dialog?.isConnected) window.alert('Файл недоступен. Выбери его заново.') }
  }
  function close() {
    if (modal === 'input' || modal === 'output') rememberSelection(modal)
    setModal(null)
  }
  function rememberSelection(which: 'input' | 'output') {
    const field = which === 'input' ? input.current : output.current
    if (!field) return
    selection.current = {
      which, start: field.selectionStart, end: field.selectionEnd,
      top: field.scrollTop, height: field.scrollHeight,
    }
  }
  useLayoutEffect(() => {
    const memo = selection.current
    if (!memo) return
    selection.current = null
    const field = memo.which === 'input' ? input.current : output.current
    if (!field) return
    field.setSelectionRange(memo.start, memo.end)
    // A wider editor wraps lines differently. Preserve the exact old offset on a round trip.
    const original = previous.current
    const unchanged = original && original.length === field.value.length && Math.abs(original.expandedTop - memo.top) < 2
    const top = !modal && unchanged ? original.top : memo.top * field.scrollHeight / Math.max(1, memo.height)
    field.scrollTop = top
    const frame = requestAnimationFrame(() => {
      field.scrollTop = top
      previous.current = modal ? { top: memo.top, expandedTop: field.scrollTop, length: field.value.length } : null
    })
    return () => cancelAnimationFrame(frame)
  }, [modal])
  function logoTap() {
    const now = performance.now()
    taps.current = [...taps.current.filter(t => now - t < 2400), now]
    if (taps.current.length < 5 || storm) return
    taps.current = []
    if (animate) setStorm(true)
    else notify('Пасхалка найдена! Анимации сейчас выключены.')
  }
  useEffect(() => {
    if (!storm) return
    if (!animate) { setStorm(false); return }
    const timer = setTimeout(() => setStorm(false), 2600)
    return () => clearTimeout(timer)
  }, [storm, animate])
  useEffect(() => {
    if (!dust) return
    const timer = setTimeout(() => setDust(false), 710)
    return () => clearTimeout(timer)
  }, [dust])

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark'
    try { localStorage.setItem('theme', light ? 'light' : 'dark') } catch { /* private browsing */ }
  }, [light])
  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => {
    if (!pulse) return
    const id = window.setTimeout(() => setPulse(0), 720)
    return () => clearTimeout(id)
  }, [pulse])
  useEffect(() => { setCopied(false) }, [text])
  const previousBatch = useRef(batch.busy)
  useEffect(() => {
    const finished = previousBatch.current === 'files' && !batch.busy && !batch.pending.length
    previousBatch.current = batch.busy
    if (finished && !modal && batch.rows.length) {
      const errors = batch.rows.length - batch.ready.length
      notify('Готово ' + batch.ready.length + ' из ' + batch.rows.length + (errors ? ' · Ошибок ' + errors : ''), false, 'files')
    }
  }, [batch.busy, batch.pending.length, batch.ready.length, batch.rows.length, modal])
  function notify(message: string, copied = false, button: typeof action = null) {
    setAction(button)
    setCopied(copied)
    clearTimeout(timer.current)
    setNotice(message)
    timer.current = window.setTimeout(() => { setNotice(''); setCopied(false) }, button ? 5200 : 2300)
  }
  function edit(value: string, caret?: number, type?: string) {
    setPulse(0)
    setDust(false)
    setSelected(false)
    setNotice('')
    setRequested(false)
    if (source === value) return
    const next = caret === undefined ? [] : reanchor(locks, source, value, caret)
    const typing = type && caret !== undefined && ['insertText','deleteContentBackward','deleteContentForward'].includes(type)
      ? { caret, type, at: performance.now() } : undefined
    dispatch({ type: 'change', kind: 'edit', typing, patch: { source: value, locks: next, done: false } })
  }
  function travel(type: 'undo' | 'redo') {
    const entry = (type === 'undo' ? history.past : history.future).at(-1)
    if (!entry || (modal === 'compare' && entry.kind !== 'review')) return
    setPulse(0)
    setNotice('')
    setDust(false)
    setSelected(false)
    setRequested(false)
    dispatch({ type })
    if (entry.state.source !== source) {
      const previous = entry.state.source
      let tail = 0
      while (tail < previous.length && tail < source.length && previous.at(-1 - tail) === source.at(-1 - tail)) tail++
      const pos = previous.length - tail
      requestAnimationFrame(() => input.current?.setSelectionRange(pos, pos))
    }
  }
  function protectSelection() {
    const field = input.current
    if (!field) return
    const { selectionStart: start, selectionEnd: end } = field
    if (start === end) {
      field.focus()
      notify('Сначала выдели фрагмент в исходном тексте')
      return
    }
    const next = protect(source, locks, start, end)
    dispatch({ type: 'change', kind: 'protect', patch: { locks: next } })
    setSelected(false)
    field.setSelectionRange(end, end)
    requestAnimationFrame(() => {
      if (field.isConnected && field.selectionStart === field.selectionEnd) setSelected(false)
    })
    notify(next === locks ? 'Этот фрагмент уже защищён' : 'Фрагмент защищён от очистки')
  }
  function removeLock(index?: number) {
    const next = locks.filter((_, i) => index !== undefined && i !== index)
    dispatch({ type: 'change', kind: 'protect', patch: { locks: next } })
    if (!next.length) close()
  }
  function locate(range: Span) {
    close()
    requestAnimationFrame(() => {
      const field = input.current!
      field.focus()
      field.setSelectionRange(range.start, range.end)
      setSelected(true)
      const mark = field.parentElement?.querySelectorAll('mark')[locks.indexOf(range)]
      if (mark) field.scrollTop = Math.max(0, mark.offsetTop - field.clientHeight / 3)
    })
  }
  function filters() {
    setEditingPreset(false)
    setDraft(options)
    setModal('filters')
  }
  useEffect(() => {
    if (!requested || processing) return
    setRequested(false)
    if (!result) return
    notify(result.changes ? 'Готово · ' + plural(result.changes, ['изменение', 'изменения', 'изменений']) : 'Нет замен по выбранным правилам')
  }, [requested, result, processing])
  function run(patch: Partial<Editor> = {}) {
    if (!source) {
      input.current?.focus()
      notify('Сначала введи текст или загрузи пример')
      return
    }
    dispatch({ type: 'change', kind: 'run', patch: { ...patch, done: true } })
    if (animate) setPulse(n => n + 1)
    if (window.matchMedia('(max-width: 760px)').matches) {
      panel.current?.scrollIntoView({ block: 'center', behavior: animate ? 'smooth' : 'instant' })
    }
    setRequested(true)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.isComposing || e.defaultPrevented || (modal && modal !== 'input' && modal !== 'compare')) return
      const mod = e.metaKey || e.ctrlKey
      if (mod && !e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY')) {
        e.preventDefault()
        travel(e.shiftKey || e.code === 'KeyY' ? 'redo' : 'undo')
        return
      }
      if (modal === 'compare') return
      if (e.altKey && !mod && !e.shiftKey && e.code === 'KeyL') {
        e.preventDefault()
        protectSelection()
        return
      }
      if (modal) return
      if (mod && !e.altKey && e.key === 'Enter') {
        e.preventDefault()
        if (e.shiftKey) {
          if (text) void copy()
          else notify(processing ? 'Результат ещё готовится' : 'Пока нечего копировать')
        } else run()
      } else if (e.altKey && !mod && !e.shiftKey && ['Digit1','Digit2','Digit3'].includes(e.code)) {
        e.preventDefault()
        if (e.code === 'Digit3') filters()
        else settings({ mode: e.code === 'Digit1' ? 'gentle' : 'deep' })
      }
    }
    function nativeUndo(e: Event) {
      const type = (e as InputEvent).inputType
      if (e.target !== input.current || !e.cancelable || !['historyUndo','historyRedo'].includes(type)) return
      e.preventDefault()
      travel(type === 'historyUndo' ? 'undo' : 'redo')
    }
    window.addEventListener('keydown', key)
    document.addEventListener('beforeinput', nativeUndo)
    return () => {
      window.removeEventListener('keydown', key)
      document.removeEventListener('beforeinput', nativeUndo)
    }
  })
  function pasted() {
    const field = input.current
    if (!field || !animate) return
    field.classList.remove('pasted')
    requestAnimationFrame(() => field.classList.add('pasted'))
  }
  async function paste() {
    const field = input.current!
    const start = field.selectionStart
    const end = field.selectionEnd
    try {
      const value = (await navigator.clipboard.readText()).replace(/\r\n?/g, '\n')
      if (!value) return notify('В буфере обмена нет текста')
      if (field.value !== source || !field.isConnected) return
      edit(source.slice(0, start) + value + source.slice(end), start + value.length)
      pasted()
      requestAnimationFrame(() => { field.focus(); field.setSelectionRange(start + value.length, start + value.length) })
    } catch {
      field.focus()
      notify('Вставь текст через меню или ' + hotkey + ' + V')
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      if (output.current?.value === text) notify('Результат скопирован', true)
    } catch {
      output.current?.select()
      notify('Выбери «Копировать» в меню или нажми ' + hotkey + ' + C')
    }
  }
  function clearSource() {
    edit('')
    setDust(quality === 'max')
    if (source.length <= 4000000) notify('Исходник удалён', false, 'undo')
    if (!window.matchMedia('(pointer: coarse)').matches) input.current?.focus()
  }
  function inspectButton(key: 'input' | 'output') {
    const original = key === 'input'
    return <Tool label={original ? 'Проверить символы исходного текста' : 'Проверить символы результата'}
      disabled={original ? !source : !text} action={() => setModal(original ? 'scanIn' : 'scanOut')}><Eye/></Tool>
  }
  function applyRules(next: Settings) {
    close()
    run(next === options ? {} : { mode: 'custom', custom: next })
  }
  function expand(key: 'input' | 'output') {
    return <Tool label={key === 'input' ? 'Развернуть исходный текст' : 'Развернуть результат'} disabled={key === 'output' && processing} action={e => {
      rememberSelection(key)
      expandedFrom.current = e.currentTarget.closest('.pane')!.getBoundingClientRect()
      setModal(key)
    }}><Maximize2 /></Tool>
  }
  const historyTools = (source || history.past.length || history.future.length) ? <div className="source-actions">
    {!!source && modal !== 'input' && <button type="button" className="smart-open" aria-haspopup="dialog" onClick={() => setModal('smart')}>
      <Sparkles/>Подсказки</button>}
    {!!source && <button type="button" aria-label="Защитить" title="Защитить выделение" className={'protect-text' + (selected ? ' selecting' : '')}
      onMouseDown={e => e.preventDefault()} onClick={protectSelection}>
      <ShieldPlus/><span>Защитить</span></button>}
    {!!locks.length && <button type="button" className="lock-total" title="Защищённые фрагменты"
      aria-label={'Защищённые фрагменты, ' + locks.length} onClick={() => setModal('locks')}><ShieldCheck/>{locks.length}</button>}
    <div>
      <Tool label={!source && history.past.at(-1)?.state.source ? 'Вернуть удалённый текст' : 'Отменить действие'}
        disabled={!history.past.length} action={() => travel('undo')}><Undo2/></Tool>
      <Tool label="Повторить действие" disabled={!history.future.length} action={() => travel('redo')}><Redo2/></Tool>
    </div>
  </div> : null
  const inputField = <div className="writing-area">
    <textarea ref={input} value={source} onPaste={pasted} onAnimationEnd={e => e.currentTarget.classList.remove('pasted')}
      onSelect={e => setSelected(e.currentTarget.selectionStart !== e.currentTarget.selectionEnd)}
      onChange={e => edit(e.target.value, e.target.selectionStart, (e.nativeEvent as InputEvent).inputType)}
      spellCheck={false} autoComplete="off" dir="auto" aria-label="Исходный текст" placeholder="Введи или вставь текст сюда…" />
    {!!locks.length && <Highlight value={source} ranges={locks} input={input}/>}
  </div>
  const outputField = <textarea ref={output} readOnly value={text} dir="auto" aria-label="Результат" spellCheck={false}
    placeholder={result ? 'После очистки поле пустое' : 'Здесь появится очищенный текст'} />
  const resultActions = <div className="summary">
    <button className="open-report" aria-haspopup="dialog" onClick={() => setModal('compare')}>
      <Columns2/>Сравнить
    </button>
    <button className="open-report" aria-haspopup="dialog" onClick={() => setModal('report')}>
      <ChartNoAxesColumn/>Отчёт об очистке
    </button>
  </div>

  return <>
    <Ribbon quality={quality} light={light} paused={!!modal} />
    {storm && animate && <Particles light={light} storm balanced={quality === 'balanced'}/>}
    <header className="top">
      <button className="brand" onClick={logoTap} aria-label="unmark"><img src="./mark.svg" alt="" width="36" height="34" />unmark</button>
      <nav>
        <Tool label={titles.keys} action={() => setModal('keys')}><Keyboard/></Tool>
        <button className="help" aria-label="Как это работает" onClick={() => setModal('guide')}><CircleHelp /><span>Как это работает</span></button>
        <span className="divider"/>
        <Tool label={titles.motion} action={() => setModal('motion')}>
          {animate ? <Waves/> : <CirclePause/>}
        </Tool>
        <Tool label={light ? 'Тёмная тема' : 'Светлая тема'} action={e => revealTheme(e.currentTarget, () => setLight(value => !value))}>{light ? <Moon/> : <Sun/>}</Tool>
      </nav>
    </header>
    <main>
      <section className="intro">
        <h1>Очистка текста</h1>
        <p>Убери скрытые символы, лишние пробелы и переносы строк</p>
      </section>
      <div className="toolbar">
        <div className="modes" data-mode={mode} role="group" aria-label="Режим очистки">
          <span className="selection" aria-hidden="true"/>
          <button aria-pressed={mode === 'gentle'} onClick={() => settings({ mode: 'gentle' })}><Feather />Бережная</button>
          <button aria-pressed={mode === 'deep'} onClick={() => settings({ mode: 'deep' })}><Layers />Глубокая</button>
          <button aria-pressed={mode === 'custom'} onClick={filters}><SlidersHorizontal />Свой режим</button>
        </div>
        <div className="toolbar-actions">
          <button className="open-files" aria-haspopup="dialog" aria-label="Файлы" onClick={showFiles}>
            {batch.busy ? <LoaderCircle className="working"/> : <FolderOpen/>}Файлы{!!batch.rows.length && <b>{batch.rows.length}</b>}
          </button>
          <button role="switch" aria-checked={auto} className="auto" onClick={() => settings({ auto: !auto, done: !!result })}>
            <Zap/>Автоочистка<span className="switch" />
          </button>
        </div>
      </div>
      <div className="panes">
        <section className="pane source" ref={original}>
          <header><h2><FileText/>Исходный текст</h2>
            <div className="tools">
              <button className="short" onClick={paste}><Clipboard/>Вставить</button>
              <Tool label="Удалить исходный текст" action={clearSource} disabled={!source}><Trash2/></Tool>
            </div>
          </header>
          <div className="field">
            {!!pulse && animate && <i className="scan" key={pulse} aria-hidden="true"/>}
            {modal !== 'input' && <>{inputField}{historyTools}</>}
            {dust && quality === 'max' && <Particles light={light} balanced={false}/>}
            {!source && <div className="empty start">
              <button className="art-picker" aria-label="Загрузить файлы" title="Открыть TXT, Markdown, DOCX или PDF" onClick={showFiles}><DocumentArt/></button>
              <div className="prompt">Введи или вставь текст <kbd>{hotkey} V</kbd></div>
              <button className="example" onClick={() => { edit(sample); pasted(); input.current?.focus() }}><FlaskConical/>Загрузить пример</button>
            </div>}
          </div>
          <footer><Counters text={source}/><div className="inspect-tools">{inspectButton('input')}{expand('input')}</div></footer>
        </section>
        <div className={result ? 'bridge ready' : 'bridge'} aria-hidden="true">
          {result ? <Check/> : <ArrowRight/>}
        </div>
        <section className="pane result" ref={panel}>
          <header><h2><FileCheck2/>Результат</h2>
            <div className="tools">
              <button className={copied ? 'short copied' : 'short'} onClick={copy} disabled={!text}>
                {copied ? <Check/> : <Copy/>}Копировать</button>
              <Tool label="Скачать результат в TXT" action={() => downloadFile('unmark.txt', text)} disabled={!text}><Download/></Tool>
            </div>
          </header>
          <div className="field">
            {!!pulse && animate && <div key={pulse} className="settle" aria-hidden="true"><Sheets/></div>}
            {processing ? <Waiting>Очищаю текст…</Waiting> : result ? <>{modal !== 'output' && outputField}{resultActions}</>
              : <div className="empty finish"><Sheets/><div className="prompt">Здесь появится очищенный текст</div></div>}
          </div>
          <footer>{processing ? <div className="counts">Обновляю результат…</div> : <Counters text={text}/>}<div className="inspect-tools">{inspectButton('output')}{expand('output')}</div></footer>
        </section>
        {!!pulse && animate && <i key={pulse} className="transfer" aria-hidden="true"/>}
        <div className="run">
          <button className="primary" onClick={() => run()}>
            {!!pulse && animate && <i className="sweep" key={pulse} aria-hidden="true"/>}
            <WandSparkles/>Очистить текст<kbd aria-hidden="true">{mac ? '⌘' : 'Ctrl'} <span>↵</span></kbd></button>
        </div>
      </div>
      {result && <button className="return-source" onClick={() => original.current?.scrollIntoView({
        block: 'center', behavior: animate ? 'smooth' : 'instant',
      })}><ArrowUp/>К исходному тексту</button>}
      <div className="privacy"><LockKeyhole/>Текст обрабатывается локально в браузере</div>
    </main>
    <div role="status" aria-atomic="true" className={notice && !modal ? 'toast show' : 'toast'}>
      {notice && !modal && <>
        {action === 'files' ? <FolderOpen/> : action === 'undo' ? <Trash2/> : copied ? <Check/> : null}
        <span>{notice}</span>
        {action === 'undo' && !source && history.past.at(-1)?.state.source &&
          <button onClick={() => travel('undo')}>Вернуть</button>}
        {action === 'files' && !!batch.rows.length &&
          <button onClick={() => { setNotice(''); showFiles() }}>Открыть</button>}
      </>}
    </div>
    {batch.drag && !modal && <DragOverlay/>}
    {modal && <Dialog key={modal} title={titles[modal]} close={close}
      origin={animate && (modal === 'input' || modal === 'output') ? expandedFrom.current : null}>
      {modal === 'smart' ? <SmartReview source={source} ranges={locks} options={options} approved={approved} restored={!!kept.size}
        apply={(rules, approved) => {
          close()
          run(sameRules(options, rules) ? { approved } : { mode: 'custom', custom: rules, approved })
        }}/> :
       modal === 'keys' ? <Keys mod={hotkey}/> :
       modal === 'locks' ? <Protected value={source} ranges={locks} remove={removeLock} locate={locate}/> :
       modal === 'files' ? <FileDesk batch={batch} openText={importText}/> :
       modal === 'compare' && comparison ?
        <Comparison source={source} data={comparison} close={close} toggle={toggleEdit}/> :
       modal === 'report' && result ?
        <CleanupReport source={source} result={result} mode={mode} options={options} inspect={() => setModal('scanOut')}/> :
       modal === 'scanIn' || modal === 'scanOut' ?
        <Inspector ranges={modal === 'scanIn' ? locks : result?.ranges} value={modal === 'scanIn' ? source : text} options={options} close={close}
          apply={modal === 'scanIn' ? applyRules : undefined}/> :
       modal === 'motion' ? <MotionOptions reduced={reduced} selected={preferred} select={select}/> :
       modal === 'guide' ? <Guide/> : modal === 'filters' ?
        <Filters editing={editingPreset} draft={draft} update={setDraft} apply={() => { settings({ custom: draft, mode: 'custom' }); close() }}>
          <Presets editing={setEditingPreset} draft={draft} update={setDraft} items={presets} save={savePresets} persistent={persistent}/>
        </Filters> :
        <form className="expanded">{modal === 'input' ? <>{inputField}{historyTools}</> : outputField}
          <footer><Counters text={modal === 'input' ? source : text}/><button type="submit" className="short">Готово</button></footer>
        </form>}
    </Dialog>}
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
