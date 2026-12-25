import test from 'node:test'
import assert from 'node:assert/strict'
import { clean, cleanWithCounts, deep, gentle } from '../src/clean.ts'
import { inspect, rules } from '../src/unicode.ts'
import { buildReport, formatReport } from '../src/analytics.ts'

const all = Object.fromEntries(Object.keys(rules).map(id => [id, true]))
function analyze(source, options = gentle) {
  const run = cleanWithCounts(source, options)
  const mode = options === gentle ? 'gentle' : options === deep ? 'deep' : 'custom'
  const report = buildReport(source, run, options, mode)
  assert.deepEqual({ text:run.text, changes:run.changes }, clean(source, options))
  assert.equal(report.before.findings, inspect(source).length)
  assert.equal(report.after.findings, inspect(run.text).length)
  assert.equal(report.changes, report.rules.reduce((sum, rule) => sum + rule.count, 0))
  assert.equal(report.after.findings, report.remaining.reduce((sum, row) => sum + row.count, 0))
  assert(report.rules.every(rule => rule.enabled || rule.count === 0))
  return report
}

test('one detected character can trigger a second replacement', () => {
  const report = analyze('до \u200b после')
  assert.equal(report.before.findings, 1)
  assert.equal(report.after.findings, 0)
  assert.equal(report.changes, 2)
  assert.equal(report.followUps, 1)
  assert.deepEqual(report.rules.filter(row => row.count).map(row => row.id), ['invisible', 'spaces'])
})

test('a whitespace run is one edit even if the size drops by thousands', () => {
  const report = analyze('до' + ' '.repeat(4001) + 'после')
  assert.equal(report.changes, 1)
  assert.equal(report.before.characters - report.after.characters, 4000)
  assert.equal(report.before.bytes - report.after.bytes, 4000)
})

test('UTF-8 lengths, grapheme counts and positive deltas are distinct', () => {
  const source = '👩🏽‍💻\u2029я'
  const report = analyze(source, deep)
  assert.equal(report.before.characters, 3)
  assert.equal(report.after.characters, 4)
  assert.equal(report.before.bytes, Buffer.byteLength(source))
  assert.equal(report.after.bytes, Buffer.byteLength('👩🏽‍💻\n\nя'))
  assert.match(formatReport(report, 'txt'), /Символы\t3\t4\t\+1/)
})

test('manual checks, protected content and disabled rules are separated', () => {
  const report = analyze('10\u00a0км или\u00a0больше молoко 👩‍💻')
  assert.equal(report.changes, 0)
  assert.deepEqual(report.remaining.map(row => row.reason).sort(), ['disabled','manual','manual','protected'])
  assert.equal(report.after.findings, 4)
})

test('the result is rescanned, including newly joined mixed-script words', () => {
  const report = analyze('с\u200boсна')
  assert(report.remaining.some(row => row.code === 'Latn + Cyrl'))
  assert.equal(report.changes, 1)
})

test('empty output and already clean text have meaningful reports', () => {
  assert.deepEqual(analyze('\u200b').after, {
    characters: 0, words: 0, lines: 0, bytes: 0, findings: 0,
  })
  for (const source of ['', 'Всё готово']) {
    const report = analyze(source)
    assert.equal(report.changes, 0)
    assert.deepEqual(report.after, report.before)
    assert.deepEqual(report.remaining, [])
  }
})

test('both report formats exclude the source, result, literal words and addresses', () => {
  const source = 'СекретФевраль   https://private.test/project\u200babc Паcпорт mymail@test.org'
  const report = analyze(source, all)
  const json = formatReport(report, 'json')
  assert.deepEqual(JSON.parse(json), report)
  assert.equal(report.mode,'custom')
  for (const data of [json, formatReport(report, 'txt')]) {
    for (const secret of ['СекретФевраль','private.test','Паcпорт','mymail','test.org','project','\u200b']) {
      assert(!data.includes(secret))
    }
    assert(data.includes('Latn + Cyrl'))
    assert(data.includes('U+200B'))
  }
})

test('custom settings, all ten rules, and a fresh run never share counts', () => {
  const source = 'x\u200by\u00ad  z \t\n\n\nd\u2029e\u2060f\u0007g\tq\u00a0s'
  const first = analyze(source, all)
  assert.equal(first.rules.filter(rule=>rule.count).length,10)
  const second = analyze(source, gentle)
  assert.equal(second.rules.filter(rule=>rule.enabled).length,4)
  assert(first.changes > second.changes)
  assert.equal(analyze('Пусто').changes, 0)
})
