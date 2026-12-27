import test from 'node:test'
import assert from 'node:assert/strict'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { strFromU8, strToU8, unzipSync } from 'fflate'
import { cleanPdf, pageNumbers, readPages } from '../src/pdf.ts'
import { accept, fileProblem, limits, outputName } from '../src/fileTypes.ts'
import { makeArchive, processFile } from '../src/files.ts'
import { deep, gentle } from '../src/clean.ts'

test('PDF is accepted case-insensitively with its own limit and cannot be decoded as Markdown', () => {
  assert(accept.split(',').includes('.pdf'))
  assert.equal(fileProblem({name:'Книга.PDF',size:limits.pdf}),'')
  assert.match(fileProblem({name:'Книга.pdf',size:limits.pdf + 1}),/16 МБ/)
  assert.match(fileProblem({name:'x.pdf.exe',size:1}),/Нужен/)
  assert.throws(() => processFile('x.pdf',strToU8('%PDF-1.6'),gentle),/извлеки/)
})

test('page selection keeps physical order and removes duplicates', () => {
  for (const spec of ['','   ','Все','1–3, 4','4, 1, 2 — 3, 2, 1-3']) {
    assert.deepEqual(pageNumbers(spec,4),[1,2,3,4])
  }
  assert.deepEqual(pageNumbers('5, 1, 9-10',10),[1,5,9,10])
  assert.deepEqual(pageNumbers('202–204',500),[202,203,204])
  assert.equal(pageNumbers('',limits.pages).length,limits.pages)
})

test('invalid or unbounded ranges fail before any page is requested', () => {
  for (const spec of ['0','5','1a','-1','1,','1.2','1,,2','3-2','1-2-3','1-9999999999999999']) {
    assert.throws(()=>pageNumbers(spec,4),/страниц|диапазон/)
  }
  assert.throws(()=>pageNumbers('',201),/200 страниц/)
  assert.throws(()=>pageNumbers('1-200,400',400),/200 страниц/)
  assert.throws(()=>pageNumbers('1-1000000000',1000000000),/200 страниц/)
})

// A complete, deterministic three-page PDF with a graphics-only middle page.
// ASCII keeps byte and string offsets identical for the cross-reference table.
function fixture() {
  const streams = [
    'BT /F1 14 Tf 40 170 Td (First) Tj 0 -24 Td (Second) Tj ET',
    '10 10 20 20 re f',
    'BT /F1 14 Tf 40 170 Td (Last) Tj ET',
  ]
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 3 /Kids [4 0 R 6 0 R 8 0 R] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  for (const stream of streams) {
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 3 0 R >> >> /Contents ' +
      (objects.length+2) + ' 0 R >>', '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream')
  }
  let pdf = '%PDF-1.4\n'
  const refs = ['0000000000 65535 f ']
  for (const [i,body] of objects.entries()) {
    refs.push(String(pdf.length).padStart(10,'0') + ' 00000 n ')
    pdf += (i+1) + ' 0 obj\n' + body + '\nendobj\n'
  }
  const offset = pdf.length
  return strToU8(pdf + 'xref\n0 ' + refs.length + '\n' + refs.join('\n') + '\ntrailer\n<< /Size ' +
    refs.length + ' /Root 1 0 R >>\nstartxref\n' + offset + '\n%%EOF\n')
}

test('PDF.js reads line breaks and selected pages, reporting empty pages without blank output', async () => {
  const task = getDocument({data:fixture(),verbosity:0,useWasm:false,disableFontFace:true})
  try {
    const doc = await task.promise
    const steps = []
    const pdf = await readPages(doc,'3,1-2',(n,total)=>steps.push([n,total]))
    assert.deepEqual(steps,[[1,3],[2,3],[3,3]])
    assert.deepEqual(pdf.pages,[
      {number:1,text:'First\nSecond'}, {number:2,text:''}, {number:3,text:'Last'},
    ])
    const output = cleanPdf(pdf,deep)
    assert.equal(strFromU8(output.data),'First\nSecond\n\nLast')
    assert.equal(output.pdf.pages[1].cleaned,'')
    assert.equal((await readPages(doc,'3',()=>{})).pages[0].text,'Last')
    await assert.rejects(readPages(doc,'2',()=>{}),/OCR/)
  } finally { await task.destroy() }
})

test('joined text fragments respect line endings, Unicode and page boundaries', async () => {
  let cleaned = 0
  const doc = {numPages:2,async getPage(n) {
    return {
      cleanup() {cleaned++},
      streamTextContent() {
        return new ReadableStream({ start(c) {
          c.enqueue({items:[{str:n===1?'При':'По'},{type:'endMarkedContent'}]})
          c.enqueue({items:[{str:n===1?'вет':'ка',hasEOL:true},{str:'👩🏽‍💻   здесь\u200b',hasEOL:true}]})
          c.close()
        }})
      },
    }
  }}
  const raw = await readPages(doc,'',()=>{})
  assert.equal(cleaned,2)
  const output = cleanPdf(raw,gentle)
  assert.equal(strFromU8(output.data),'Привет\n👩🏽‍💻 здесь\n\nПока\n👩🏽‍💻 здесь')
  assert.equal(output.changes,4)
  assert.equal(output.pdf.pages[0].text,'Привет\n👩🏽‍💻   здесь\u200b')
  assert.equal(output.pdf.pages[0].cleaned,'Привет\n👩🏽‍💻 здесь')
})

test('byte and character limits stop oversized extraction and release page resources', async () => {
  for (const str of ['x'.repeat(limits.text+1),'Ж'.repeat(limits.text/2+1)]) {
    let released = false
    const doc = {numPages:1,async getPage() {
      return {
        cleanup(){released=true},
        streamTextContent(){return new ReadableStream({start(c){c.enqueue({items:[{str}]});c.close()}})},
      }
    }}
    await assert.rejects(readPages(doc,'1',()=>{}),/2 МБ/)
    assert(released)
  }
})

test('PDF results are TXT, including duplicate mixed-format archive names', () => {
  const taken = new Set()
  assert.equal(outputName('Статья.PDF',taken),'Статья-unmark.txt')
  assert.equal(outputName('Статья.txt',taken),'Статья-unmark-2.txt')
  const archive = unzipSync(makeArchive(['a.pdf','A.txt','a.PDF'].map((name,i)=>({name,data:strToU8(String(i))}))))
  assert.deepEqual(Object.keys(archive),['a-unmark.txt','A-unmark-2.txt','a-unmark-3.txt'])
  assert.equal(strFromU8(archive['a-unmark-3.txt']),'2')
})
