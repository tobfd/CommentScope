import { ExternalLink } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import {
  channelRanking,
  MIN_SAMPLE,
  monthlySeries,
  timeBuckets,
  topComments,
  type ChannelStat,
  type MonthPoint,
  type TimeBucket,
} from '../../lib/aggregate'
import { cx } from '../../lib/cx'
import { totalLikesOverTime, type SnapshotHistory, type TotalPoint } from '../../lib/history'
import { formatCompactDecimal, formatDateTime, formatNumber } from '../../lib/format'
import { commentUrl } from '../../lib/links'
import type { CommentView } from '../../lib/sortSearch'
import { ChartCard, HatchPattern, TooltipBox } from './ChartParts'
import { hoveredRow, sampleAwareBar, svgId } from './chartUtils'
import { CHART, TICK } from './chartTheme'

type Props = {
  views: CommentView[]
  history: SnapshotHistory
  lastFetchedAt?: string
}

const MONTH_FORMAT = new Intl.DateTimeFormat('de-DE', { month: 'short', year: '2-digit' })
const MONTH_LONG = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })

function monthDate(month: string): Date {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Date(y, m - 1, 1)
}

const GRID = <CartesianGrid vertical={false} stroke={CHART.grid} strokeDasharray="3 3" />

/** Statistics tab (lazy-loaded with Recharts). Everything is computed from the visible comments. */
export default function StatsTab({ views, history, lastFetchedAt }: Props) {
  const comments = useMemo(() => views.map((v) => v.comment), [views])
  const hasLikeData = comments.some((c) => c.status === 'ok')

  const top = useMemo(() => topComments(views, 10), [views])
  const months = useMemo(() => monthlySeries(comments), [comments])
  const channels = useMemo(() => channelRanking(views, 10), [views])
  const totals = useMemo(
    () => totalLikesOverTime(history, comments.map((c) => c.id), lastFetchedAt),
    [history, comments, lastFetchedAt],
  )

  if (views.length === 0) {
    return <p className="mt-12 text-center text-muted">Keine Kommentare in der Auswahl.</p>
  }

  return (
    <div className="space-y-4">
      {hasLikeData && <TotalsChart data={totals} />}

      {hasLikeData && <TopComments top={top} />}

      <div className="grid gap-4 xl:grid-cols-2">
        <MonthChart data={months} dataKey="comments" title="Kommentare pro Monat" />
        {hasLikeData && <MonthChart data={months} dataKey="likes" title="Likes pro Monat" subtitle="nach Monat des Kommentars" />}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChannelChart data={channels.byComments} dataKey="comments" title="Top-Kanäle nach Kommentaren" />
        {hasLikeData && (
          <ChannelChart data={channels.byLikes} dataKey="likes" title="Top-Kanäle nach Likes" subtitle="Summe der Likes deiner Kommentare" />
        )}
      </div>

      {hasLikeData ? (
        <TimingCharts comments={comments} />
      ) : (
        <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted">
          Für Like-Statistiken (Top 10, Likes pro Monat, Wochentag und Uhrzeit) fehlen Like-Daten in der Auswahl.
        </p>
      )}
    </div>
  )
}

const DAY = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' })
const DAY_TIME = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' })

function TotalsChart({ data }: { data: TotalPoint[] }) {
  const points = data.map((p) => ({ ...p, t: Date.parse(p.at) }))
  const distinctFetches = points.length
  return (
    <ChartCard
      title="Likes gesamt über die Zeit"
      subtitle="Summe der Likes der ausgewählten Kommentare, gemessen bei jedem Abruf"
      footnote={
        distinctFetches < 2
          ? 'Der Verlauf erscheint ab dem zweiten Abruf mit Änderungen. Über „Likes aktualisieren“ kommen neue Messpunkte dazu.'
          : 'Später importierte Kommentare zählen erst ab ihrem ersten Abruf mit.'
      }
    >
      {distinctFetches < 2 ? (
        <p className="tabular text-2xl font-semibold">
          {formatNumber(points[0]?.likes ?? 0)}
          <span className="ml-2 text-sm font-normal text-faint">
            {points[0] ? `am ${DAY_TIME.format(points[0].t)}` : ''}
          </span>
        </p>
      ) : (
        <AreaChart responsive data={points} style={{ width: '100%', height: 200 }} margin={{ top: 8, right: 16, bottom: 0, left: -6 }}>
          {GRID}
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={['dataMin', 'dataMax']}
            tick={TICK}
            tickLine={false}
            axisLine={{ stroke: CHART.grid }}
            tickFormatter={(t: number) => DAY.format(t)}
            minTickGap={24}
          />
          <YAxis tick={TICK} tickLine={false} axisLine={false} width={52} tickFormatter={formatNumber} domain={['auto', 'auto']} />
          <Tooltip
            cursor={{ stroke: CHART.axis, strokeDasharray: '3 3' }}
            content={(props: TooltipContentProps) => {
              const row = hoveredRow<TotalPoint & { t: number }>(props)
              if (!row) return null
              return <TooltipBox title={DAY_TIME.format(row.t)} rows={[['Likes gesamt', formatNumber(row.likes)]]} />
            }}
          />
          {/* Linear between fetches: likes accrue over time, the values are only known at fetches. */}
          <Area
            type="linear"
            dataKey="likes"
            stroke={CHART.bar}
            strokeWidth={2}
            fill={CHART.bar}
            fillOpacity={0.12}
            dot={{ r: 3, fill: CHART.bar, strokeWidth: 0 }}
            activeDot={{ r: 4 }}
          />
        </AreaChart>
      )}
    </ChartCard>
  )
}

function TopComments({ top }: { top: CommentView[] }) {
  return (
    <ChartCard title="Top 10 Kommentare" subtitle="meiste Likes in der Auswahl">
      <ol className="divide-y divide-line">
        {top.map(({ comment, video }, index) => {
          const href = commentUrl(comment)
          return (
            <li key={comment.id} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="tabular w-5 shrink-0 pt-0.5 text-right text-sm text-faint">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm leading-snug break-words">{comment.text}</p>
                <p className="mt-0.5 truncate text-xs text-faint">
                  {video?.title ?? 'Video nicht verfügbar'} · {formatDateTime(comment.createdAt)}
                </p>
              </div>
              <span className="tabular shrink-0 pt-0.5 text-sm font-semibold">{formatNumber(comment.likeCount ?? 0)}</span>
              {href && (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Auf YouTube öffnen"
                  className="shrink-0 rounded-md p-1 text-faint hover:text-fg"
                >
                  <ExternalLink className="size-4" aria-hidden />
                </a>
              )}
            </li>
          )
        })}
      </ol>
    </ChartCard>
  )
}

function MonthChart({
  data,
  dataKey,
  title,
  subtitle,
}: {
  data: MonthPoint[]
  dataKey: 'comments' | 'likes'
  title: string
  subtitle?: string
}) {
  const label = dataKey === 'comments' ? 'Kommentare' : 'Likes'
  return (
    <ChartCard title={title} subtitle={subtitle}>
      <BarChart responsive data={data} style={{ width: '100%', height: 200 }} margin={{ top: 4, right: 4, bottom: 0, left: -12 }}>
        {GRID}
        <XAxis
          dataKey="month"
          tick={TICK}
          tickLine={false}
          axisLine={{ stroke: CHART.grid }}
          tickFormatter={(month: string) => MONTH_FORMAT.format(monthDate(month))}
          interval="preserveStartEnd"
          minTickGap={16}
        />
        <YAxis tick={TICK} tickLine={false} axisLine={false} allowDecimals={false} width={44} tickFormatter={formatNumber} />
        <Tooltip
          cursor={{ fill: CHART.cursor }}
          content={(props: TooltipContentProps) => {
            const row = hoveredRow<MonthPoint>(props)
            if (!row) return null
            return <TooltipBox title={MONTH_LONG.format(monthDate(row.month))} rows={[[label, formatNumber(row[dataKey])]]} />
          }}
        />
        <Bar dataKey={dataKey} name={label} fill={CHART.bar} radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ChartCard>
  )
}

function ChannelChart({
  data,
  dataKey,
  title,
  subtitle,
}: {
  data: ChannelStat[]
  dataKey: 'comments' | 'likes'
  title: string
  subtitle?: string
}) {
  const label = dataKey === 'comments' ? 'Kommentare' : 'Likes'
  if (data.length === 0) {
    return (
      <ChartCard title={title} subtitle={subtitle}>
        <p className="text-sm text-faint">Keine Kanaldaten in der Auswahl.</p>
      </ChartCard>
    )
  }
  return (
    <ChartCard title={title} subtitle={subtitle}>
      <BarChart
        responsive
        layout="vertical"
        data={data}
        style={{ width: '100%', height: data.length * 30 + 16 }}
        margin={{ top: 0, right: 40, bottom: 0, left: 0 }}
        barCategoryGap={6}
      >
        <XAxis type="number" hide />
        <YAxis
          type="category"
          dataKey="title"
          width={128}
          tick={{ ...TICK, fill: CHART.label }}
          tickLine={false}
          axisLine={false}
          tickFormatter={(title: string) => (title.length > 18 ? `${title.slice(0, 17)}…` : title)}
        />
        <Tooltip
          cursor={{ fill: CHART.cursor }}
          content={(props: TooltipContentProps) => {
            const row = hoveredRow<ChannelStat>(props)
            if (!row) return null
            return (
              <TooltipBox
                title={row.title}
                rows={[
                  ['Kommentare', formatNumber(row.comments)],
                  ['Likes', formatNumber(row.likes)],
                ]}
              />
            )
          }}
        />
        <Bar
          dataKey={dataKey}
          name={label}
          fill={CHART.bar}
          radius={[0, 4, 4, 0]}
          maxBarSize={18}
          label={{ position: 'right', fill: CHART.label, fontSize: 11, formatter: (v: unknown) => formatNumber(Number(v)) }}
        />
      </BarChart>
    </ChartCard>
  )
}

type Metric = 'mean' | 'median'

function TimingCharts({ comments }: { comments: CommentView['comment'][] }) {
  const [metric, setMetric] = useState<Metric>('mean')
  const weekdays = useMemo(() => timeBuckets(comments, 'weekday'), [comments])
  const hours = useMemo(() => timeBuckets(comments, 'hour'), [comments])

  const toggle = (
    <div role="group" aria-label="Kennzahl" className="flex rounded-lg border border-line bg-canvas p-0.5 text-xs">
      {(
        [
          ['mean', 'Ø'],
          ['median', 'Median'],
        ] as const
      ).map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={metric === key}
          onClick={() => setMetric(key)}
          className={cx('rounded-md px-2.5 py-1', metric === key ? 'bg-raised font-medium text-fg' : 'text-muted hover:text-fg')}
        >
          {label}
        </button>
      ))}
    </div>
  )

  const footnote = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span>n = Kommentare mit Like-Daten, Lokalzeit.</span>
      <span className="inline-flex items-center gap-1.5">
        <svg width="14" height="10" aria-hidden>
          <HatchPattern id="legend-hatch" />
          <rect x="0.5" y="0.5" width="13" height="9" rx="2" fill="url(#legend-hatch)" stroke={CHART.bar} strokeOpacity={0.6} strokeDasharray="3 2" />
        </svg>
        weniger als {MIN_SAMPLE} Kommentare, kaum aussagekräftig
      </span>
      {metric === 'mean' && <span>Der Median ist robuster gegen einzelne virale Kommentare.</span>}
    </div>
  )

  return (
    <ChartCard
      title={metric === 'mean' ? 'Ø Likes nach Zeitpunkt' : 'Median Likes nach Zeitpunkt'}
      subtitle="Wann deine Kommentare am besten ankommen"
      action={toggle}
      footnote={footnote}
    >
      <div className="grid gap-6 lg:grid-cols-[2fr_5fr]">
        <TimeChart data={weekdays} metric={metric} title="Wochentag" />
        <TimeChart data={hours} metric={metric} title="Uhrzeit" unit=" Uhr" dense />
      </div>
    </ChartCard>
  )
}

function TimeChart({
  data,
  metric,
  title,
  unit = '',
  dense = false,
}: {
  data: TimeBucket[]
  metric: Metric
  title: string
  unit?: string
  dense?: boolean
}) {
  const hatchId = svgId(useId())
  const shape = useMemo(() => sampleAwareBar(hatchId), [hatchId])

  return (
    <figure>
      <figcaption className="mb-2 text-xs font-medium text-muted">{title}</figcaption>
      <BarChart responsive data={data} style={{ width: '100%', height: 210 }} margin={{ top: 4, right: 0, bottom: 0, left: -18 }}>
        <HatchPattern id={hatchId} />
        {GRID}
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={{ stroke: CHART.grid }}
          interval={0}
          height={34}
          tick={(props: { x?: number | string; y?: number | string; index?: number }) => {
            const bucket = data[props.index ?? 0]
            if (!bucket) return <g />
            const x = Number(props.x)
            const y = Number(props.y)
            // Hours: label every 3rd hour, but always show n so every bar carries its sample size.
            const showLabel = !dense || Number(bucket.label) % 3 === 0
            return (
              <g transform={`translate(${x},${y})`}>
                {showLabel && (
                  <text dy={10} textAnchor="middle" fill={CHART.label} fontSize={11}>
                    {bucket.label}
                  </text>
                )}
                <text dy={24} textAnchor="middle" fill={bucket.lowSample ? CHART.bar : CHART.axis} fontSize={dense ? 8.5 : 10}>
                  {dense ? bucket.n : `n=${bucket.n}`}
                </text>
              </g>
            )
          }}
        />
        <YAxis
          tick={TICK}
          tickLine={false}
          axisLine={false}
          width={44}
          tickFormatter={(v: number) => formatCompactDecimal(v)}
        />
        <Tooltip
          cursor={{ fill: CHART.cursor }}
          content={(props: TooltipContentProps) => {
            const row = hoveredRow<TimeBucket>(props)
            if (!row) return null
            return (
              <TooltipBox
                title={`${title}: ${row.label}${unit}`}
                rows={[
                  ['n', formatNumber(row.n)],
                  ['Ø Likes', formatCompactDecimal(row.mean)],
                  ['Median', formatCompactDecimal(row.median)],
                  ['Max', formatNumber(row.max)],
                ]}
                note={row.lowSample ? `Nur ${row.n} ${row.n === 1 ? 'Kommentar' : 'Kommentare'}: kaum aussagekräftig.` : undefined}
              />
            )
          }}
        />
        <Bar dataKey={metric} shape={shape} maxBarSize={36} />
      </BarChart>
    </figure>
  )
}
