import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium, firefox, webkit } from 'playwright'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { preview } from 'vite'

const engines = { chromium, firefox, webkit }
const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(engines)
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const offline = pathToFileURL('dist/unmark.html').href
const standalone = await readFile('dist/unmark.html')

// A one-page ASCII PDF. Compute byte offsets so that the reader never
// needs to guess or repair the cross-reference table.
function samplePdf() {
  const stream = 'BT /F1 14 Tf 50 700 Td (Unmark PDF) Tj ET\n'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream',
  ]
  let pdf = '%PDF-1.4\n'
  let table = 'xref\n0 6\n0000000000 65535 f \n'
  for (const [index, obj] of objects.entries()) {
    table += String(pdf.length).padStart(10, '0') + ' 00000 n \n'
    pdf += (index + 1) + ' 0 obj\n' + obj + '\nendobj\n'
  }
  return Buffer.from(pdf + table + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + pdf.length + '\n%%EOF\n')
}

function sampleDocx() {
  const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  return Buffer.from(zipSync({
    '[Content_Types].xml': strToU8('<Types><Override ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': strToU8('<Relationships/>'),
    'word/document.xml': strToU8('<w:document xmlns:w="' + ns + '"><w:body>' +
      '<w:p><w:r><w:t>Один   два</w:t></w:r></w:p></w:body></w:document>'),
  }))
}

async function check(browser, url) {
  const local = url === offline
  const page = await browser.newPage({ viewport: { width: 360, height: 780 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(20000)
  const errors = [], requests = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('request', req => {
    if (/^https?:/.test(req.url())) requests.push([req.method(), req.url()])
  })
  const button = name => page.getByRole('button', { name, exact: true })
  const download = async control => {
    await control.waitFor()
    const [file] = await Promise.all([page.waitForEvent('download'), control.click()])
    return readFile(await file.path())
  }
  const checkWidth = async () => {
    const overflow = await page.locator('html, dialog').evaluateAll(nodes =>
      nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.tagName))
    assert.deepEqual(overflow, [])
  }

  if (local) await page.context().setOffline(true)
  await page.goto(url)
  await button('Как это работает').click()
  assert.equal(await page.locator('.guide-version span').first().innerText(), 'unmark ' + version)
  await checkWidth()
  const link = page.getByRole('link', { name: 'Скачать офлайн-версию' })
  if (local) assert.equal(await link.count(), 0)
  else assert((await download(link)).equals(standalone), 'Offline download differs from build')
  await button('Закрыть').click()

  const source = page.getByRole('textbox', { name: 'Исходный текст' })
  const result = page.getByRole('textbox', { name: 'Результат' })
  await source.fill('Тестовый\u200b   текст 👩🏽‍💻')
  await button('Очистить текст').click()
  assert.equal(await result.inputValue(), 'Тестовый текст 👩🏽‍💻')
  await checkWidth()
  await button('Сравнить').click()
  await button('Отменить правку').click()
  await button('Применить снова').click()
  await button('Закрыть').click()
  await button('Отчёт об очистке').click()
  const report = (await download(button('Скачать отчёт в JSON'))).toString()
  assert.equal(JSON.parse(report).changes, 2)
  assert(!report.includes('Тестовый'))
  await button('Закрыть').click()

  await page.setViewportSize({ width: 1366, height: 850 })
  await source.fill('Длинный   текст. '.repeat(1600).trimEnd())
  await button('Очистить текст').click()
  assert((await result.inputValue()) === 'Длинный текст. '.repeat(1600).trimEnd())
  assert(!requests.some(([, path]) => path.includes('pdfReader')))
  await button('Файлы').click()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'check.txt', mimeType: 'text/plain', buffer: Buffer.from('До   и   после') },
    { name: 'check.md', mimeType: 'text/markdown', buffer: Buffer.from('До   и   после  \n') },
    { name: 'check.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: sampleDocx() },
    { name: 'sample.pdf', mimeType: 'application/pdf', buffer: samplePdf() },
  ])
  await button('Очистить файлы').click()
  assert.equal((await download(button('Скачать check.txt'))).toString(), 'До и после')
  assert.equal((await download(button('Скачать sample.pdf в TXT'))).toString().trim(), 'Unmark PDF')
  const files = unzipSync(await download(button('Скачать ZIP')))
  assert.equal(strFromU8(files['check-unmark.md']), 'До и после  \n')
  assert.equal(strFromU8(files['check-unmark.txt']), 'До и после')
  assert.equal(strFromU8(files['sample-unmark.txt']).trim(), 'Unmark PDF')
  const word = unzipSync(files['check-unmark.docx'])
  assert(strFromU8(word['word/document.xml']).includes('Один два'))
  assert.deepEqual(errors, [])
  assert.deepEqual(requests.filter(([method, path]) => local || method !== 'GET' || !path.startsWith(url)), [])
  await page.close()
}

const server = process.env.UNMARK_URL ? null : await preview({
  base: '/unmark/', preview: { host: '127.0.0.1', port: 0 },
})
try {
  const site = process.env.UNMARK_URL || server.resolvedUrls.local[0]
  for (const name of names) {
    const browser = await engines[name].launch()
    try {
      for (const url of [site, offline]) {
        console.log(name, browser.version(), url === offline ? 'offline' : site)
        await check(browser, url)
        console.log('PASS')
      }
    } finally { await browser.close() }
  }
} finally { await server?.close() }
