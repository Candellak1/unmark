import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { gentle, deep, rules, type Settings } from './clean'

export function Dialog({ title, children, close }: {
  title: string, children: ReactNode, close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog ref={ref} aria-labelledby="modal-heading" onCancel={close}
    onClick={e => { if (e.target === e.currentTarget) close() }}>
    <article>
      <header><h2 id="modal-heading">{title}</h2>
        <button className="icon" aria-label="Закрыть" onClick={close}><X /></button>
      </header>
      {children}
    </article>
  </dialog>
}

export function Guide() {
  return <div className="guide">
    <p>Вставь текст в поле «Исходный текст» или загрузи пример. Выбери режим и нажми «Очистить текст». Исходник останется на месте.</p>
    <h3>Бережная очистка</h3>
    <p>Убирает пробелы нулевой ширины, BOM, мягкие переносы, повторные пробелы между словами и пробелы в конце строк.</p>
    <h3>Глубокая очистка</h3>
    <p>Дополнительно заменяет особые пробелы и табуляцию обычными пробелами и сокращает серии пустых строк. Проверь отступы, если работаешь с кодом или таблицами.</p>
    <h3>Свой режим</h3>
    <p>Можно выбрать отдельные правила. Автоочистка обновляет результат при каждом изменении текста или режима.</p>
    <h3>Конфиденциальность</h3>
    <p>Текст обрабатывается в этой вкладке. Приложение сохраняет только тему и настройку анимаций. Очистка символов не определяет авторство и не удаляет статистические метки ИИ.</p>
  </div>
}

export function Filters({ draft, update, apply }: {
  draft: Settings, update: (next: Settings) => void, apply: () => void
}) {
  return <>
    <div className="presets">
      <button onClick={() => update(gentle)}>Как в бережном</button>
      <button onClick={() => update(deep)}>Выбрать всё</button>
    </div>
    {(Object.keys(rules) as (keyof Settings)[]).map(key =>
      <label className="rule" key={key}>
        <span>{rules[key][0]}<small>{rules[key][1]}</small></span>
        <input type="checkbox" checked={draft[key]} onChange={e => update({ ...draft, [key]: e.target.checked })}/>
      </label>)}
    <button className="primary" onClick={apply} disabled={!Object.values(draft).some(Boolean)}>Применить настройки</button>
  </>
}
