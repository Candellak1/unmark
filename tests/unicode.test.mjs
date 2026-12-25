import test from 'node:test'
import assert from 'node:assert/strict'
import { clean, gentle, deep } from '../src/clean.ts'
import { inspect, rules } from '../src/unicode.ts'

const all = Object.fromEntries(Object.keys(rules).map(k => [k,true]))
const keep = value => assert.deepEqual(clean(value, all), {text:value,changes:0})

test('finding offsets index the original UTF-16 string, including astral characters', () => {
  const value = '🙂а\u200bб\u200b🙂\u{E0100}'
  const items = inspect(value)
  assert.deepEqual(items.map(i => [i.start, i.end, i.code]), [
    [3,4,'U+200B'], [5,6,'U+200B'], [8,10,'U+E0100'],
  ])
  assert.equal(items[2].tag, 'VS17')
  assert.equal(clean(value, gentle).text, '🙂аб🙂\u{E0100}')
})
test('unusual spaces follow the selected rule and do not break units', () => {
  const chars = ['\u00a0','\u1680','\u2000','\u2001','\u2002','\u2003','\u2004','\u2005','\u2006','\u2007','\u2008','\u2009','\u200a','\u202f','\u205f','\u3000']
  for (const space of chars) {
    const value = 'a' + space + 'b'
    assert.equal(clean(value, gentle).text, value)
    assert.equal(clean(value, deep).text, 'a b')
    assert.equal(inspect(value)[0].rule, 'special')
  }
  keep('10\u00a0км 1\u202f000\u2009₽ 50\u00A0% 20\u00A0°C')
})
test('custom rules remain independent', () => {
  const value = 'а\u200bб\u00adв\u2060г\u0000д'
  assert.equal(clean(value, {...gentle, hyphens:false}).text,'аб\u00adв\u2060г\u0000д')
  assert.equal(clean(value, {...deep, controls:true}).text,'абв\u2060гд')
  assert.equal(clean(value, all).text,'абвгд')
  assert.equal(clean(value, Object.fromEntries(Object.keys(all).map(k => [k,false]))).text,value)
})
test('ASCII controls and C1 are optional while form feed and ESC are preserved', () => {
  const value = 'A\u0007B\u0090C\u001b[0m\fD'
  assert.equal(clean(value, deep).text,value)
  assert.equal(clean(value, all).text,'ABC\u001b[0m\fD')
  assert.deepEqual(inspect(value).map(i=>i.tag), ['CTRL','CTRL','ESC','FF'])
})
test('NEL, line and paragraph separators preserve distinction', () => {
  const value='one\u0085two\u2028three\u2029four'
  assert.equal(clean(value,gentle).text,value)
  assert.equal(clean(value,deep).text,'one\ntwo\nthree\n\nfour')
})
test('mixed Cyrillic and Latin are highlighted only within a word', () => {
  const value='Привет Latin молoко и рaypal'
  const items=inspect(value)
  assert.deepEqual(items.map(i=>value.slice(i.start,i.end)),['молoко','рaypal'])
  assert(items.every(i=>i.locked))
  keep(value)
})
test('malformed surrogate sequences and replacement characters are review-only', () => {
  const value='\uD800a\uDC00\uFFFD😀'
  assert.deepEqual(inspect(value).map(i=>i.code),['U+D800','U+DC00','U+FFFD'])
  keep(value)
})
test('all bidi controls remain intact inside mixed-direction prose', () => {
  const value='مرحبا\u061c \u200fשלום\u200e \u202aA\u202c\u202bB\u202c\u202dC\u202eD\u2066E\u2067F\u2068G\u2069'
  assert(inspect(value).every(i=>i.locked))
  assert.equal(inspect(value).length,13)
  keep(value)
})
test('emoji modifiers, flags, variation selectors, invisible operators and combining marks survive', () => {
  const value='1️⃣ 👨‍👩‍👧‍👦 👩🏽‍💻 ✈️ 🏴\u{E0067}\u{E0062}\u{E007F} 🇷🇺 е\u0308 a\u034f\u0301 f\u2061x a\u2062b'
  keep(value)
  const tags=inspect(value).map(i=>i.tag)
  assert.equal(tags.filter(t=>t==='TAG').length,3)
  assert.equal(tags.filter(t=>t==='ZWJ').length,4)
  assert.equal(tags.filter(t=>t==='MATH').length,2)
})
test('Thai, Khmer, Han and Persian text keeps word boundaries and joining behavior', () => {
  keep('ภาษา\u200bไทย 你\u200b好 ភា\u200bសា می\u200cخواهم')
  assert.equal(clean('Добро\u200bе утро',deep).text,'Доброе утро')
})
test('same invisible code is protected in addresses but editable in prose', () => {
  const value='а\u200bб https://example.org/a\u200bb?x=3 user\u200bname@example.com www.site.test/ю\u00adя'
  assert.deepEqual(inspect(value).map(i=>i.locked),['','Адрес','Адрес','Адрес'])
  assert.equal(clean(value,all).text,value.replace('\u200b',''))
})
test('preserves Markdown code, math, recognised source lines and tables', () => {
  const code = [
    '`a  =  2\u200B`', '```py\r\n\tval = "a  b"  \r\n\r\n\r\nprint(val)\r\n```',
    '~~~\nстрока   внутри\n~~~', 'const s = "hello   there";', 'x  =  a + b', 'a + $x  +  y$',
    '\\(x  + y\\)', '\\[x\u2060\t+ y\\]', '$$\nx  +  y\n$$', '|  a  |  b  |', 'a\tb\tc',
  ]
  for (const value of code) keep(value)
  assert.equal(clean('до  `a  b`  после', all).text, 'до `a  b` после')
})
test('long scans produce distinct ordered ranges and no stale matches', () => {
  const value='😀а\u200bб '.repeat(4000).trimEnd()
  const items=inspect(value)
  assert.equal(items.length,4000)
  assert(items.every((i,n)=>i.end>i.start && (!n || items[n-1].end<=i.start)))
  assert.deepEqual(inspect(clean(value,deep).text),[])
})
test('a missing direction terminator is reported separately for each paragraph', () => {
  const value = '\u2066abc\u2069 \u202btext\u202c\n\u2067שלום\nabc\u2069'
  const items = inspect(value)
  assert.deepEqual(items.filter(i=>i.name.startsWith('Непарный')).map(i=>i.tag), ['RLI','PDI'])
  keep(value)
})
test('normalisation settles in one run across interacting whitespace rules', () => {
  const input='x\t \u00ad\u2028 \u200b\n\u2029\u2029  y \t \n'
  for (const preset of [gentle,deep,all]) {
    const first = clean(input,preset).text
    assert.deepEqual(clean(first,preset),{text:first,changes:0})
  }
})
test('a domain with path and no scheme still protects its path', () => {
  keep('example.org/a\u200bb')
})
