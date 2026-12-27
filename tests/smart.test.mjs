import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanWithCounts, deep, gentle } from '../src/clean.ts'
import { inspect } from '../src/unicode.ts'
import { corrections, maxSuggestions, profiles, recommend, suggest } from '../src/smart.ts'
import { compare, review, toggleReview } from '../src/comparison.ts'
import { buildReport, formatReport } from '../src/analytics.ts'
import { historyReducer, initialHistory, preferences } from '../src/editor.ts'

const accept = (s, ranges = []) => corrections(suggest(s,ranges).items)
const result = (s, ranges = []) => compare(s, deep, ranges, accept(s,ranges))

test('only approved lookalikes in unambiguous alphabets change', () => {
  const s = 'молoко рaypal cоde Тeст aа абcd абвz foo_молoко #123'
  assert.equal(cleanWithCounts(s, deep).text,s)
  assert.equal(result(s).text,'молоко paypal code Тест aа абcd абвz foo_молoко #123')
  const [first] = suggest(s).items
  assert.equal(compare(s,deep,[],first.edits).text,s.replace('молoко','молоко'))
})

test('quote pairs stay together while interior decisions remain independent', () => {
  const s = '"молoко" - "чай..."'
  const edits = accept(s)
  const base = compare(s,deep,[],edits)
  assert.equal(base.text,'«молоко» — «чай…»')
  const undo = toggleReview(base, edits, new Set(), 0)
  assert.equal(review(s,base,[],undo).text,'"молоко" — «чай…»')
  assert.equal(toggleReview(base,edits,undo,2).size,0)
  assert.equal(review(s,base,[],toggleReview(base,edits,undo,1)).text,'"молoко" — «чай…»')
})

test('PDF joins ordinary, soft and Unicode hyphens, wrapped lines and paragraphs', () => {
  for (const hyphen of ['-', '\u2010', '\u00ad']) {
    const s = 'Прочитай предло' + hyphen + '\r\nжение и продолжи\r\nчитать дальше.\r\nНовый абзац.'
    const base = result(s)
    assert.equal(base.text,'Прочитай предложение и продолжи читать дальше.\r\n\r\nНовый абзац.')
    assert.deepEqual(base.byRule,{hyphenation:1,wrap:1,paragraphs:1})
    assert.equal(base.followUps,0)
    assert.equal(base.initial,inspect(s).length)
  }
  assert.equal(result('Это начало\u2028предложения').text,'Это начало предложения')
})

test('no joining across lists, tables, blank lines, indentation and code', () => {
  for (const s of ['Это текст\n\nдальше','Это текст\u2029\nдальше','Это текст\f\nдальше','- первый пункт\nвторой','два слова\n  отступ','две строки\n• пункт','1. новый пункт\nслова','строка | таблицы\nслова','он писал\nconst text = 1','~~~txt\nпро-\nверка\n~~~']) {
    assert.deepEqual(accept(s),[],s)
  }
})

test('protected contexts, selections and emoji are preserved and remapped', () => {
  for (const s of ['\u0060"молoко" - слово...\u0060', '$молoко - текст...$', 'https://x.ru/молoко...','молoко@example.org', 'www.test.org/молoко','👩🏽‍💻 ✈️ 🏴\u{E0067}\u{E007F}', '10 - 15, 3.14, 1...4', '⠗⠀⠊']) {
    assert.deepEqual(accept(s),[],s)
  }
  const s = '🌱 Да...  "молoко" - верно...'
  const start = s.indexOf('мол')
  const locks = [{start,end:start+6}]
  const base = result(s,locks)
  assert.equal(base.text,'🌱 Да… "молoко" — верно…')
  assert.equal(base.text.slice(base.ranges[0].start,base.ranges[0].end),'молoко')
  assert.equal(review(s,base,locks,new Set([0])).text,'🌱 Да... "молoко" — верно…')
})

test('typography ignores numbers, versions and domain dots', () => {
  const s = 'Привет ,мир!Как дела ? Всё -- хорошо... 3.14, a.ru 2.0.5'
  assert.equal(result(s).text,'Привет, мир! Как дела? Всё — хорошо… 3.14, a.ru 2.0.5')
  assert.equal(result('“Чай” и „кофе“').text,'«Чай» и «кофе»')
})

test('Unicode checks preserve manual-only symbols until explicitly selected', () => {
  const s = 'мо\u0301\u0301ре⠀здесь \uFFF9一\uFFFAいち\uFFFB \uFFA0'
  assert.deepEqual(inspect(s).map(i=>i.tag),['ACC','BRL','IAA','IAS','IAT','HWHF'])
  assert.equal(cleanWithCounts(s,deep).text,s)
  assert.equal(result(s).text,'мо\u0301ре здесь \uFFF9一\uFFFAいち\uFFFB \uFFA0')
})

test('recommended settings use unlocked findings, omit manual rules and keep profiles distinct', () => {
  const advice = recommend('а\u00a0б 10\u00a0кг \u0001\u2060 \u0060x\ty\u0060!',[])
  assert.deepEqual(advice.counts,{special:1,controls:1,join:1})
  assert.deepEqual(advice.settings,{...gentle,special:true})
  const signatures = new Set(Object.values(profiles).map(([, ,settings])=>JSON.stringify(settings)))
  assert.equal(signatures.size,5)
  assert.deepEqual(recommend('a\u00a0b',[{start:0,end:3}]).counts,{})
})

test('report totals, privacy, history and invalidation on source or protection changes', () => {
  const source = 'Паcпорт   мой...'
  const approved = accept(source)
  const base = compare(source,deep,[],approved)
  const report = buildReport(source,base,deep,'deep')
  assert.equal(report.changes,3)
  assert.equal(report.rules.reduce((sum,row)=>sum+row.count,0),3)
  for(const kind of ['txt','json']) assert.doesNotMatch(formatReport(report,kind),/Паcпорт|Паспорт|мой/)
  const state = preferences({approved,source})
  assert(!('approved' in state))
  let h=initialHistory(state)
  h=historyReducer(h,{type:'change',kind:'edit',patch:{source}})
  h=historyReducer(h,{type:'change',kind:'run',patch:{approved,done:true}})
  for(const patch of [{source:'другой'},{mode:'deep'},{locks:[{start:1,end:3}]}]){
    h=historyReducer(h,{type:'change',kind:'edit',patch})
    assert.deepEqual(h.current.approved,[])
    h=historyReducer(h,{type:'undo'})
    assert.deepEqual(h.current.approved,approved)
  }
})

test('many suggestions have a visible bound and deterministic order', () => {
  const {items,truncated}=suggest('да... '.repeat(maxSuggestions+10))
  assert(truncated)
  assert.equal(items.length,maxSuggestions)
  assert(items.every((item,i)=>i===0||item.start>=items[i-1].end))
})

test('mixed smart and normal multi-pass edits round-trip with correct counts', () => {
  const parts=['молoко','...', '  ', 'сло-\nво','\n',' - ','тест ,тест','\u200b','\t','\u00ad','\u2028','"да"','  \n','👨‍👧','мир⠀тут']
  let seed=127
  const next=n=>(seed=Math.imul(seed,1664525)+1013904223>>>0)%n
  for(let i=0;i<250;i++) {
    const s=Array.from({length:28},()=>parts[next(parts.length)]).join('')
    const approved=accept(s)
    const base=compare(s,deep,[],approved)
    assert.equal(base.text,cleanWithCounts(s,deep,undefined,[],approved).text)
    assert.equal(review(s,base,[],new Set(base.edits.keys())).text,s)
    const out=review(s,base,[],new Set([...base.edits.keys()].filter(()=>next(3)===0)))
    let left=0,right=0
    for(const edit of out.edits) {
      assert(edit.start>=left && edit.from>=right)
      assert.equal(s.slice(left,edit.start),out.text.slice(right,edit.from))
      left=edit.end
      right=edit.to
    }
    assert.equal(s.slice(left),out.text.slice(right))
    assert.equal(out.changes,Object.values(out.byRule).reduce((a,b)=>a+b,0))
  }
})
