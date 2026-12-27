import { useState } from 'react'
import { Bookmark, Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { canonical, sameRules, type Preset } from './editor'
import type { Settings } from './clean'

export function Presets({ draft, update, items, save, persistent, editing }: {
  draft: Settings, update: (next: Settings) => void, items: Preset[],
  save: (items: Preset[]) => void, persistent: boolean, editing: (pending: boolean) => void
}) {
  const [picked, pick] = useState(items.find(p => sameRules(p.settings, draft))?.name ?? '')
  const [action, setPending] = useState<'new' | 'rename' | 'delete' | null>(null)
  function setAction(next: typeof action) {
    setPending(next)
    editing(next !== null)
  }
  const [name, setName] = useState('')
  const [message, tell] = useState('')
  const item = items.find(p => p.name === picked)
  const changed = item && !sameRules(item.settings, draft)
  const valid = Object.values(draft).some(Boolean)
  const conflict = items.some(p => canonical(p.name) === canonical(name) && !(action === 'rename' && p === item))
  function confirm() {
    if (action === 'delete') {
      save(items.filter(p => p !== item))
      pick('')
      tell('Набор удалён')
    } else {
      if (!name.trim() || conflict) return
      const next = { name: name.trim(), settings: action === 'rename' && item ? item.settings : draft }
      save(action === 'new' ? [...items, next] : items.map(p => p === item ? next : p))
      pick(next.name)
      tell(action === 'new' ? 'Набор сохранён' : 'Название изменено')
    }
    setAction(null)
  }
  return <section className="saved-rules" aria-label="Мои наборы">
    {!action ? <div className="preset-line">
      <Bookmark/>
      {items.length ? <select aria-label="Мои наборы" value={picked} onChange={event => {
        const selected = items.find(p => p.name === event.target.value)
        if (selected) { pick(selected.name); update(selected.settings); tell('') }
      }}>
        <option value="" disabled>Мои наборы</option>
        {items.map(p => <option value={p.name} key={p.name}>{p.name}</option>)}
      </select> : <strong>Мои наборы</strong>}
      {item && <>
        <button className="icon" title="Переименовать" aria-label="Переименовать набор" onClick={() => { setName(picked); setAction('rename') }}><Pencil/></button>
        <button className="icon" title="Удалить" aria-label="Удалить набор" onClick={() => setAction('delete')}><Trash2/></button>
      </>}
      <button className="short" disabled={!valid} aria-label="Сохранить новый набор" title="Сохранить новый набор"
        onClick={() => { setName(''); setAction('new') }}><Plus/><span>Новый набор</span></button>
    </div> : <div className="preset-line">
      {action === 'delete' ? <strong>Удалить «{picked}»?</strong> :
        <input autoFocus aria-label="Название набора" placeholder="Название набора" value={name} maxLength={40}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && (valid || action === 'rename')) { e.preventDefault(); confirm() } }}/>}
      <button className="short" disabled={action !== 'delete' && (!name.trim() || conflict || (action === 'new' && !valid))}
        onClick={confirm}><Check/>{action === 'delete' ? 'Удалить' : 'Сохранить'}</button>
      <button className="icon" aria-label="Отменить действие" onClick={() => setAction(null)}><X/></button>
    </div>}
    {!action && changed && <div className="preset-dirty">
      <button onClick={() => { update(item.settings); tell('') }}>Сбросить правки</button>
      <button disabled={!valid} aria-label="Обновить правила набора"
        onClick={() => { save(items.map(p => p === item ? { ...p, settings: draft } : p)); tell('Правила обновлены') }}>Обновить набор</button>
    </div>}
    <p role="status">{!persistent ? 'Хранилище недоступно. Настройки действуют до перезагрузки.' :
      action === 'delete' ? 'Текущие правила очистки сохранятся.' :
      action && conflict ? 'Это название уже занято.' :
      action ? 'Название и правила сохранятся в этом браузере.' :
      changed ? 'В наборе пока сохранены прежние правила.' :
      message || 'Выбери правила и сохрани их для следующей очистки.'}</p>
  </section>
}
