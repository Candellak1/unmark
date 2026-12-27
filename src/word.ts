import { DOMParser, XMLSerializer, type Element, type Node } from '@xmldom/xmldom'
import { unzipSync, zipSync } from 'fflate'
import { compare } from './comparison.ts'
import type { Settings } from './clean.ts'

const mb = 1024 * 1024
const damaged = 'Не удалось прочитать DOCX. Проверь файл и защиту паролем'
const wordNS = ['http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'http://purl.oclc.org/ooxml/wordprocessingml/main']
const xmlNS = 'http://www.w3.org/XML/1998/namespace'
const editable = /^word\/(?:document|header\d*|footer\d*|footnotes|endnotes)\.xml$/
const decode = new TextDecoder('utf-8', { fatal: true })
const encode = new TextEncoder()

// fflate inflates ZIP entries but does not check their CRCs. Verify every
// part, including untouched pictures, before writing a fresh Word package.
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0)
  return n
})
function crc32(data: Uint8Array) {
  let n = -1
  for (const byte of data) n = (n >>> 8) ^ crcTable[(n ^ byte) & 255]
  return ~n >>> 0
}

function directory(bytes: Uint8Array) {
  // Ordinary single-volume ZIP. ZIP64 is unnecessary at the upload limits.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const u16 = (pos: number) => view.getUint16(pos, true)
  const u32 = (pos: number) => view.getUint32(pos, true)
  let end = bytes.length - 22
  while (end >= 0 && end >= bytes.length - 65557 && u32(end) !== 0x06054b50) end--
  if (end < 0 || u32(end) !== 0x06054b50 || u32(end + 4) || u16(end + 8) !== u16(end + 10) ||
      end + 22 + u16(end + 20) !== bytes.length || u16(end + 8) > 2000) throw new Error()
  let offset = u32(end + 16)
  const checks: number[] = []
  for (let i = 0; i < u16(end + 8); i++) {
    if (u32(offset) !== 0x02014b50 || (u16(offset + 8) & 1)) throw new Error()
    checks.push(u32(offset + 16))
    offset += 46 + u16(offset + 28) + u16(offset + 30) + u16(offset + 32)
  }
  if (offset !== end) throw new Error()
  return checks
}

function unpack(bytes: Uint8Array) {
  let total = 0
  const seen = new Map<string, number>()
  let reason = damaged
  try {
    const checks = directory(bytes)
    const parts = unzipSync(bytes, { filter(entry) {
      const { name, size, originalSize } = entry
      if (!name || name.startsWith('/') || /(?:^|\/)\.\.?(?:\/|$)|[\\:\0]/.test(name) || seen.has(name)) throw new Error()
      if (/_xmlsignatures\/|vbaProject\.bin$/i.test(name)) {
        reason = 'Документы с цифровой подписью или макросами не поддерживаются'
        throw new Error()
      }
      seen.set(name, originalSize)
      total += Math.max(size, originalSize)
      if (seen.size > 2000 || total > 40 * mb || (editable.test(name) && originalSize > 6 * mb)) {
        reason = 'Слишком большой объём содержимого DOCX'
        throw new Error()
      }
      return true
    } })
    let index = 0
    for (const [name, size] of seen) {
      if (parts[name].length !== size || crc32(parts[name]) !== checks[index++]) throw new Error()
    }
    if (!parts['word/document.xml'] || !parts['[Content_Types].xml'] || !parts['_rels/.rels']) throw new Error()
    if (!decode.decode(parts['[Content_Types].xml']).includes('wordprocessingml.document.main+xml')) throw new Error()
    return parts
  } catch { throw new Error(reason) }
}

type Span = { node: Element, start: number, end: number, raw: string }

function replace(span: Span, value: string) {
  const node = span.node
  if (span.raw === value) return
  if (node.localName === 'softHyphen') {
    node.parentNode!.removeChild(node)
    return
  }
  node.textContent = value
  if (/^ | $/.test(value)) node.setAttributeNS(xmlNS, 'xml:space', 'preserve')
}

// A single word may cover several differently styled runs. Map edits back
// onto the original text nodes, keeping every run and its properties in situ.
function paragraph(p: Element, ns: string, options: Settings) {
  const spans: Span[] = []
  let source = ''
  for (const node of Array.from(p.getElementsByTagNameNS(ns, '*'))) {
    if (node.localName === 't' || node.localName === 'softHyphen') {
      const raw = node.localName === 't' ? node.textContent ?? '' : '\u00ad'
      if (raw) spans.push({ node, raw, start: source.length, end: source.length + raw.length })
      source += raw
    } else if (node.localName === 'br' || node.localName === 'cr') source += '\n'
    else if (['tab', 'ptab', 'sym', 'drawing', 'object', 'pict', 'noBreakHyphen', 'footnoteReference', 'endnoteReference'].includes(node.localName!)) source += '\ufffc'
  }
  // Word uses elements for line breaks, tabs and paragraph boundaries.
  // Never synthesize or delete such structural elements in a text node.
  if (!source) return { text: source, changes: 0 }
  const { edits, text, changes } = compare(source, { ...options, lines: false, breaks: false })
  if (!changes) return { text, changes }
  let cursor = 0
  for (const span of spans) {
    while (cursor < edits.length && edits[cursor].end <= span.start) cursor++
    let pos = span.start, output = ''
    for (let i = cursor; i < edits.length && edits[i].start < span.end; i++) {
      const edit = edits[i]
      if (edit.start >= span.start) output += source.slice(pos, edit.start) + text.slice(edit.from, edit.to)
      pos = edit.end
    }
    if (pos > span.start) replace(span, output + source.slice(pos, span.end))
  }
  return { changes, text }
}

function cleanPart(data: Uint8Array<ArrayBuffer>, options: Settings, main: boolean) {
  const xml = decode.decode(data)
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || /<\?xml[^>]+encoding\s*=\s*["'](?!utf-8["'])/i.test(xml)) throw new Error()
  let tags = 0
  for (const ch of xml) if (ch === '<' && ++tags > 200000) throw new Error()
  const doc = new DOMParser({ onError() { throw new Error() } }).parseFromString(xml, 'application/xml')
  const root = doc.documentElement!
  const ns = root.namespaceURI!
  if (!wordNS.includes(ns) || (main && root.localName !== 'document')) throw new Error()
  let changes = 0, skipped = 0, fieldDepth = 0, preview = ''
  // Snapshot before mutation. Live DOM node lists would be rebuilt per edit.
  for (const p of Array.from(root.getElementsByTagNameNS(ns, 'p'))) {
    let unsafe = fieldDepth > 0
    for (let parent: Node | null = p.parentNode; parent; parent = parent.parentNode) {
      if (['p', 'del', 'moveFrom', 'ins', 'moveTo'].includes(parent.localName!)) unsafe = true
    }
    for (const child of Array.from(p.getElementsByTagName('*'))) {
      if (['p', 'ins', 'del', 'moveFrom', 'moveTo', 'fldSimple', 'instrText', 'oMath', 'altChunk'].includes(child.localName!)) unsafe = true
      if (child.localName === 'fldChar') {
        unsafe = true
        const kind = child.getAttributeNS(ns, 'fldCharType')
        if (kind === 'begin') fieldDepth++
        if (kind === 'end') fieldDepth = Math.max(0, fieldDepth - 1)
      }
    }
    if (unsafe) { skipped++; continue }
    const result = paragraph(p, ns, options)
    changes += result.changes
    if (main && preview.length < 4000) preview += (result.text + '\n').slice(0, 4000 - preview.length)
  }
  return { changes, skipped, preview, data: changes ? encode.encode(new XMLSerializer().serializeToString(doc)) : data }
}

export function cleanWord(bytes: Uint8Array, options: Settings) {
  const parts = unpack(bytes)
  let changes = 0, skipped = 0, preview = ''
  try {
    for (const name of Object.keys(parts)) {
      if (!editable.test(name)) continue
      const result = cleanPart(parts[name], options, name === 'word/document.xml')
      parts[name] = result.data
      changes += result.changes
      skipped += result.skipped
      preview += result.preview
    }
    const data = changes ? zipSync(parts, { level: 3 }) : bytes
    return { data, changes, skipped, preview }
  } catch { throw new Error(damaged) }
}
