import { gentle, rules, type Settings } from './clean.ts'
import type { Mode } from './analytics.ts'
import type { Span } from './ranges.ts'
import type { Correction } from './smart.ts'

export interface Preset { name: string, settings: Settings }
export interface Preferences {
  mode: Mode
  custom: Settings
  auto: boolean
  presets: Preset[]
}
export const preferencesKey = 'unmark.settings.v1'
const keys = Object.keys(rules) as (keyof Settings)[]
export const sameRules = (a: Settings, b: Settings) => keys.every(k => a[k] === b[k])
export const canonical = (name: string) => name.trim().normalize('NFC').toLowerCase()

function settings(value: unknown): Settings | null {
  if (!value || typeof value !== 'object') return null
  const input = value as Record<string, unknown>
  const copy = { ...gentle }
  for (const k of keys) {
    if (typeof input[k] !== 'boolean') return null
    copy[k] = input[k]
  }
  return Object.values(copy).some(Boolean) ? copy : null
}

// Whitelist fields in both directions. Never persist an editor snapshot.
export function preferences(value: unknown): Preferences {
  const raw = (value ?? {}) as Partial<Preferences>
  const custom = settings(raw.custom)
  const mode = raw.mode === 'deep' || (raw.mode === 'custom' && custom) ? raw.mode : 'gentle'
  const presets: Preset[] = []
  if (Array.isArray(raw.presets)) for (const item of raw.presets) {
    const name = typeof item?.name === 'string' ? item.name.trim() : ''
    const rules = settings(item?.settings)
    if (name && name.length <= 40 && rules && !presets.some(p => canonical(p.name) === canonical(name))) {
      presets.push({ name, settings: rules })
    }
  }
  return { mode, auto: raw.auto === true, custom: custom ?? gentle, presets }
}

export function readPreferences() {
  try { return preferences(JSON.parse(localStorage.getItem(preferencesKey) || '{}')) }
  catch { return preferences(null) }
}

export interface Editor extends Omit<Preferences, 'presets'> {
  source: string
  done: boolean
  locks: Span[]
  kept: ReadonlySet<number>
  approved: Correction[]
}
type Kind = 'edit' | 'review' | 'options' | 'protect' | 'run'
interface Entry { state: Editor, kind: Kind }
interface History {
  past: Entry[]
  current: Editor
  future: Entry[]
  typing?: { at: number, caret: number, type: string }
}
export function initialHistory({ mode, custom, auto }: Preferences): History {
  return { past: [], future: [], current: { mode, custom, auto, source: '', done: false, locks: [], approved: [], kept: new Set() } }
}

function push(stack: Entry[], entry: Entry) {
  // Bound memory when editing large files. Consecutive settings changes
  // share their source string, so only count distinct versions of the text.
  const next = [...stack, entry]
  let length = 0
  for (let i = next.length - 1; i >= 0; i--) {
    if (next[i].state.source !== next[i+1]?.state.source) length += next[i].state.source.length
    if (length > 4000000 || next.length - i > 80) return next.slice(i + 1)
  }
  return next
}

export type Action = { type: 'undo' } | { type: 'redo' } | {
  type: 'change', patch: Partial<Editor>, kind: Kind, typing?: History['typing']
}

export function historyReducer(history: History, action: Action): History {
  const { current, past, future } = history
  if (action.type !== 'change') {
    const undo = action.type === 'undo'
    const entry = (undo ? past : future).at(-1)
    if (!entry) return history
    const saved = { state: current, kind: entry.kind }
    return {
      current: entry.state,
      past: undo ? past.slice(0, -1) : push(past, saved),
      future: undo ? push(future, saved) : future.slice(0, -1),
    }
  }
  const { patch, kind, typing } = action
  const next = { ...current, ...patch }
  if (sameRules(current.custom, next.custom)) next.custom = current.custom
  if ((Object.keys(patch) as (keyof Editor)[]).every(k => next[k] === current[k])) return history
  const invalidated = next.source !== current.source || next.mode !== current.mode ||
      next.custom !== current.custom || next.locks !== current.locks
  if (invalidated && !patch.approved) next.approved = []
  if (invalidated || next.approved !== current.approved) next.kept = new Set()
  const previous = history.typing
  const group = previous && typing && typing.type === previous.type && typing.at - previous.at < 750 &&
    (typing.type === 'deleteContentForward' ? typing.caret === previous.caret :
      typing.caret - previous.caret === next.source.length - current.source.length)
  return { past: group ? past : push(past, { state: current, kind }), current: next, future: [], typing }
}
