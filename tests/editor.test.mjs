import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanWithCounts, deep, gentle } from '../src/clean.ts'
import { compare, review } from '../src/comparison.ts'
import { buildReport, formatReport } from '../src/analytics.ts'
import { protect, reanchor } from '../src/ranges.ts'
import { preferences, initialHistory, historyReducer } from '../src/editor.ts'

test('partial protection covers a whole whitespace match across subsequent passes', () => {
  const source = 'A\u200b  B \u200b C   D\u00ad'
  const first = source.indexOf(' B')
  const last = source.indexOf(' C')
  const locks = [{ start:first, end:first+1 }, {start:last,end:last+1}]
  const run = cleanWithCounts(source, deep, undefined, locks)
  assert.equal(run.text, 'A  B  C D')
  assert.deepEqual(run.ranges,[{start:2,end:3},{start:5,end:6}])
  assert.equal(run.changes, 4)
  assert.deepEqual(compare(source,deep,locks).ranges,run.ranges)
  const report = buildReport(source,run,deep,'deep')
  assert.equal(report.remaining[0].reason,'protected')
  assert.equal(report.remaining[0].count,2)
})
test('grapheme boundaries, overlapping ranges and independent neighbours', () => {
  const text = '👩🏽‍💻е́abc'
  let spans = protect(text, [], 1, 2)
  assert.equal(text.slice(0,spans[0].end),'👩🏽‍💻')
  spans = protect(text,spans,7,8)
  assert.deepEqual(spans,[{start:0,end:7},{start:7,end:9}])
  spans = protect(text,spans,3,10)
  assert.deepEqual(spans,[{start:0,end:10}])
  assert.equal(protect(text,spans,0,9),spans)
})
test('editing before, inside, next to and across a protected selection', () => {
  const span = [{start:1,end:4}]
  assert.deepEqual(reanchor(span,'a   b','a    b',2),[{start:2,end:5}])
  assert.deepEqual(reanchor(span,'a   b','a    b',5),span)
  assert.deepEqual(reanchor(span,'a   b','a    b',3),[{start:1,end:5}])
  assert.deepEqual(reanchor(span,'a   b','a  b',2),[{start:1,end:3}])
  assert.deepEqual(reanchor(span,'a   b','aXYZb',4),[])
  assert.deepEqual(reanchor(span,'a   b','Y b',1),[{start:1,end:2}])
  assert.deepEqual(reanchor(span,'a   b','a Y',3),[{start:1,end:2}])
})
test('restoring one of several identical edits shifts later output positions without touching source', () => {
  const source = 'в   дом   в   дом'
  const locks = [{start:10,end:15}]
  const base = compare(source,gentle,locks)
  const changed = review(source,base,locks,new Set([1]))
  assert.equal(changed.text,'в дом   в   дом')
  assert.equal(changed.changes,1)
  assert.equal(changed.byRule.spaces,1)
  assert.equal(base.byRule.spaces,2)
  assert.equal(changed.edits[1].restored,true)
  assert.equal(changed.text.slice(changed.ranges[1].start,changed.ranges[1].end),source.slice(10,15))
  assert.equal(review(source,base,locks,new Set()),base)
})
test('restoring compound edits updates follow-ups, counts and line numbers in both directions', () => {
  const source = 'до \u200b после\u2029далее\u00ad!'
  const base = compare(source,deep)
  const partial = review(source,base,[],new Set([0,1]))
  assert.equal(partial.text,source.replace('\u00ad',''))
  assert.equal(partial.followUps,0)
  assert.equal(partial.removed,1)
  assert.equal(partial.changes,1)
  assert.equal(partial.edits[2].resultLine,2)
  const full = review(source,base,[],new Set([0,1,2]))
  assert.equal(full.text,source)
  assert.equal(full.changes,0)
  const report = buildReport(source,full,deep,'deep')
  assert(report.rules.every(r => !r.count))
  assert(report.remaining.every(item => item.reason === 'restored'))
  for (const format of ['txt','json']) {
    const data = formatReport(report,format)
    assert.match(data, format === 'txt' ? /Правка отменена/ : /"reason": "restored"/)
    assert.doesNotMatch(data,/далее|после/)
  }
})
test('randomized protected text and selective reversal round trips', () => {
  const tokens = ['a','И','  ','\u00ad','\t','\n','\u2029','\u200b','\u00a0',' ', '👨‍👧']
  let seed = 6206
  const next = size => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) % size
  for (let i=0;i<350;i++) {
    const source = Array.from({length:64},()=>tokens[next(tokens.length)]).join('')
    const locks = protect(source,[],next(18),20+next(16))
    const base = compare(source,deep,locks)
    const all = base.edits.map((_,idx)=>idx)
    assert.equal(review(source,base,locks,new Set(all)).text,source)
    const part = review(source,base,locks,new Set(all.filter(()=>next(3)===0)))
    let left = 0, right = 0
    for (const e of part.edits) {
      assert.equal(source.slice(left,e.start), part.text.slice(right,e.from))
      assert.equal(source.slice(e.start,e.end) === part.text.slice(e.from,e.to),e.restored)
      left = e.end
      right = e.to
    }
    assert.equal(source.slice(left),part.text.slice(right))
    assert.equal(part.changes,Object.values(part.byRule).reduce((a,b)=>a+b,0))
    const locked = part.ranges.find(x=>!x.restored)
    assert.equal(part.text.slice(locked.start,locked.end),source.slice(locks[0].start,locks[0].end))
  }
})
test('only allowlisted preferences survive serialization, invalid presets and duplicates are ignored', () => {
  const settings = { ...deep, text:'secret' }
  const valid = { name:'  Рабочий ', settings, source:'secret' }
  const result = preferences({ mode:'custom',auto:true,custom:settings,presets:[valid,{...valid,name:'рабочий'},null,{}, {name:'',settings}],source:'secret' })
  assert.deepEqual(result,{mode:'custom',auto:true,custom:deep,presets:[{name:'Рабочий',settings:deep}]})
  assert.deepEqual(preferences({mode:'custom',custom:{},auto:'true'}),preferences(null))
})
test('history groups typing, restores protected text and invalidates redo after a new change', () => {
  let h = initialHistory(preferences(null))
  for (let i=1;i<=4;i++) h=historyReducer(h,{type:'change',kind:'edit',patch:{source:'abcd'.slice(0,i)},typing:{type:'insertText',caret:i,at:i*20}})
  assert.equal(h.past.length,1)
  h=historyReducer(h,{type:'change',kind:'protect',patch:{locks:[{start:1,end:3}]}})
  h=historyReducer(h,{type:'change',kind:'review',patch:{kept:new Set([1])}})
  h=historyReducer(h,{type:'change',kind:'edit',patch:{source:'',locks:[]}})
  assert.equal(h.current.kept.size,0)
  h=historyReducer(h,{type:'undo'})
  assert.equal(h.current.source,'abcd')
  assert.equal(h.current.kept.size,1)
  assert.equal(h.current.locks.length,1)
  h=historyReducer(h,{type:'redo'})
  assert.equal(h.current.source,'')
  h=historyReducer(h,{type:'undo'})
  h=historyReducer(h,{type:'change',kind:'options',patch:{mode:'deep'}})
  assert.equal(h.current.kept.size,0)
  assert.equal(h.future.length,0)
  for(let i=0;i<150;i++) h=historyReducer(h,{type:'change',kind:'edit',patch:{source:'test'+i}})
  assert.equal(h.past.length,80)
})
