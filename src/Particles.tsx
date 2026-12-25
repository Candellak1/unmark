import { useEffect, useRef } from 'react'

type Props = { storm?: boolean, light: boolean, balanced: boolean }

// Short-lived particles use their own canvas, never reading or copying the user's text.
export function Particles({ storm = false, light, balanced }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const brush = canvas.getContext('2d')
    if (!brush) return
    const w = canvas.clientWidth, h = canvas.clientHeight
    const scale = Math.min(devicePixelRatio, 1.5, 2048 / w)
    canvas.width = Math.ceil(w * scale)
    canvas.height = Math.ceil(h * scale)
    brush.scale(scale, scale)
    const palette = light ? ['#10aa71', '#00937e', '#3ec981'] : ['#a0ffdd', '#46edad', '#31e6d9']
    const count = storm ? (balanced || w < 760 ? 220 : 630) : 88
    const duration = storm ? 2550 : 680
    const start = performance.now()
    const points = Array.from({ length: count }, (_, i) => ({
      x: Math.random(), y: Math.random(), size: .6 + Math.random() ** 3 * 2.4,
      phase: Math.random() * Math.PI * 2, color: palette[i % palette.length],
    }))
    let frame = 0
    const draw = (now: number) => {
      const t = Math.max(0, (now - start) / duration)
      brush.clearRect(0, 0, w, h)
      if (t >= 1 || document.hidden) return
      for (const p of points) {
        let x: number, y: number, alpha: number
        if (storm) {
          const age = Math.max(0, (t - p.y * .24) / .76)
          const radius = (1 - (1 - age) ** 3) * (.13 + p.x * .58)
          const theta = p.phase + age * (2.1 + p.x * .86)
          x = w * (.5 + radius * Math.cos(theta))
          y = h * (.47 + radius * Math.sin(theta)) + Math.sin(theta * 3 + age * 5) * 26
          alpha = Math.sin(age * Math.PI) ** 2 * (.18 + .69 * p.x)
        } else {
          const age = Math.max(0, (t - .2 * p.x) / .8)
          x = 26 + p.x * (w - 60) + Math.cos(p.phase) * 66 * age
          y = h * .12 + (Math.floor(p.y * 4) * 27) - age * (60 + 30 * Math.sin(p.phase))
          alpha = (1 - age) * .75
        }
        brush.fillStyle = p.color
        brush.globalAlpha = alpha
        brush.beginPath()
        brush.arc(x, y, p.size, 0, Math.PI * 2)
        brush.fill()
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [storm, balanced, light])
  return <canvas aria-hidden="true" ref={ref} className={storm ? 'storm' : 'dust'}/>
}
