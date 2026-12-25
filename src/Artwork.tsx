import { memo, useEffect, useRef } from 'react'

type Point = { x: number, y: number }
const { sin, cos, PI } = Math

// Draw from each edge towards the title in a local 520 × 400 coordinate space.
function silk(c: CanvasRenderingContext2D, time: number, side: number, light: boolean,
  small: boolean, pointer: Point) {
  const phase = time * .54 + side * 1.7
  const lift = pointer.y * 24 + 14 * sin(phase)
  const drift = pointer.x * side * 31 + 32 * cos(phase * .73)
  const shine = .36 + .23 * sin(phase * 1.3)
  const count = small ? 36 : 78
  const gradient = c.createLinearGradient(0, 0, 515, 0)
  gradient.addColorStop(0, light ? '#007d73' : '#0dcf91')
  gradient.addColorStop(shine, light ? '#00ad81' : '#6affce')
  gradient.addColorStop(.68, light ? '#00968795' : '#15e4b578')
  gradient.addColorStop(1, '#06bea000')
  c.strokeStyle = gradient
  c.globalCompositeOperation = light ? 'source-over' : 'lighter'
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
  // Pinpoints in the air move independently of the threads.
  for (let i = 1; i <= (small ? 20 : 69); i++) {
    const x = (i * 193.17) % 512 + 9 * sin(i + time * .38) + drift * .2
    const y = 93 + (i * 103.53) % 210 + 19 * cos(i + phase * .6) + lift * .18
    const r = i % 8 ? .92 : 1.8
    c.globalAlpha = (.36 + .28 * sin(i * 83 + time * 1.1)) * (1 - x / 535)
    c.fillStyle = light ? '#008461' : '#79f9ce'
    c.beginPath()
    c.arc(x, y, r, 0, PI * 2)
    c.fill()
  }
}

export const Ribbon = memo(function Ribbon({ animate, light }: { animate: boolean, light: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const elapsed = useRef(0)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const surface = ctx
    const target = { x: 0, y: 0 }
    const pointer = { ...target }
    let frame = 0, last = 0, visible = true, small = false
    function paint() {
      const w = canvas.width, h = canvas.height
      // Keep clear space around the longest centred line at all widths.
      const gutter = small ? 118 : Math.max(227, Math.min(274, canvas.clientWidth * .19))
      const reach = Math.min(small ? .265 : .36, .51 - gutter / canvas.clientWidth)
      surface.clearRect(0, 0, w, h)
      for (const side of [1, -1]) {
        surface.save()
        surface.translate(side === 1 ? 0 : w, 0)
        surface.scale(side * w * Math.max(.14, reach) / 520, h / 400)
        silk(surface, elapsed.current, side, light, small, pointer)
        surface.restore()
      }
    }
    function tick(now: number) {
      frame = requestAnimationFrame(tick)
      if (last && now - last < (small ? 48 : 31)) return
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
      small = canvas.clientWidth <= 760
      const scale = Math.min(devicePixelRatio, small ? 1.5 : 2, 3000 / canvas.clientWidth)
      canvas.width = Math.round(canvas.clientWidth * scale)
      canvas.height = Math.round(canvas.clientHeight * scale)
      paint()
    }
    function move(e: PointerEvent) {
      if (small || e.pointerType !== 'mouse') return
      target.x = e.clientX * 2 / innerWidth - 1
      target.y = e.clientY * 2 / innerHeight - 1
    }
    const size = new ResizeObserver(resize)
    const view = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync() })
    size.observe(canvas)
    view.observe(canvas)
    if (animate) window.addEventListener('pointermove', move)
    document.addEventListener('visibilitychange', sync)
    resize()
    return () => {
      size.disconnect()
      view.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [animate, light])
  return <canvas ref={ref} className="ribbon" aria-hidden="true"/>
})

export const Sheets = memo(function Sheets() {
  return <div className="sculpture" aria-hidden="true">
    <div className="floating">
      <div className="stack">
        <i className="plate base"/>
        <i className="plate middle"/>
        <i className="plate cover"><b/><b/><b/></i>
      </div>
    </div>
    <svg viewBox="0 0 42 46" className="stars">
      <path d="M17 0Q18 16 32 17Q18 18 17 34Q16 18 2 17Q16 16 17 0M34 26Q35 34 42 35Q35 36 34 44Q33 36 26 35Q33 34 34 26"/>
    </svg>
  </div>
})
