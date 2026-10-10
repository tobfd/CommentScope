import type { SparkPoint } from '../lib/history'

const DATE = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' })

/**
 * Tiny line of the like history, linear between fetches like the statistics chart. Plain SVG
 * on purpose, so the list does not need Recharts.
 */
export function Sparkline({ points, width = 64, height = 20 }: { points: SparkPoint[]; width?: number; height?: number }) {
  const first = points[0]
  const last = points.at(-1)
  if (!first || !last) return null

  const pad = 2
  const t0 = first.t
  const t1 = Math.max(last.t, t0 + 1)
  const values = points.map((p) => p.v)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const x = (t: number) => pad + ((t - t0) / (t1 - t0)) * (width - 2 * pad)
  const y = (v: number) => (max === min ? height / 2 : height - pad - ((v - min) / (max - min)) * (height - 2 * pad))

  let d = `M${x(first.t).toFixed(1)},${y(first.v).toFixed(1)}`
  for (const p of points.slice(1)) d += `L${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`

  const label = `Likes: ${first.v} → ${last.v} (${DATE.format(first.t)} – ${DATE.format(last.t)})`
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="overflow-visible">
      <title>{label}</title>
      <path d={d} fill="none" strokeWidth={1.5} strokeLinejoin="round" style={{ stroke: 'var(--color-accent)' }} />
      <circle cx={x(last.t)} cy={y(last.v)} r={2} style={{ fill: 'var(--color-accent)' }} />
    </svg>
  )
}
