import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanWithCounts, gentle, deep } from '../src/clean.ts'
import { compare, describeEdit } from '../src/comparison.ts'

function verify(source, options = deep) {
  const { text, edits, removed } = compare(source, options)
  const run = cleanWithCounts(source, options)
  assert.equal(text, run.text)
  const counts = {}
  let before = 0, after = 0, deletions = 0
  for (const edit of edits) {
    const { start, end, from, to, rules } = edit
    assert(start >= before && end > start && end <= source.length)
    assert(from >= after && to >= from && to <= text.length)
    assert.equal(source.slice(before, start), text.slice(after, from))
    assert.notEqual(source.slice(start, end), text.slice(from, to))
    if (to === from) deletions++
    for (const rule of rules) counts[rule] = (counts[rule] ?? 0) + 1
    before = end
    after = to
  }
  assert.equal(source.slice(before), text.slice(after))
  assert.equal(removed, deletions)
  assert.deepEqual(counts, run.byRule)
  return edits.map(e => [source.slice(e.start, e.end), text.slice(e.from, e.to), ...e.rules])
}

test('repeated words, emoji and adjacent deletions keep their own positions', () => {
  assert.deepEqual(verify('👨‍👧 мир\u200b\u00ad мир   мир'), [
    ['\u200b', '', 'invisible'], ['\u00ad', '', 'hyphens'], ['   ', ' ', 'spaces'],
  ])
})
test('overlapping changes compose, touching changes stay independent', () => {
  assert.deepEqual(verify('X\u200b  \u00ad \tY\u00a0Z  '), [
    ['\u200b', '', 'invisible'], ['  \u00ad \t', ' ', 'spaces', 'hyphens', 'tabs', 'spaces'],
    ['\u00a0', ' ', 'special'], ['  ', '', 'trailing'],
  ])
})
test('three passes preserve all reasons for the final blank lines', () => {
  assert.deepEqual(verify('A\n \u200b\n\nB'), [['\n \u200b\n\n', '\n\n', 'invisible', 'trailing', 'lines']])
})
test('expansion, CRLF and contraction map back to exact spans', () => {
  assert.deepEqual(verify('X\u2029Y\r\n\r\n\r\nZ\u2029\nQ'), [
    ['\u2029', '\n\n', 'breaks'], ['\r\n\r\n\r\n', '\r\n\r\n', 'lines'], ['\u2029\n', '\n\n', 'breaks', 'lines'],
  ])
})
test('protected and unchanged text, empty input and empty result', () => {
  for (const value of ['', 'текст', '👩🏽‍💻 5\u00a0кг `a  b` https://example.com/a\u200bb', '泰\u200b国']) {
    assert.deepEqual(verify(value), [])
  }
  assert.equal(verify('\u200b\u00ad', gentle).length, 2)
})
test('line numbers follow Unicode paragraphs, removed lines and CRLF independently', () => {
  const { edits } = compare('X\u2029Y  Z\r\n\r\n\r\n\r\nW\u200b!', deep)
  assert.deepEqual(edits.map(e => [e.sourceLine, e.resultLine]), [[1, 1], [2, 3], [2, 3], [6, 5]])
})

test('readable descriptions for whitespace and combined edits', () => {
  assert.equal(describeEdit(''), 'Удалено')
  assert.equal(describeEdit('   '), '3 пробела')
  assert.equal(describeEdit('\r\n\r\n'), '2 переноса строки')
  assert.equal(describeEdit(' \u200b '), '1 пробел + Пробел нулевой ширины · U+200B + 1 пробел')
  assert.match(describeEdit(' \t'.repeat(10000)), /…$/)
})
test('mapping matches the engine over many interleaved rules and settings', () => {
  let seed = 120
  const next = n => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) % n
  const tokens = ['abc', 'Я', '👩🏽‍💻', ' ', '  ', '\t', '\n', '\r\n', '\u2029', '\u2028', '\u00ad', '\u200b', '\u00a0', '\u2060', '\u0001']
  for (let i = 0; i < 450; i++) {
    const value = Array.from({ length: 60 }, () => tokens[next(tokens.length)]).join('')
    const options = Object.fromEntries(Object.keys(deep).map(rule => [rule, next(5) !== 0]))
    verify(value, options)
  }
})
