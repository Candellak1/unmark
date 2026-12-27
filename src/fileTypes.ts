import type { Settings } from './clean.ts'

const mb = 1024 * 1024
export const limits = { count: 20, total: 32 * mb, text: 2 * mb, word: 10 * mb, pdf: 16 * mb, pages: 200 }
export const accept = '.txt,.md,.markdown,.docx,.pdf'
export type PdfPage = { number: number, text: string }
export type PdfSource = { total: number, pages: PdfPage[] }
export type PdfResult = { total: number, pages: (PdfPage & { cleaned: string })[] }
export type Output = { data: Uint8Array, changes: number, preview: string, skipped?: number, pdf?: PdfResult }
export type Job =
  | { name: string, bytes: ArrayBuffer, options: Settings }
  | { pdf: PdfSource, options: Settings }
  | { archive: { name: string, data: Uint8Array }[] }

export function fileProblem(file: Pick<File, 'name' | 'size'>) {
  if (!/\.(txt|md|markdown|docx|pdf)$/i.test(file.name)) return 'Нужен TXT, Markdown, DOCX или PDF'
  if (/\.pdf$/i.test(file.name)) return file.size > limits.pdf ? 'PDF больше 16 МБ' : ''
  const word = /\.docx$/i.test(file.name)
  if (file.size > (word ? limits.word : limits.text)) return word ? 'DOCX больше 10 МБ' : 'Текст больше 2 МБ'
  return ''
}

export function outputName(name: string, taken: Set<string>) {
  const safe = name.replace(/\.pdf$/i, '.txt').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '_')
  const ext = safe.slice(safe.lastIndexOf('.'))
  let base = safe.slice(0, -ext.length).replace(/^[. ]+|[. ]+$/g, '') || 'file'
  const encoder = new TextEncoder()
  while (encoder.encode(base).length > 215) base = Array.from(base).slice(0, -1).join('')
  let candidate = base + '-unmark' + ext
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = base + '-unmark-' + n + ext
  taken.add(candidate.toLowerCase())
  return candidate
}
