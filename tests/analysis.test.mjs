import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execute } from '../src/analysis.ts'
import { cleanWithCounts, deep, stats } from '../src/clean.ts'
import { excerpt } from '../src/context.ts'
import { buildReport } from '../src/analytics.ts'
import { corrections, recommend, suggest } from '../src/smart.ts'

const graphemes = new Intl.Segmenter('ru', {granularity:'grapheme'})
const words = new Intl.Segmenter('ru', {granularity:'word'})
function reference(text) {
  let chars = 0, count = 0
  for (const _ of graphemes.segment(text)) chars++
  for (const word of words.segment(text)) if (word.isWordLike) count++
  return [chars,count,text ? text.split(/\r\n?|[\n\u0085\u2028\u2029]/).length : 0]
}

test('fast character and line counts match full Unicode segmentation', () => {
  const values = ['', 'Привет, мир.\r\nВторая строка!\r', 'a\r\r\n\nb\u0085\u2028\u2029', 'е\u0301, 👩🏽‍💻, 한글, 🇷🇺', 'а\u0483 Г\u0489', '\ud800a\udc00']
  for (const [first,last] of [[0,255],[1024,1154],[1162,1327],[8192,8203],[8208,8303],[65279,65279]]) {
    const chars = Array.from({length:last-first+1},(_,i)=>String.fromCharCode(i+first))
    values.push(chars.map(ch=>'а'+ch+'б').join(''))
  }
  for (const text of values) assert.deepEqual(stats(text),reference(text))
})

test('large multi-script input, protected spans, approved edits and report survive structured cloning', () => {
  const source = 'молoко   и    чай... 👨‍👧\n'.repeat(1200)
  const locks = [{start:0,end:16}]
  function job(kind,...args) {
    return structuredClone(execute(structuredClone({kind,args})))
  }
  const hints = job('hints',source,locks)
  assert.deepEqual(hints.advice,recommend(source,locks))
  assert.deepEqual(hints.items,suggest(source,locks).items)
  const approved = corrections(hints.items.slice(0,35))
  const run = job('clean',source,deep,locks,approved)
  assert.deepEqual(run,cleanWithCounts(source,deep,undefined,locks,approved))
  assert.equal(run.text.slice(0,16),source.slice(0,16))
  assert.deepEqual(job('stats',run.text),reference(run.text))
  assert.deepEqual(job('report',source,run,deep,'deep'),buildReport(source,run,deep,'deep'))
})

test('compact excerpts preserve graphemes at both cuts and leave short text intact', () => {
  const sample = '👩🏽‍💻'.repeat(400)
  const segments = graphemes.segment(sample)
  const [left,right] = excerpt(sample,segments,0,sample.length).split(' […] ')
  for (const side of [left,right]) {
    assert(side.length > 0 && side.length < 200)
    assert.equal(side,'👩🏽‍💻'.repeat(side.length/'👩🏽‍💻'.length))
  }
  assert.equal(excerpt(sample,segments,12,100),sample.slice(12,100))
  const single = 'a'+'\u0301'.repeat(2000)
  assert.equal(excerpt(single,graphemes.segment(single),0,single.length),single)
})

test('lazy protection still recognises code, web addresses, units and a final line without a newline', () => {
  const cases = [
    ['first   line\nconst x = "a   b"','first line\nconst x = "a   b"'],
    ['a   b\u2028https://example.test/a\u200bb','a b\nhttps://example.test/a\u200bb'],
    ['https://example.test/a\u0085текст   дальше','https://example.test/a\nтекст дальше'],
    ['A   B\u0085test\u200b@example.org','A B\ntest\u200b@example.org'],
    ['тест   20\u00a0км','тест 20\u00a0км'],
    ['one   two\n\n\n  three','one two\n\n  three'],
  ]
  for (const [input,expected] of cases) assert.equal(cleanWithCounts(input,deep).text,expected)
})
