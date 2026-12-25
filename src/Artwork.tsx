import { memo } from 'react'

// Curves share two control points near the title so the ribbon thins towards its centre.
export const Ribbon = memo(function Ribbon() {
  const lines = Array.from({ length: 49 }, (_, i) => {
    const t = i / 48
    const lift = Math.sin(t * Math.PI)
    return <path key={i} d={`M-30 ${130 + t * 182}
      C 165 ${70 - t * 45}, 248 ${355 + t * 55 - lift * 55}, 525 ${248 + t * 9}
      S 824 ${213 + t * 52}, 1000 ${232 - t * 51}
      C 1205 ${259 + t * 138}, 1220 ${19 - t * 47 + lift * 82}, 1470 ${136 + t * 192}`}
      opacity={0.37 + t * t * 0.62} />
  })
  return <svg className="ribbon" viewBox="0 0 1440 416" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="tint">
        <stop stopColor="currentColor" stopOpacity=".72" />
        <stop offset=".13" stopColor="currentColor" stopOpacity=".66" />
        <stop offset=".33" stopColor="currentColor" stopOpacity="0" />
        <stop offset=".695" stopColor="currentColor" stopOpacity="0" />
        <stop offset=".86" stopColor="currentColor" stopOpacity=".94" />
        <stop offset="1" stopColor="currentColor" stopOpacity=".44" />
      </linearGradient>
    </defs>
    <g fill="none" stroke="url(#tint)" strokeWidth=".85">{lines}</g>
  </svg>
})

export function Sheets() {
  return <svg className="sheets" viewBox="0 0 108 88" aria-hidden="true">
    <defs>
      <linearGradient id="glass" x2="0.85" y2="1">
        <stop stopColor="currentColor" stopOpacity=".33"/>
        <stop offset=".85" stopColor="currentColor" stopOpacity=".04"/>
      </linearGradient>
      <linearGradient id="edge" x2=".95" y2=".6">
        <stop stopColor="currentColor" stopOpacity=".28"/>
        <stop offset="1" stopColor="currentColor"/>
      </linearGradient>
    </defs>
    {[2,1,0].map(i => <path key={i} transform={`translate(0 ${i*13})`} opacity={1-i*.32}
      d="M17 29 47 14Q52 11.5 57 14L87 29Q92 32 87 35L57 50Q52 52.5 47 50L17 35Q12 32 17 29Z"
      fill="url(#glass)" stroke="url(#edge)" strokeWidth="1.5"/>)}
    <path d="M83 3Q84 13 93 14Q84 15 83 25Q82 15 73 14Q82 13 83 3M96 23Q96.5 28 101 28.5Q96.5 29 96 34Q95.5 29 91 28.5Q95.5 28 96 23" fill="currentColor"/>
  </svg>
}
