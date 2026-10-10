import { formatCompactDecimal, formatDecimal, formatNumber, formatPercent } from '../../lib/format'
import type { CommentStats } from '../../lib/stats'

function StatCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3.5 sm:px-5 sm:py-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="tabular mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{value}</p>
      <p className="mt-0.5 truncate text-xs text-faint">{sub}</p>
    </div>
  )
}

export function StatCards({ stats }: { stats: CommentStats }) {
  const hasLikes = stats.withLikeData > 0
  const base = hasLikes ? `von ${formatNumber(stats.withLikeData)} mit Like-Daten` : 'ohne API-Abruf'

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard label="Kommentare" value={formatNumber(stats.total)} sub={`davon ${formatNumber(stats.replies)} Antworten`} />
      <StatCard label="Likes gesamt" value={hasLikes ? formatNumber(stats.likeSum) : '–'} sub={base} />
      <StatCard
        label="Ø Likes"
        value={hasLikes ? formatDecimal(stats.likeAvg) : '–'}
        sub={hasLikes ? `Median ${formatCompactDecimal(stats.likeMedian)}` : base}
      />
      <StatCard
        label="Mit ≥ 1 Like"
        value={hasLikes ? formatPercent(stats.hitRate) : '–'}
        sub={hasLikes ? `${formatNumber(stats.hits)} von ${formatNumber(stats.withLikeData)}` : base}
      />
    </div>
  )
}
