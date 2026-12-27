import { memo, useEffect, useId, useRef } from 'react'
import type { Quality } from './motion'

type Point = { x: number, y: number }
const { sin, cos, PI } = Math

// Draw from each edge towards the title in a local 520 × 400 coordinate space.
function silk(c: CanvasRenderingContext2D, time: number, side: number, light: boolean,
  small: boolean, pointer: Point, quality: Quality, cursor: Point) {
  const phase = time * .54 + side * 1.7
  const lift = pointer.y * 24 + 14 * sin(phase)
  const drift = pointer.x * side * 31 + 32 * cos(phase * .73)
  const shine = .36 + .23 * sin(phase * 1.3)
  const count = quality === 'balanced' ? (small ? 24 : 38) : small ? 36 : 68
  const gradient = c.createLinearGradient(0, 0, 515, 0)
  gradient.addColorStop(0, light ? '#007d73' : '#0dcf91')
  gradient.addColorStop(shine, light ? '#00ad81' : '#6affce')
  gradient.addColorStop(.68, light ? '#00968795' : '#15e4b578')
  gradient.addColorStop(1, '#06bea000')
  c.globalCompositeOperation = light ? 'source-over' : 'lighter'
  if (quality !== 'balanced') {
    // The finer rear ribbon crosses the main surface at a different speed.
    const haze = c.createLinearGradient(0, 0, 470, 0)
    haze.addColorStop(0, light ? '#139f93' : '#12c9ab')
    haze.addColorStop(.4 + .15 * cos(phase), light ? '#10a587' : '#57e9e9')
    haze.addColorStop(1, '#12c9ab00')
    c.strokeStyle = haze
    c.lineWidth = small ? 2 : 1
    const sway = sin(time * .31 + side * 2.4) * 55
    const strands = small ? 12 : 27
    for (let i = 0; i <= strands; i++) {
      const t = i / strands
      c.globalAlpha = (light ? .1 : .13) + .13 * t ** 4
      c.beginPath()
      c.moveTo(-2, 222 + side * 28 - t * 103 + sway * .62)
      c.bezierCurveTo(120, 166 + t * 92 + sway, 240 - drift * .55, 295 - t * 220 + lift * .3, 505, 207 - 43 * side)
      c.stroke()
    }
  }
  c.strokeStyle = gradient
  for (let i = 0; i <= count; i++) {
    const u = i / count
    const twist = sin(u * PI + phase * .62)
    const edge = 172 + 26 * side + 135 * (u - .5) + 32 * sin(phase + 2 * u)
    const crest = 194 - 57 * side + (u - .5) * 302 + twist * 76 + lift
    const valley = 213 + 45 * side - (u - .5) * 265 - 63 * twist + lift
    c.globalAlpha = (.18 + .4 * u ** 3 + .24 * (1 - u) ** 4) * (light ? .8 : 1)
    c.lineWidth = i === count || i === 0 ? 1.55 : small ? 1.95 : .87
    c.beginPath()
    c.moveTo(-20, edge)
    c.bezierCurveTo(142 + drift, crest, 262 + drift, valley, 530, 210 + 22 * side + u * 40 + lift * .35)
    c.stroke()
  }
  if (quality !== 'max') return
  // Pinpoints in the air move independently of the threads.
  for (let i = 1; i <= (small ? 20 : 69); i++) {
    let x = (i * 193.17) % 512 + 9 * sin(i + time * .38) + drift * .2
    let y = 93 + (i * 103.53) % 210 + 19 * cos(i + phase * .6) + lift * .18
    const dx = x - cursor.x, dy = y - cursor.y
    const distance = Math.hypot(dx, dy)
    if (distance < 110) {
      const force = (1 - distance / 110) ** 2 * 53 / Math.max(distance, 1)
      x += dx * force
      y += dy * force
    }
    const r = i % 8 ? .92 : 1.8
    c.globalAlpha = (.36 + .28 * sin(i * 83 + time * 1.1)) * Math.max(0, 1 - x / 535)
    c.fillStyle = light ? '#008461' : '#79f9ce'
    c.beginPath()
    c.arc(x, y, r, 0, PI * 2)
    c.fill()
  }
}

export const Ribbon = memo(function Ribbon({ quality, light, paused }: { quality: Quality, light: boolean, paused: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const elapsed = useRef(0)
  useEffect(() => {
    if (paused) return
    const animate = quality !== 'off'
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const surface = ctx
    const target = { x: 0, y: 0 }
    const pointer = { ...target }
    let frame = 0, last = 0, visible = true, small = false, reach = .32
    let hasCursor = false
    let bounds: DOMRect | undefined
    function invalidate() { bounds = undefined }
    const mouse = { x: 0, y: 0 }
    function paint() {
      const w = canvas.width, h = canvas.height
      const rect = hasCursor ? (bounds ??= canvas.getBoundingClientRect()) : null
      surface.clearRect(0, 0, w, h)
      for (const side of [1, -1]) {
        surface.save()
        surface.translate(side === 1 ? 0 : w, 0)
        surface.scale(side * w * Math.max(.14, reach) / 520, h / 400)
        const cursor = rect ? {
          x: (side === 1 ? mouse.x - rect.left : rect.right - mouse.x) * 520 / (rect.width * reach),
          y: (mouse.y - rect.top) * 400 / rect.height,
        } : { x: -200, y: -200 }
        silk(surface, elapsed.current, side, light, small, pointer, quality, cursor)
        surface.restore()
      }
    }
    function tick(now: number) {
      frame = requestAnimationFrame(tick)
      // A tiny tolerance avoids accidentally skipping an extra refresh on
      // 60/120 Hz screens when timestamps differ by a fraction of a ms.
      const interval = quality === 'balanced' ? 50 : 1000 / 30
      if (last && now - last < interval - 1) return
      elapsed.current += last ? Math.min(now - last, 80) / 1000 : 0
      last = now
      pointer.x += (target.x - pointer.x) * .13
      pointer.y += (target.y - pointer.y) * .13
      paint()
    }
    function sync() {
      cancelAnimationFrame(frame)
      last = 0
      if (animate && !document.hidden && visible) frame = requestAnimationFrame(tick)
    }
    function resize() {
      invalidate()
      const width = canvas.clientWidth, height = canvas.clientHeight
      if (!width || !height) return
      small = width <= 760
      const gutter = small ? 125 : Math.max(234, Math.min(281, width * .19))
      reach = Math.max(.14, Math.min(small ? .265 : .36, .51 - gutter / width))
      const scale = Math.min(devicePixelRatio, quality === 'balanced' ? 1.25 : small ? 1.5 : 2, 3000 / width)
      const w = Math.round(width * scale), h = Math.round(height * scale)
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      paint()
    }
    function move(e: PointerEvent) {
      if (small || e.pointerType !== 'mouse') return
      hasCursor = true
      mouse.x = e.clientX
      mouse.y = e.clientY
      target.x = e.clientX * 2 / innerWidth - 1
      target.y = e.clientY * 2 / innerHeight - 1
    }
    function leave() { hasCursor = false; target.x = target.y = 0 }
    const size = new ResizeObserver(resize)
    const view = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync() })
    size.observe(canvas)
    view.observe(canvas)
    if (quality === 'max') {
      window.addEventListener('scroll', invalidate, { passive: true })
      window.addEventListener('pointermove', move)
      document.addEventListener('pointerleave', leave)
    }
    document.addEventListener('visibilitychange', sync)
    resize()
    return () => {
      size.disconnect()
      view.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', invalidate)
      window.removeEventListener('pointermove', move)
      document.removeEventListener('pointerleave', leave)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [quality, light, paused])
  return <canvas ref={ref} className="ribbon" aria-hidden="true"/>
})

export const Sheets = memo(function Sheets() {
  return <div className="sculpture" aria-hidden="true">
    <div className="floating">
      <div className="stack">
        <i className="plate base"/>
        <i className="plate middle"/>
        <i className="plate cover"><b/><b/><b/><span className="reflection"/></i>
      </div>
    </div>
    <span className="orbit"><i/><i/></span>
    <svg viewBox="0 0 42 46" className="stars">
      <path d="M17 0Q18 16 32 17Q18 18 17 34Q16 18 2 17Q16 16 17 0M34 26Q35 34 42 35Q35 36 34 44Q33 36 26 35Q33 34 34 26"/>
    </svg>
  </div>
})

export const DocumentArt = memo(function DocumentArt() {
  const id = useId()
  return <div className="sculpture document" aria-hidden="true">
    <div className="floating">
      <div className="pages">
        <i className="page-back"/>
        <svg viewBox="0 0 86 104" className="page-front">
          <defs>
            <linearGradient id={id + 'sheet'} x1="0" y1=".1" x2=".95" y2="1">
              <stop stopColor="#acffed" stopOpacity=".68"/>
              <stop offset=".31" stopColor="#2dd5aa" stopOpacity=".31"/>
              <stop offset=".5" stopColor="#89fadd" stopOpacity=".5"/>
              <stop offset=".54" stopColor="#209e87" stopOpacity=".4"/>
              <stop offset="1" stopColor="#02cf87" stopOpacity=".38"/>
            </linearGradient>
            <linearGradient id={id + 'fold'} x1=".05" y1=".95" x2=".75" y2=".1">
              <stop stopColor="#34e7a1"/><stop offset="1" stopColor="#edfffa"/>
            </linearGradient>
          </defs>
          <path d="M15 5H53Q57 5 61 9L78 26Q81 29 81 33V89Q81 99 71 99H15Q5 99 5 89V15Q5 5 15 5Z"
            fill={'url(#' + id + 'sheet)'} stroke="currentColor" strokeWidth="1.7"/>
          <path d="M7 85V16Q7 7 16 7H51M79 40V89Q79 97 70 97H21" fill="none" stroke="#e1fff7" opacity=".53"/>
          <path d="M55 6V23Q55 31 63 31H80" fill={'url(#' + id + 'fold)'} stroke={'url(#' + id + 'fold)'} strokeWidth="2"/>
          <path d="M21 31H37M21 46H62M21 58H62M21 70H48" stroke="var(--writing)" strokeWidth="4" strokeLinecap="round"/>
        </svg>
        <span className="insert">+</span>
      </div>
    </div>
  </div>
})
