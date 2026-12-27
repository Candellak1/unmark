import { zipSync } from 'fflate'
import { clean, type Settings } from './clean.ts'
import { cleanWord } from './word.ts'

import { fileProblem, outputName, type Output } from './fileTypes.ts'

export function makeArchive(files: { name: string, data: Uint8Array }[]) {
  const entries = Object.create(null)
  const taken = new Set<string>()
  for (const file of files) entries[outputName(file.name, taken)] = file.data
  return zipSync(entries, { level: 1 })
}

// Keep Markdown blocks and hard breaks byte-for-byte. A protected line must
// never participate in a subsequent whitespace pass on the adjacent prose.
function markdown(value: string, options: Settings) {
  const output: string[] = []
  let changes = 0, fence = '', frontMatter = false
  const frontBlock = /^\ufeff?---\r?\n[\s\S]*?^(?:---|\.\.\.)[ \t]*\r?$/m.exec(value)
  let prose = ''
  function flush() {
    if (!prose) return
    const result = clean(prose, options)
    changes += result.changes
    output.push(result.text)
    prose = ''
  }
  for (const [i, line] of value.split(/(?<=\n)|(?<=\r)(?!\n)/).entries()) {
    const content = line.replace(/[\r\n]+$/, '')
    const marker = /^(?: {0,3}> ?)* {0,3}(`{3,}|~{3,})/.exec(content)?.[1]
    if (i === 0 && frontBlock?.index === 0) frontMatter = true
    if (frontMatter || fence || marker || /^(?: {4}|\t)/.test(line) || content.includes('|')) {
      flush()
      output.push(line)
      if (frontMatter) {
        if (i && /^(---|\.\.\.)$/.test(content.trimEnd())) frontMatter = false
      } else if (!fence) fence = marker || ''
      else if (marker?.startsWith(fence) && content.trimEnd().endsWith(marker)) fence = ''
      continue
    }
    const hardBreak = /\S( {2,})$/.exec(content)?.[1]
    if (hardBreak) {
      prose += content.slice(0, -hardBreak.length)
      flush()
      output.push(line.slice(content.length - hardBreak.length))
    } else prose += line
  }
  flush()
  return { text: output.join(''), changes }
}

export function processFile(name: string, bytes: Uint8Array, options: Settings): Output {
  const problem = fileProblem({ name, size: bytes.length })
  if (problem) throw new Error(problem)
  if (/\.pdf$/i.test(name)) throw new Error('Для PDF сначала извлеки текст страниц')
  if (/\.docx$/i.test(name)) return cleanWord(bytes, options)
  let source: string
  try {
    source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    if (source.includes('\0')) throw new Error()
  } catch {
    throw new Error('Сохрани файл как обычный текст в UTF-8')
  }
  const { text, changes } = /\.txt$/i.test(name) ? clean(source, options) : markdown(source, options)
  return { data: changes ? new TextEncoder().encode(text) : bytes, changes, preview: text.slice(0, 4000) }
}
