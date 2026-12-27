import { useLayoutEffect, useState } from 'react'
import { flushSync } from 'react-dom'

export type Quality = 'off' | 'balanced' | 'max'
const root = document.documentElement
const system = matchMedia('(prefers-reduced-motion: reduce)')
const compact = matchMedia('(max-width: 760px), (pointer: coarse)')

function storedQuality(): Quality | null {
  try {
    const saved = localStorage.getItem('motion')
    if (saved === 'off' || saved === 'balanced' || saved === 'max') return saved
  } catch { /* local storage can be blocked */ }
  return null
}

function pointerEffects(full: boolean) {
  const primary = document.querySelector<HTMLElement>('.run .primary')!
  const panes = document.querySelectorAll<HTMLElement>('.pane')
  let frame = 0
  let latest: PointerEvent | null = null
  function follow(e: PointerEvent) {
    if (e.pointerType !== 'mouse') return
    latest = e
    if (!frame) frame = requestAnimationFrame(paint)
  }
  function paint() {
    frame = 0
    const e = latest
    latest = null
    if (!e || !(e.target instanceof Element) || !e.target.isConnected) return
    const pane = e.target.closest<HTMLElement>('.pane')
    const button = e.target.closest<HTMLElement>('button')
    // Read geometry together, before writing any CSS variables.
    const areas = [pane, button].map(node => node?.getBoundingClientRect())
    for (const [i, element] of [pane, button].entries()) {
      const rect = areas[i]
      if (!element || !rect?.width || !rect.height) continue
      const x = e.clientX - rect.left, y = e.clientY - rect.top
      element.style.setProperty('--x', x + 'px')
      element.style.setProperty('--y', y + 'px')
      if (!full) continue
      const dx = x / rect.width - .5, dy = y / rect.height - .5
      if (element === primary) {
        element.style.setProperty('--mx', dx * 11 + 'px')
        element.style.setProperty('--my', dy * 6 + 'px')
      }
      if (element === pane) {
        pane.style.setProperty('--pitch', dy * -17 + 'deg')
        pane.style.setProperty('--roll', dx * 30 + 'deg')
      }
    }
  }
  // Clip the expanding ring independently of tooltips and focus outlines.
  function ripple(e: PointerEvent) {
    if (e.button !== 0 || !(e.target instanceof Element)) return
    const button = e.target.closest<HTMLButtonElement>('button:enabled')
    if (!button || button.classList.contains('brand')) return
    const rect = button.getBoundingClientRect()
    const mask = document.createElement('span')
    mask.className = 'ripple'
    mask.setAttribute('aria-hidden', 'true')
    mask.style.setProperty('--rx', e.clientX - rect.left + 'px')
    mask.style.setProperty('--ry', e.clientY - rect.top + 'px')
    button.append(mask)
    mask.addEventListener('animationend', () => mask.remove(), { once: true })
    mask.addEventListener('animationcancel', () => mask.remove(), { once: true })
  }
  document.addEventListener('pointermove', follow)
  if (full) document.addEventListener('pointerdown', ripple)
  return () => {
    cancelAnimationFrame(frame)
    document.removeEventListener('pointermove', follow)
    document.removeEventListener('pointerdown', ripple)
    document.querySelectorAll('.ripple').forEach(el => el.remove())
    panes.forEach(p => { p.style.removeProperty('--pitch'); p.style.removeProperty('--roll') })
    primary.style.removeProperty('--mx')
    primary.style.removeProperty('--my')
  }
}

export function useMotion() {
  const [reduced, setReduced] = useState(system.matches)
  const [mobile, setMobile] = useState(compact.matches)
  const [choice, setChoice] = useState(storedQuality)
  const preferred = choice ?? (mobile ? 'balanced' : 'max')
  const quality = reduced ? 'off' : preferred
  const animate = quality !== 'off'

  useLayoutEffect(() => {
    function preference() { setReduced(system.matches); setMobile(compact.matches) }
    function visibility() { root.toggleAttribute('data-hidden', document.hidden) }
    visibility()
    system.addEventListener('change', preference)
    compact.addEventListener('change', preference)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      system.removeEventListener('change', preference)
      compact.removeEventListener('change', preference)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [])

  useLayoutEffect(() => {
    root.dataset.motion = quality
    if (quality !== 'off') return pointerEffects(quality === 'max')
  }, [quality])

  function select(value: Quality) {
    setChoice(value)
    try { localStorage.setItem('motion', value) } catch { /* private browsing */ }
  }
  function revealTheme(button: HTMLButtonElement, change: () => void) {
    if (!animate || !document.startViewTransition) return change()
    const rect = button.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
    root.style.setProperty('--origin', x + 'px ' + y + 'px')
    root.style.setProperty('--radius', radius + 'px')
    document.startViewTransition(() => flushSync(change))
  }
  return { animate, quality, preferred, reduced, revealTheme, select }
}
