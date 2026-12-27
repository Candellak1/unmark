import { useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Sparkles } from 'lucide-react'
import { codeOf, rules, type Rule, type Settings } from './unicode'
import { plural } from './clean'
import { Waiting, useAnalysis } from './useAnalysis'
import type { Answer, Task } from './analysis'
import { corrections, profiles, titles, type Correction, type SmartRule, type Suggestion } from './smart'
import type { Span } from './ranges'
import './smart.css'

const pageSize = 25
const groups = Object.keys(titles) as SmartRule[]
const ids = Object.keys(rules) as Rule[]
type Profile = keyof typeof profiles | 'current' | 'suggested'
type Category = SmartRule | 'all'
const visible = (s: string) => s.replace(/\r?\n|\u0085|\u2028/g, '↵').replace(/\u00ad/g, '‐')
  .replace(/\u2800/g, '⟨BRL⟩').replace(/ /g, '␣').replace(/\t/g, '⇥')

function Example({ text, item }: { text: string, item: Suggestion }) {
  const { start, end, rule, detail, edits } = item
  const raw = text.slice(start, end)
  const next = rule === 'quotes' ? '«' + raw.slice(1,-1) + '»' : edits[0].replacement
  const diff = rule === 'letters' ? [...raw].findIndex((ch,i) => ch !== next[i]) : -1
  const codes = diff < 0 ? '' : codeOf(raw.charCodeAt(diff)) + ' → ' + codeOf(next.charCodeAt(diff))
  const left = text.slice(Math.max(0, start - 22), start).split('\n').at(-1) ?? ''
  const right = text.slice(end, end + 22).split('\n')[0]
  const prefix = rule === 'hyphenation' ? left.match(/\p{L}+$/u)?.[0] ?? '' : ''
  const suffix = rule === 'hyphenation' ? right.match(/^\p{L}+/u)?.[0] ?? '' : ''
  function show(value: string) {
    if (rule === 'accents') return '◌' + value[0] + ' × ' + value.length
    if (rule === 'hyphenation' && !value) return prefix + suffix
    if (diff >= 0) return [...value].map((ch,i) => raw[i] === next[i] ? ch : <b key={i}>{ch}</b>)
    if (rule === 'quotes') return value.length > 40 ? value.slice(0,19) + '…' + value.slice(-19) : value
    const sample = value.length > 24 ? value.slice(0,9) + '…' + value.slice(-9) : value
    return visible(sample) || '∅'
  }
  return <span className="smart-example">
    <span>{detail}{codes && <code>{codes}</code>}</span>
    <span className="smart-pair">
      <bdi>{left}<mark>{show(raw)}</mark>{right}</bdi>
      <ArrowRight/>
      <bdi>{left.slice(0,left.length - prefix.length)}<mark>{show(next)}</mark>{right.slice(suffix.length)}</bdi>
    </span>
  </span>
}

type ReviewProps = {
  source: string, ranges: Span[], options: Settings, approved: Correction[], restored: boolean
  apply: (rules: Settings, edits: Correction[]) => void
}

export function SmartReview(props: ReviewProps) {
  const { source, ranges } = props
  const task = useMemo<Task<'hints'>>(() => ({ kind: 'hints', args: [source, ranges] }), [source, ranges])
  const hints = useAnalysis(task)
  return hints ? <Review {...props} {...hints}/> : <Waiting>Ищу подсказки…</Waiting>
}

function Review({ source, options, approved, restored, apply, items, truncated, advice }: ReviewProps & Answer<'hints'>) {
  const [profile, setProfile] = useState<Profile>('current')
  const [draft, setDraft] = useState(options)
  const [category, select] = useState<Category>('all')
  const [page, setPage] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const [chosen, setChosen] = useState(() => {
    const starts = new Set(approved.map(edit => edit.start))
    return new Set(items.filter(item => starts.has(item.start)))
  })
  const counts = useMemo(() => {
    const total = new Map<Category, number>([['all', items.length]])
    for (const { rule } of items) total.set(rule, (total.get(rule) ?? 0) + 1)
    return total
  }, [items])
  const filtered = useMemo(() => category === 'all' ? items : items.filter(i => i.rule === category), [category, items])
  const pages = Math.ceil(filtered.length / pageSize)
  const shown = filtered.slice(page * pageSize, (page + 1) * pageSize)
  const marked = shown.every(i => chosen.has(i))
  function toggle(targets: Suggestion[], enable: boolean) {
    const next = new Set(chosen)
    for (const item of targets) enable ? next.add(item) : next.delete(item)
    setChosen(next)
  }
  function changePage(n: number) {
    setPage(n)
    list.current?.scrollTo(0,0)
    if (window.matchMedia('(max-width:720px)').matches) {
      list.current?.previousElementSibling?.scrollIntoView({ block: 'nearest' })
    }
  }
  function filter(key: Category) {
    select(key)
    changePage(0)
  }
  function choose(key: Profile) {
    setProfile(key)
    setDraft(key === 'current' ? options : key === 'suggested' ? advice.settings : profiles[key][2])
    const focus = key === 'pdf' ? groups.find(k => ['hyphenation','wrap','paragraphs'].includes(k) && counts.has(k)) : undefined
    filter(focus ?? 'all')
  }
  const found = ids.filter(k => advice.counts[k])
  const suggested = found.filter(k => !draft[k] && advice.settings[k])
  const basic = found.reduce((sum,k) => sum + (draft[k] ? advice.counts[k]! : 0), 0)
  const categories: Category[] = ['all', ...groups.filter(k => counts.has(k))]
  const name = (k: Category) => k === 'all' ? 'Все подсказки' : titles[k]
  const enabled = Object.values(draft).some(Boolean)
  const description = profile === 'current' ? 'Проверь подсказки и отметь нужные. Исходник останется без изменений.'
    : profile === 'suggested' ? 'Подобрали правила по найденным символам. Проверь спорные места вручную.' : profiles[profile][1]
  return <div className="smart">
    <div className="smart-scroll">
      <div className="smart-profile">
        <select aria-label="Профиль очистки" value={profile} onChange={e => choose(e.target.value as Profile)}>
          <option value="current">Текущий режим</option>
          <option value="suggested">По тексту</option>
          <optgroup label="Источник текста">
            {Object.entries(profiles).map(([id,[label]]) => <option key={id} value={id}>{label}</option>)}
          </optgroup>
        </select>
        <p>{description}</p>
      </div>
      {!!found.length && <details className="smart-basic">
        <summary><ChevronDown/>Обычная очистка · {plural(basic, ['находка','находки','находок'])}</summary>
        {found.map(k => <label key={k}>
          <input type="checkbox" checked={draft[k]} onChange={e => setDraft({ ...draft, [k]: e.target.checked })}/>
          <span>{rules[k][0]} · {advice.counts[k]}<small>{rules[k][1]}</small></span>
        </label>)}
      </details>}
      {!!suggested.length && <div className="smart-advice"><Sparkles/>
        <span>Стоит включить {suggested.map(k => '«' + rules[k][0] + '»').join(', ')}</span>
        <button onClick={() => setDraft({ ...draft, ...Object.fromEntries(suggested.map(k => [k,true])) })}>Включить</button>
      </div>}
      {items.length ? <div className="smart-grid">
        <div className="smart-groups" role="group" aria-label="Тип подсказки">
          {categories.map(k => <button key={k} aria-pressed={category === k} onClick={() => filter(k)}>
            {name(k)} <span>{counts.get(k)}</span>
          </button>)}
        </div>
        <div className="smart-review">
          <div className="smart-tools">
            <select aria-label="Тип подсказки" value={category} onChange={e => filter(e.target.value as Category)}>
              {categories.map(k => <option key={k} value={k}>{name(k)} · {counts.get(k)}</option>)}
            </select>
            <span>{name(category)} · {filtered.length}</span>
            <button onClick={() => toggle(shown, !marked)}>{marked ? 'Снять выбор' : pages > 1 ? 'Выбрать страницу' : 'Выбрать все'}</button>
          </div>
          <div className="smart-list" ref={list}>
            {shown.map(item => <label key={item.start}>
              <input type="checkbox" checked={chosen.has(item)} onChange={e => toggle([item],e.target.checked)}/>
              <Example text={source} item={item}/>
            </label>)}
          </div>
          {pages > 1 && <div className="smart-pages">
            <button className="icon" aria-label="Предыдущая страница" disabled={!page} onClick={() => changePage(page-1)}><ChevronLeft/></button>
            {page + 1} из {pages}
            <button className="icon" aria-label="Следующая страница" disabled={page === pages-1} onClick={() => changePage(page+1)}><ChevronRight/></button>
          </div>}
        </div>
      </div> : <div className="smart-empty"><CircleCheck/>Мест для ручной правки не найдено</div>}
      {truncated && <p>Показаны первые {items.length} подсказок. Для полной проверки раздели текст на части.</p>}
    </div>
    {restored && <p className="smart-reset">Новая очистка сбросит отмены из сравнения. Вернуть их можно через историю.</p>}
    {!enabled && <p className="smart-reset" role="status">Включи хотя бы одно правило обычной очистки.</p>}
    <div className="smart-bottom">
      <span aria-live="polite">Выбрано {chosen.size} из {items.length}</span>
      <button className="primary" disabled={!enabled}
        onClick={() => apply(draft, corrections([...chosen]))}><Check/>Применить и очистить</button>
    </div>
  </div>
}
