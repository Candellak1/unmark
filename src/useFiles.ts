import { useEffect, useRef, useState } from 'react'
import FileWorker from './files.worker?worker&inline'
import { fileProblem, limits, type Job, type Output } from './fileTypes'
import { deep, gentle, type Settings } from './clean'
import type { Preset } from './editor'
import type { Mode } from './analytics'
import { downloadFile } from './download'

export interface Row { id: number, file: File, range?: string, output?: Output, error?: string }

export function useFiles(mode: Mode, custom: Settings, modal: string | null, open: () => void, presets: Preset[]) {
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState<'files' | 'zip' | null>(null)
  const [progress, setProgress] = useState('')
  const [warning, warn] = useState('')
  const [drag, setDrag] = useState(false)
  const [choice, setChoice] = useState<Mode | null>(null)
  const [saved, remember] = useState<Settings | null>(null)
  const [picked, pick] = useState<Preset | null>(null)
  const selected = choice ?? mode
  const options = picked?.settings ?? { gentle, deep, custom: saved ?? custom }[selected]
  const nextId = useRef(0)
  const pending = rows.filter(r => !r.output && !r.error)
  const ready = rows.filter(r => !!r.output)

  function add(files: File[]) {
    if (!files.length) return
    if (busy) { warn('Сначала дождись завершения обработки или останови её'); return }
    const items = rows.slice()
    let size = items.reduce((sum, r) => sum + r.file.size, 0)
    const errors: string[] = []
    for (const file of files) {
      if (items.length >= limits.count) { errors.push('В списке может быть до 20 файлов'); break }
      const issue = fileProblem(file)
      if (issue) { errors.push(file.name + ' — ' + issue); continue }
      if (size + file.size > limits.total) { errors.push('Общий размер превысит 32 МБ'); continue }
      size += file.size
      items.push({ file, id: ++nextId.current })
    }
    warn([...new Set(errors)].slice(0, 3).join(' · ') + (errors.length > 3 ? ' …' : ''))
    if (items.length) {
      setChoice(selected)
      if (!saved && mode === 'custom') remember(custom)
    }
    setRows(items)
  }
  function change(next: string) {
    const preset = presets.find((_, i) => next === 'saved-' + i)
    pick(preset ?? null)
    setChoice(preset ? 'custom' : next as Mode)
    if (next === 'custom') remember(custom)
    setRows(rows.map(({ file, id, range }) => ({ file, id, range })))
    warn('')
  }
  function setRange(id: number, range: string) {
    if (busy) return
    setRows(items => items.map(row => row.id === id ? { id, file: row.file, range } : row))
    warn('')
  }
  function remove(id?: number) {
    const rest = rows.filter(row => id !== undefined && row.id !== id)
    setRows(rest)
    warn('')
    if (!rest.length) { setChoice(null); remember(null); pick(null) }
  }
  useEffect(() => {
    function drop(e: DragEvent) {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      setDrag(false)
      if (modal && modal !== 'files') return
      open()
      add(Array.from(e.dataTransfer.files))
    }
    function over(e: DragEvent) {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      const allowed = !modal || modal === 'files'
      e.dataTransfer.dropEffect = allowed ? 'copy' : 'none'
      setDrag(allowed)
    }
    function leave(e: DragEvent) { if (!e.relatedTarget) setDrag(false) }
    window.addEventListener('drop', drop)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    return () => {
      window.removeEventListener('drop', drop)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
    }
  })

  // Keep the worker warm within one sequential batch. Stopping or finishing
  // a batch always releases it, including a synchronous XML parse in progress.
  const runner = useRef<Worker | null>(null)
  useEffect(() => {
    return () => { runner.current?.terminate(); runner.current = null }
  }, [busy])

  useEffect(() => {
    if (!busy) return
    const row = rows.find(r => !r.output && !r.error)
    if (busy === 'files' && !row) { setBusy(null); return }
    const controller = new AbortController()
    setProgress('')
    let ended = false
    const finish = (output?: Output, error?: string) => {
      if (ended) return
      ended = true
      if (error) { runner.current?.terminate(); runner.current = null }
      if (busy === 'zip') {
        if (output) downloadFile('unmark.zip', output.data, 'application/zip')
        else warn(error || 'Не удалось создать ZIP')
        setBusy(null)
      } else {
        const updated = rows.map(r => r === row ? { ...r, output, error } : r)
        setRows(updated)
        if (!updated.some(r => !r.error && !r.output)) setBusy(null)
      }
    }
    const timer = window.setTimeout(() => finish(undefined, 'Обработка заняла больше 30 секунд'), 30000)
    function process(job: Job) {
      if (ended) return
      try {
        const worker = runner.current ??= new FileWorker()
        worker.onmessage = event => finish(event.data.result, event.data.error)
        worker.onerror = () => finish(undefined, 'Ошибка фоновой обработки. Проверь файл и настройки браузера')
        worker.postMessage(job, 'bytes' in job ? [job.bytes] : [])
      } catch { finish(undefined, 'Браузер заблокировал фоновую обработку') }
    }
    if (busy === 'zip') {
      process({ archive: rows.flatMap(r => r.output ? [{ name: r.file.name, data: r.output.data }] : []) })
    } else if (row && /\.pdf$/i.test(row.file.name)) {
      import('./pdfReader').then(({ extractPdf }) =>
        extractPdf(row.file, row.range ?? '', controller.signal, (n, total) => {
          if (!ended) setProgress('Читаю страницу ' + n + ' из ' + total)
        })
      ).then(pdf => {
        if (!ended) setProgress('Очищаю текст…')
        process({ pdf, options })
      }).catch(error => finish(undefined, error instanceof Error && error.name === 'PdfProblem'
        ? error.message : 'Не удалось открыть PDF. Проверь файл и версию браузера'))
    } else if (row) {
      // WebKit can fail to read a File in a blob worker on file:// pages.
      // Read asynchronously here, then transfer ownership to the worker.
      row.file.arrayBuffer().then(
        bytes => process({ name: row.file.name, bytes, options }),
        () => finish(undefined, 'Не удалось прочитать файл. Добавь его заново'),
      )
    }
    return () => {
      ended = true
      clearTimeout(timer)
      controller.abort()
      if (runner.current) runner.current.onmessage = runner.current.onerror = null
    }
  }, [busy, rows, options])
  return {
    rows, add, remove, setRange, progress, pending, ready, busy, warning, drag, change, presets,
    // Snapshot the settings, even when a preset is renamed or deleted during a batch.
    selected: picked ? 'saved-' + presets.indexOf(picked) : selected,
    previousPreset: picked && !presets.includes(picked) ? picked.name : null,
    hasCustom: !!saved || mode === 'custom',
    start: (kind: typeof busy) => { warn(''); setBusy(kind) },
  }
}
