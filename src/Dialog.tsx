import { version } from '../package.json'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { CirclePause, Waves, Sparkles, X } from 'lucide-react'
import type { Quality } from './motion'
import { gentle, deep, rules, type Settings } from './clean'

export function Dialog({ title, children, close, origin }: {
  title: string, children: ReactNode, close: () => void, origin: DOMRect | null
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const closing = useRef(false)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const editor = dialog.querySelector('textarea')
    editor?.focus({ preventScroll: true })
    if (origin && editor) {
      const r = dialog.getBoundingClientRect()
      const x = origin.left + origin.width / 2 - r.left - r.width / 2
      const y = origin.top + origin.height / 2 - r.top - r.height / 2
      dialog.style.setProperty('--from', `translate(${x}px,${y}px) scale(${origin.width/r.width},${origin.height/r.height})`)
    }
    return () => dialog.close()
  }, [])
  function dismiss() {
    const el = ref.current!
    if (!origin || !el.style.getPropertyValue('--from')) return close()
    if (closing.current) return
    closing.current = true
    const animation = el.animate([{ transform: 'none' }, {
      transform: el.style.getPropertyValue('--from'), opacity: .2,
    }], { duration: 185, easing: 'ease-in' })
    animation.onfinish = close
    animation.oncancel = close
  }
  return <dialog ref={ref} aria-labelledby="modal-heading" onCancel={e => { e.preventDefault(); dismiss() }}
    onSubmit={e => { e.preventDefault(); dismiss() }}
    onClick={e => { if (e.target === e.currentTarget) dismiss() }}>
    <article>
      <header><h2 id="modal-heading">{title}</h2>
        <button className="icon" aria-label="Закрыть" onClick={dismiss}><X /></button>
      </header>
      {children}
    </article>
  </dialog>
}

export function Guide() {
  return <div className="guide">
    <div className="guide-version">
      <span>unmark {version}</span>
      {import.meta.env.MODE === 'production' &&
        <a href="./unmark.html" download="unmark.html">Скачать офлайн-версию</a>}
      {import.meta.env.MODE === 'offline' && <span>Офлайн-версия</span>}
    </div>
    <p>Вставь текст в поле «Исходный текст» или загрузи пример. Выбери режим и нажми «Очистить текст». Исходник останется на месте.</p>
    <h3>Умная очистка</h3>
    <p>Открой «Подсказки» под исходным текстом. Выбери «По тексту» для подбора правил или укажи источник. Профиль PDF рассчитан на вставленный текст. Нажми «Обычная очистка», чтобы проверить найденные символы и настройки.</p>
    <p>Отметь нужные правки и нажми «Применить и очистить». Символы ␣ и ↵ показывают пробел и перенос, ∅ — удаление. Одинаковые на вид буквы можно различить по кодам. Проверяй дефисы и границы абзацев по оригиналу.</p>
    <p>Новые правила сохранятся в своём режиме. Выбранные подсказки относятся только к текущему исходнику. Изменение текста, режима или защиты сбросит их. Отменить действие можно стрелкой под текстом.</p>
    <h3>Большие тексты</h3>
    <p>Пока идёт фоновая очистка, можно продолжать ввод. Копирование и скачивание станут доступны после обработки последней версии текста. Длинные участки без меток в сравнении и проверке символов сокращены знаком […]. В редакторе и выгрузке они остаются целиком.</p>
    <h3>Очистка файлов</h3>
    <p>Открой «Файлы» или перетащи документы на страницу. Выбери режим и запусти очистку. Сохранённые наборы из «Своего режима» доступны в списке режимов очистки файлов. Стрелка рядом с именем покажет начало результата. Скачай отдельный файл или все готовые копии в ZIP. Исходные файлы останутся на месте.</p>
    <p>Смена режима в окне файлов сбрасывает результаты очереди. Закрытие окна сохраняет список до перезагрузки вкладки. «Убрать все» освобождает очередь. Текст Markdown, открытый отдельно в редакторе, обрабатывается как обычный текст.</p>
    <h3>Импорт PDF</h3>
    <p>В «Файлах» добавь PDF. Оставь поле «Страницы» пустым для всего документа или введи номера, например 1–3, 5. После очистки раскрой предпросмотр, чтобы сверить исходник с результатом по страницам. Скачай TXT или открой извлечённый исходник в редакторе для проверки переносов через «Подсказки».</p>
    <p>Страницы без текста пропускаются. Порядок текста в колонках и таблицах может отличаться от оригинала. Изображения и оформление не переносятся. PDF с паролем или запретом копирования не обрабатываются.</p>
    <h3>Проверка символов</h3>
    <p>Нажми на глаз внизу поля. Зелёные метки обозначают включённые правила, жёлтые — действия по выбору, красные — фрагменты для ручной проверки. Знаки направления письма и части эмодзи могут быть нужны. В результате доступен только просмотр.</p>
    <h3>Бережная очистка</h3>
    <p>Убирает пробелы нулевой ширины, BOM, мягкие переносы, повторные пробелы между словами и пробелы в конце строк.</p>
    <h3>Глубокая очистка</h3>
    <p>Дополнительно заменяет особые пробелы и табуляцию обычными пробелами и сокращает серии пустых строк. Преобразует разделители строк и абзацев Unicode в обычные переносы. Проверь отступы, если работаешь с кодом или таблицами.</p>
    <h3>Свой режим</h3>
    <p>Распознанные ссылки, код, формулы и отступы защищены во всех режимах. Распознавание не всегда точно. Можно выбрать отдельные правила. Автоочистка обновляет результат при каждом изменении текста или режима.</p>
    <p>В «Моих наборах» можно сохранить правила, поменять название или обновить набор. Для использования выбранных правил нажми «Применить настройки».</p>
    <h3>Защита фрагментов</h3>
    <p>Выдели часть исходника и нажми «Защитить». Участок подсветится. Кнопка с числом открывает список, где можно снять защиту. При удалении всего участка его защита снимается.</p>
    <h3>История действий</h3>
    <p>Стрелки под исходником отменяют и возвращают ввод, очистку, смену режима и защиту. Нажми значок клавиатуры в шапке, чтобы посмотреть сочетания клавиш.</p>
    <h3>Сравнение текста</h3>
    <p>Нажми «Сравнить» в результате. Выбирай цветные метки или листай правки стрелками ← и →. Розовым отмечены удаления, жёлтым замены, зелёным результат. Знак ␣ обозначает пробел, ↵ обозначает перенос строки. Если несколько действий меняют один участок, они показаны вместе.</p>
    <p>«Отменить правку» вернёт исходный фрагмент в результат. «Применить снова» восстановит правку. При изменении исходника, режима или защиты выбор сбрасывается. Его можно вернуть через историю.</p>
    <h3>Отчёт об очистке</h3>
    <p>После очистки нажми «Отчёт об очистке» в поле результата. Отчёт сравнивает объём текста, показывает замены по правилам и оставшиеся находки. Одна находка может привести к нескольким заменам. Например, после удаления невидимого знака два пробела могут оказаться рядом.</p>
    <h3>Конфиденциальность</h3>
    <p>Текст обрабатывается в этой вкладке. Между сеансами сохраняются тема, анимации, режим, автоочистка и твои наборы правил. Тексты, выделения и история исчезают при перезагрузке. Очистка символов не определяет авторство и не удаляет статистические метки ИИ.</p>
  </div>
}

export function Filters({ draft, update, apply, children, editing }: {
  children: ReactNode, editing: boolean
  draft: Settings, update: (next: Settings) => void, apply: () => void
}) {
  return <>
    {children}
    <div className="presets">
      <button onClick={() => update(gentle)}>Как в бережном</button>
      <button onClick={() => update(deep)}>Как в глубоком</button>
      <button onClick={() => update({ ...deep, controls: true, join: true })}>Выбрать всё</button>
    </div>
    <div className="rule-list">{(Object.keys(rules) as (keyof Settings)[]).map(key =>
      <label className="rule" key={key}>
        <span>{rules[key][0]}<small>{rules[key][1]}</small></span>
        <input type="checkbox" checked={draft[key]} onChange={e => update({ ...draft, [key]: e.target.checked })}/>
      </label>)}</div>
    <button className="primary" onClick={apply} disabled={editing || !Object.values(draft).some(Boolean)}>Применить настройки</button>
  </>
}

const choices = [
  ['off', 'Минимальный', 'Статичный фон без анимаций', CirclePause],
  ['balanced', 'Сбалансированный', 'Мягкие переходы и лёгкие волны', Waves],
  ['max', 'Максимальный', 'Объём, блики и интерактивные частицы', Sparkles],
] as const

export function MotionOptions({ selected, reduced, select }: {
  selected: Quality, reduced: boolean, select: (next: Quality) => void
}) {
  return <div className="qualities" role="radiogroup" aria-label="Уровень эффектов">
    {choices.map(([value, name, description, Icon]) =>
      <label key={value}>
        <Icon/>
        <span>{name}<small>{description}</small></span>
        <input type="radio" name="quality" value={value} checked={value === selected} onChange={() => select(value)}/>
      </label>)}
    <p>{reduced ? 'В системе включено уменьшение движения. Выбранные эффекты появятся после его отключения.' : 'Настройка сохраняется в этом браузере.'}</p>
  </div>
}
