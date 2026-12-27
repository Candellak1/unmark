import { clean, type Settings } from './clean.ts'
import { limits, type Output, type PdfSource } from './fileTypes.ts'
import type { PDFDocumentProxy } from 'pdfjs-dist'

export class PdfProblem extends Error { name = 'PdfProblem' }

// Page numbers refer to positions in the file, independent of printed labels.
export function pageNumbers(range: string, total: number) {
  const result = new Set<number>()
  const max = limits.pages
  const spec = /^(все)?$/i.test(range.trim()) ? '1-' + total : range.trim()
  for (const token of spec.split(',')) {
    const parts = /^\s*(\d+)(?:\s*[-–—]\s*(\d+))?\s*$/.exec(token)
    if (!parts) throw new PdfProblem('Укажи страницы через запятую, например 1–3, 5')
    const from = Number(parts[1]), to = Number(parts[2] ?? parts[1])
    if (from < 1 || to < from || to > total) throw new PdfProblem('Проверь диапазон. В PDF ' + total + ' стр.')
    if (to - from + 1 > max) throw new PdfProblem('В PDF ' + total + ' стр. Выбери до ' + max + ' страниц за раз')
    for (let n = from; n <= to; n++) result.add(n)
    if (result.size > max) throw new PdfProblem('Выбери до ' + max + ' страниц за раз')
  }
  return [...result].sort((a,b) => a-b)
}

const tooLong = 'В выбранных страницах больше 2 МБ текста. Сократи диапазон'
const missing = 'На выбранных страницах нет текста. Для сканов нужно распознавание (OCR)'
const visible = /[^\s\p{Cf}\p{Cc}\p{Default_Ignorable_Code_Point}]/u

// PDF.js supplies spaces and explicit line endings. A font or colour change
// may split a single word into multiple items, so never insert spaces blindly.
export async function readPages(doc: PDFDocumentProxy, range: string, progress: (done: number, total: number) => void): Promise<PdfSource> {
  const numbers = pageNumbers(range, doc.numPages)
  const pages = []
  const encoder = new TextEncoder()
  let bytes = 0
  for (const number of numbers) {
    progress(pages.length + 1, numbers.length)
    const page = await doc.getPage(number)
    try {
      let text = ''
      const reader = page.streamTextContent({ disableNormalization: true }).getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        for (const item of value.items) {
          if (!('str' in item)) continue
          text += item.str
          if (item.hasEOL) text += '\n'
          if (text.length > limits.text) {
            void reader.cancel().catch(() => {})
            throw new PdfProblem(tooLong)
          }
        }
      }
      text = text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
      bytes += encoder.encode(text).length + (pages.length ? 2 : 0)
      if (bytes > limits.text) throw new PdfProblem(tooLong)
      pages.push({ number, text: visible.test(text) ? text : '' })
    } finally { page.cleanup() }
  }
  if (!pages.some(p => p.text)) throw new PdfProblem(missing)
  return { total: doc.numPages, pages }
}

// Clean each page separately. A broken code fence at the end of one page
// should not prevent later pages from being processed.
export function cleanPdf(source: PdfSource, options: Settings): Output {
  let changes = 0
  const pages = source.pages.map(page => {
    const result = clean(page.text, options)
    changes += result.changes
    return { ...page, cleaned: result.text }
  })
  const text = pages.map(p => p.cleaned).filter(Boolean).join('\n\n')
  if (!visible.test(text)) throw new PdfProblem(missing)
  return { data: new TextEncoder().encode(text), changes, preview: text.slice(0,4000), pdf: { total: source.total, pages } }
}
