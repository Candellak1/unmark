import { useLayoutEffect, useState } from 'react'
import { flushSync } from 'react-dom'

const root = document.documentElement
const system = matchMedia('(prefers-reduced-motion: reduce)')

export function useMotion() {
  const [reduced, setReduced] = useState(system.matches)
  const [paused, setPaused] = useState(() => {
    try { return localStorage.getItem('motion') === 'off' } catch { return false }
  })
  const animate = !paused && !reduced

  useLayoutEffect(() => {
    function preference() { setReduced(system.matches) }
    function visibility() { root.toggleAttribute('data-hidden', document.hidden) }
    visibility()
    system.addEventListener('change', preference)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      system.removeEventListener('change', preference)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [])

  useLayoutEffect(() => {
    root.dataset.motion = animate ? 'on' : 'off'
    try { localStorage.setItem('motion', paused ? 'off' : 'on') } catch { /* private browsing */ }
    if (!animate) return
    const panes = document.querySelectorAll<HTMLElement>('.pane')
    function follow(e: PointerEvent) {
      if (e.pointerType !== 'mouse' || !(e.target instanceof Element)) return
      const pane = e.target.closest<HTMLElement>('.pane')
      const button = e.target.closest<HTMLElement>('button')
      for (const element of [pane, button]) {
        if (!element) continue
        const rect = element.getBoundingClientRect()
        element.style.setProperty('--x', (e.clientX - rect.left) + 'px')
        element.style.setProperty('--y', (e.clientY - rect.top) + 'px')
        if (element !== pane) continue
        pane.style.setProperty('--pitch', (e.clientY - rect.top - rect.height / 2) / rect.height * -17 + 'deg')
        pane.style.setProperty('--roll', (e.clientX - rect.left - rect.width / 2) / rect.width * 30 + 'deg')
      }
    }
    document.addEventListener('pointermove', follow)
    return () => {
      document.removeEventListener('pointermove', follow)
      panes.forEach(p => { p.style.removeProperty('--pitch'); p.style.removeProperty('--roll') })
    }
  }, [animate, paused])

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
  return { animate, reduced, revealTheme, toggle: () => setPaused(!paused) }
}
