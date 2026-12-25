import { test } from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { processFile, makeArchive } from '../src/files.ts'
import { fileProblem, limits } from '../src/fileTypes.ts'
import { gentle, deep } from '../src/clean.ts'

const clean = (name, value, options = deep) => strFromU8(processFile(name, strToU8(value), options).data)
const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const doc = body => '<w:document xmlns:w="' + ns + '"><w:body>' + body + '</w:body></w:document>'
const paragraph = value => '<w:p><w:r><w:t>' + value + '</w:t></w:r></w:p>'
function word(xml, parts = {}) {
  return zipSync({
    '[Content_Types].xml': strToU8('<Types><Override ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': strToU8('<Relationships/>'),
    'word/document.xml': strToU8(xml),
    ...parts,
  }, { level: 0 })
}
const readWord = bytes => processFile('текст.docx', bytes, deep)

test('TXT in UTF-8 keeps CRLF, emoji and optional rules', () => {
  const source = '\ufeffПривет   мир!  \r\n👨‍👧\u00a0да\u00ad'
  assert.equal(clean('Текст.TXT', source, gentle), 'Привет мир!\r\n👨‍👧\u00a0да')
  assert.equal(clean('Текст.TXT', source), 'Привет мир!\r\n👨‍👧 да')
  assert.equal(clean('a.txt', ''), '')
  assert.equal(clean('a.txt', '\u200b'), '')
  assert.equal(clean('a.txt', 'x\u200by', { ...deep, invisible:false }), 'x\u200by')
})
test('Markdown protects front matter, tables, code, indentation and hard breaks', () => {
  const block = '---\ntitle: a   b\n---\n\n| a   b |  c |\r\n~~~py\n   a   b   \n\n\n\n~~~\n    spaces   here\n'
  assert.equal(clean('a.Markdown', block + 'тест   `foo  bar`  \r\nещё   текст'),
    block + 'тест `foo  bar`  \r\nещё текст')
  assert.equal(clean('a.md','---\nПросто    текст'), '---\nПросто текст')
  assert.equal(clean('a.md','один   два\n```\nx   y  '), 'один два\n```\nx   y  ')
})
test('rejects unsupported, invalid UTF-8, binary and oversized inputs', () => {
  for (const data of [[255, 254, 0x10], [0, 0x20]]) {
    assert.throws(() => processFile('a.txt', new Uint8Array(data), gentle), /UTF-8/)
  }
  assert.throws(() => clean('a.doc', 'old'), /DOCX/)
  assert.match(fileProblem({ name: 'a.md', size: limits.text + 1 }), /2 МБ/)
  assert.match(fileProblem({ name: 'a.docx', size: limits.word + 1 }), /10 МБ/)
})
test('archive preserves duplicate and Cyrillic names without writing subfolders', () => {
  const files = ['Тест.md', 'тест.MD', 'Тест.md', '../a.txt', 'x\\y.txt'].map((name, i) => ({ name, data: strToU8(String(i)) }))
  const output = unzipSync(makeArchive(files))
  assert.equal(strFromU8(output['Тест-unmark.md']), '0')
  assert.equal(strFromU8(output['тест-unmark-2.MD']), '1')
  assert.equal(strFromU8(output['Тест-unmark-3.md']), '2')
  assert.equal(Object.keys(output).length, 5)
  for (const key of Object.keys(output)) assert.doesNotMatch(key, /[\\/]/)
})
test('Word maps replacements across styled runs and preserves other parts', () => {
  const body = '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Один  </w:t></w:r>' +
    '<w:r><w:rPr><w:i/></w:rPr><w:t>  два</w:t><w:softHyphen/><w:t>жд\u200bы</w:t><w:tab/><w:br/></w:r></w:p>'
  const image = new Uint8Array([0, 1, 200, 8])
  const header = '<w:hdr xmlns:w="' + ns + '">' + paragraph('Мой   отчёт') + '</w:hdr>'
  const result = readWord(word(doc(body), { 'word/media/a.png':image, 'word/header1.xml':strToU8(header) }))
  const parts = unzipSync(result.data)
  const xml = strFromU8(parts['word/document.xml'])
  assert.match(xml, /<w:b\/><\/w:rPr><w:t xml:space="preserve">Один <\/w:t>/)
  assert.match(xml, /<w:i\/><\/w:rPr><w:t>два<\/w:t><w:t>жды<\/w:t><w:tab\/><w:br\/>/)
  assert.match(strFromU8(parts['word/header1.xml']), /Мой отчёт/)
  assert.deepEqual(parts['word/media/a.png'], image)
  assert.equal(result.changes, 4)
})
test('Word multi-pass edits and inline hyperlinks retain formatting boundaries', () => {
  const body = '<w:p><w:r><w:t>До </w:t></w:r><w:r><w:t>\u200b</w:t></w:r>' +
    '<w:hyperlink><w:r><w:t> после   слова</w:t></w:r></w:hyperlink></w:p>'
  const result = readWord(word(doc(body)))
  assert.equal(result.changes, 3)
  assert.equal(result.preview.trim(), 'До после слова')
  assert.match(strFromU8(unzipSync(result.data)['word/document.xml']), /<w:hyperlink><w:r><w:t>после слова/)
})
test('Word preserves tracked text, math and fields spanning paragraphs', () => {
  const before = '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r></w:p>' + paragraph('В   поле') +
    '<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>' +
    '<w:p><w:ins><w:r><w:t>В   правке</w:t></w:r></w:ins></w:p>' +
    '<w:p><m:oMath xmlns:m="urn:math"/><w:r><w:t>В   формуле</w:t></w:r></w:p>'
  const input = word(doc(before))
  const result = readWord(input)
  assert.equal(result.skipped, 5)
  assert.equal(result.changes, 0)
  assert.deepEqual(result.data,input)
})
test('Word rejects invalid packages, malformed XML, signatures and corrupted media', () => {
  for (const value of [
    strToU8('bad'), word('<bad>'), word('<!DOCTYPE doc>' + doc('')),
    word(doc(''), { '_xmlsignatures/sig1.xml': strToU8('signed') }),
    word(doc(''), { 'word/vbaProject.bin': strToU8('macro') }),
  ]) assert.throws(() => readWord(value))
  const corrupt = word(doc(paragraph('A  B')), { 'word/media/img.bin': new Uint8Array([223, 201, 202, 203]) })
  const pos = corrupt.findIndex((v,i) => v === 223 && corrupt[i+1] === 201)
  assert(pos > 0)
  corrupt[pos] = 100
  assert.throws(() => readWord(corrupt), /DOCX/)
})
