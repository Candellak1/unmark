import { useRef, useState } from 'react'
import { Archive, Check, ChevronDown, Download, FileUp, LoaderCircle, LockKeyhole, Plus, Square, WandSparkles, X } from 'lucide-react'
import { plural } from './clean'
import { modes } from './analytics'
import { DocumentArt } from './Artwork'
import { downloadFile } from './download'
import { accept, outputName } from './fileTypes'
import type { Row, useFiles } from './useFiles'
import { PdfPreview } from './PdfPreview'
import './files.css'

type Batch = ReturnType<typeof useFiles>

function size(n: number) {
  if (n < 1024) return n + ' Б'
  return (n < 1048576 ? n / 1024 : n / 1048576).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) +
    (n < 1048576 ? ' КБ' : ' МБ')
}

function FileRow({ row, batch, openText }: { row: Row, batch: Batch, openText: (file: File) => void }) {
  const [expanded, toggle] = useState(false)
  const { file, output, error } = row
  const active = batch.busy === 'files' && row === batch.pending[0]
  const ext = file.name.split('.').at(-1)!.toLowerCase()
  const kind = ext === 'markdown' ? 'md' : ext
  const pdf = output?.pdf
  const empty = pdf?.pages.filter(p => !p.text).map(p => p.number) ?? []
  const state = error || (active ? (batch.progress || 'Обработка…') : !output ? 'В очереди' :
    output.changes ? plural(output.changes, ['замена', 'замены', 'замен']) : pdf ? 'Готово' : 'Без изменений')
  return <li>
    <div className="file-line">
      <div className={'file-kind ' + kind} aria-hidden="true">{kind.toUpperCase()}</div>
      <div className="file-meta">
        <bdi title={file.name}>{file.name}</bdi>
        <div className={error ? 'file-error' : output ? 'file-done' : ''}>
          <span>{size(file.size)}</span>
          {active ? <LoaderCircle className="working"/> : output && <Check/>}{state}{pdf && ' · TXT'}
        </div>
      </div>
      {output && <button className="icon" aria-label={'Предпросмотр ' + file.name} title="Предпросмотр"
        aria-expanded={expanded} onClick={() => toggle(!expanded)}><ChevronDown/></button>}
      {output && <button className="icon save-one" aria-label={'Скачать ' + file.name + (pdf ? ' в TXT' : '')} title={pdf ? 'Скачать текст в TXT' : 'Скачать файл'}
        onClick={() => downloadFile(outputName(file.name, new Set()), output.data,
          kind === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' :
            kind === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8')}><Download/></button>}
      <button className="icon" aria-label={'Убрать ' + file.name} title="Убрать из списка"
        disabled={!!batch.busy} onClick={() => batch.remove(row.id)}><X/></button>
    </div>
    {kind === 'pdf' && <div className="pdf-range">
      <label>Страницы
        <input aria-label={'Страницы ' + file.name} placeholder="Все" value={row.range ?? ''} maxLength={1000}
          autoComplete="off" disabled={!!batch.busy} onChange={e => { toggle(false); batch.setRange(row.id, e.target.value) }}/>
      </label>
      <span>{pdf ? 'Выбрано ' + pdf.pages.length + ' из ' + pdf.total : 'Например 1–3, 5'}</span>
      {row.range && <button disabled={!!batch.busy} onClick={() => { toggle(false); batch.setRange(row.id, '') }}>Все</button>}
    </div>}
    {!!empty.length && <p className="skipped">Пропущены страницы без текста — {empty.join(', ')}</p>}
    {!!output?.skipped && <p className="skipped">Пропущено сложных абзацев — {output.skipped}</p>}
    {pdf && expanded && <PdfPreview pdf={pdf} openText={openText}/>}
    {output && !pdf && expanded && <div className="file-preview">
      <div>Начало очищенного текста{kind === 'docx' && ' без оформления'}</div>
      <pre dir="auto">{output.preview || 'Нет текста для просмотра'}{output.preview.length === 4000 && '…'}</pre>
      {kind !== 'docx' && <button className="short" onClick={() => openText(file)}>Открыть исходник в редакторе</button>}
    </div>}
  </li>
}

export function FileDesk({ batch, openText }: { batch: Batch, openText: (file: File) => void }) {
  const picker = useRef<HTMLInputElement>(null)
  const { rows, ready, pending, busy, start, selected } = batch
  const count = rows.length
  const singlePdf = count === 1 && rows[0].output?.pdf ? rows[0] : null
  const finished = count - pending.length
  const errors = finished - ready.length
  return <div className="file-desk">
    <input type="file" ref={picker} hidden multiple accept={accept} onChange={event => {
      batch.add(Array.from(event.target.files ?? []))
      event.target.value = ''
    }}/>
    <div className="file-body">
      <button className={'drop-box' + (count ? ' compact' : '') + (batch.drag ? ' dragging' : '')}
        disabled={!!busy} onClick={() => picker.current?.click()}>
        {count ? <Plus/> : <DocumentArt/>}
        <span><strong>{count ? 'Добавить файлы' : 'Выбрать файлы'}</strong>
          <small>{batch.drag ? 'Отпусти, чтобы добавить в список' : 'или перетащи сюда TXT, Markdown, DOCX и PDF'}</small>
        </span>
      </button>
      {batch.warning && <p className="file-error" role="alert">{batch.warning}</p>}
      {!!count && <>
        <div className="file-summary">
          <span aria-live="polite">{plural(count, ['файл','файла','файлов'])} · {size(rows.reduce((n,r) => n + r.file.size, 0))}
            {finished > 0 && ' · Готово ' + ready.length + ' из ' + count}{errors > 0 && ' · Ошибок ' + errors}
          </span>
          <button disabled={!!busy} onClick={() => batch.remove()}>Убрать все</button>
        </div>
        {busy === 'files' && <progress aria-label="Обработка файлов" value={finished} max={count}/>}
        <ul className="file-list">{rows.map(row => <FileRow key={row.id} row={row} batch={batch} openText={openText}/>)}</ul>
      </>}
      <p className="file-limits">До 20 файлов и 32 МБ за раз. TXT и Markdown в UTF-8 до 2 МБ, DOCX до 10 МБ, PDF до 16 МБ.</p>
      {(!count || rows.some(r => /\.pdf$/i.test(r.file.name))) &&
        <p className="file-limits">Из PDF можно извлечь до 200 страниц и 2 МБ текста за раз. Результат в TXT без оформления. Сканы без текстового слоя не распознаются.</p>}
      {(!count || rows.some(r => /\.docx$/i.test(r.file.name))) &&
        <p className="file-limits">В Word сохраняются стили, таблицы и изображения. Абзацы с полями, формулами и записанными исправлениями пропускаются.</p>}
    </div>
    <div className="file-controls">
      <label>Режим
        <select aria-label="Режим очистки файлов" disabled={!!busy} value={selected}
          onChange={e => batch.change(e.target.value)}>
          {Object.entries(modes).map(([id,name]) => id !== 'custom' || batch.hasCustom ?
            <option key={id} value={id}>{name}</option> : null)}
          {batch.previousPreset && <option value="saved--1">{batch.previousPreset} · копия</option>}
          {!!batch.presets.length && <optgroup label="Мои наборы">
            {batch.presets.map((preset, i) => <option key={preset.name} value={'saved-' + i}>{preset.name}</option>)}
          </optgroup>}
        </select>
      </label>
      <div className="file-actions">
        {busy ? <button className="short" onClick={() => start(null)}><Square/>{busy === 'zip' ? 'Отменить ZIP' : 'Остановить'}</button>
          : pending.length || !ready.length ? <button className="primary" disabled={!pending.length} onClick={() => start('files')}>
              <WandSparkles/>{count === 1 ? 'Очистить файл' : 'Очистить файлы'}</button>
          : singlePdf ? <>
              <button className="short zip-one" aria-label="Скачать ZIP" title="Скачать ZIP" onClick={() => start('zip')}><Archive/>ZIP</button>
              <button className="primary" onClick={() => downloadFile(outputName(singlePdf.file.name, new Set()), singlePdf.output!.data)}>
                <Download/>Скачать TXT</button>
            </>
          : <button className="primary" onClick={() => start('zip')}><Archive/>Скачать ZIP{errors > 0 && ' (' + ready.length + ')'}</button>}
      </div>
    </div>
    <p className="file-local"><LockKeyhole/>Файлы остаются в этой вкладке</p>
  </div>
}

export function DragOverlay() {
  return <div className="drag-cover"><FileUp/><strong>Отпусти файлы здесь</strong>TXT, Markdown, DOCX и PDF</div>
}
