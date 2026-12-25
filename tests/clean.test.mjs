import test from 'node:test'
import assert from 'node:assert/strict'
import { clean, stats, plural, gentle, deep } from '../src/clean.ts'

test('gentle cleaning preserves indentation, unbreakable spaces and paragraph breaks', () => {
  const source = '  При\u200Bвет,   ми\u00ADр!   \n\n\n10\u00a0км'
  assert.deepEqual(clean(source, gentle), { text: '  Привет, мир!\n\n\n10\u00a0км', changes: 4 })
})
test('deep cleaning handles Windows paragraphs and unusual spacing', () => {
  const text = '\ufeffОдин\u202f\tдва\r\n \r\n\r\nТри'
  assert.equal(clean(text, deep).text, 'Один два\r\n\r\nТри')
})
test('joiners, combining marks, emoji and directional marks stay intact', () => {
  const text = '👩🏽‍💻 👨‍👩‍👧‍👦 е\u0308 ✈️ می‌خواهم \u200fשלום'
  assert.deepEqual(clean(text, deep), { text, changes: 0 })
})
test('rules can be disabled independently and do not leave stale results', () => {
  assert.equal(clean('а\u200b  б', { ...gentle, invisible: false }).text, 'а\u200b б')
  assert.deepEqual(clean('\u200b', deep), { text: '', changes: 1 })
  assert.deepEqual(clean('', gentle), { text: '', changes: 0 })
})
test('presets are idempotent', () => {
  for (const preset of [gentle, deep]) {
    const { text } = clean('x  \t\u00a0 y\u200b\n  \n\n\n  z   ', preset)
    assert.deepEqual(clean(text, preset), { text, changes: 0 })
  }
})
test('counts graphemes, words, lines and formats Russian plurals', () => {
  assert.deepEqual(stats('👩🏽‍💻 я\nты'), [6, 2, 2])
  assert.deepEqual(stats(''), [0, 0, 0])
  assert.deepEqual([1, 4, 11, 112, 121].map(n => plural(n, ['слово','слова','слов'])),
    ['1 слово', '4 слова', '11 слов', '112 слов', '121 слово'])
})
test('a long run of ordinary spaces is processed as one edit', () => {
  const text = 'до' + ' '.repeat(100000) + 'после'
  assert.deepEqual(clean(text, gentle), { text: 'до после', changes: 1 })
})
