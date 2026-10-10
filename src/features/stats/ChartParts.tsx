import type { ReactNode } from 'react'
import { CHART } from './chartTheme'

/** Card wrapper for one chart: title, optional subtitle, chart, optional footnote. */
export function ChartCard({
  title,
  subtitle,
  action,
  footnote,
  children,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
  footnote?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-faint">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
      {footnote && <div className="mt-3 text-xs text-faint">{footnote}</div>}
    </section>
  )
}

/** Dark tooltip box; rows are label/value pairs. */
export function TooltipBox({ title, rows, note }: { title: string; rows: [string, string][]; note?: string }) {
  return (
    <div className="min-w-36 rounded-lg border border-line bg-canvas/95 px-3 py-2 text-xs shadow-xl shadow-black/40">
      <p className="mb-1 font-medium text-fg">{title}</p>
      <dl className="space-y-0.5">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-faint">{label}</dt>
            <dd className="tabular text-fg">{value}</dd>
          </div>
        ))}
      </dl>
      {note && <p className="mt-1.5 max-w-48 text-warn">{note}</p>}
    </div>
  )
}

/** Diagonal hatch for low-sample bars (texture, so the marking is not color-only). */
export function HatchPattern({ id }: { id: string }) {
  return (
    <defs>
      <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" fill={CHART.bar} fillOpacity={0.12} />
        <line x1="0" y1="0" x2="0" y2="6" stroke={CHART.bar} strokeOpacity={0.55} strokeWidth="2" />
      </pattern>
    </defs>
  )
}
