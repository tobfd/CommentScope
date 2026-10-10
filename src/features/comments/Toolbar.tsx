import { ArrowDownWideNarrow, ArrowUpNarrowWide, Search, SlidersHorizontal, X } from 'lucide-react'
import { cx } from '../../lib/cx'
import { formatNumber } from '../../lib/format'
import type { SortDir, SortKey } from '../../lib/sortSearch'

/** `short` is used on phones, where four full labels plus two icon buttons do not fit. */
const SORT_OPTIONS: { key: SortKey; label: string; short?: string }[] = [
  { key: 'likes', label: 'Likes' },
  { key: 'date', label: 'Datum' },
  { key: 'replies', label: 'Antworten', short: 'Antw.' },
  { key: 'length', label: 'Länge' },
]

type Props = {
  query: string
  onQuery: (query: string) => void
  sortKey: SortKey
  sortDir: SortDir
  onSort: (key: SortKey, dir: SortDir) => void
  shown: number
  total: number
  /** Mobile only: toggles the collapsible filter panel. */
  filterCount: number
  filtersOpen: boolean
  onToggleFilters: () => void
}

export function Toolbar({
  query,
  onQuery,
  sortKey,
  sortDir,
  onSort,
  shown,
  total,
  filterCount,
  filtersOpen,
  onToggleFilters,
}: Props) {
  return (
    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Kommentare durchsuchen …"
          title="Sucht in Kommentartext, Videotitel und Kanalname"
          aria-label="Suche"
          className="w-full rounded-xl border border-line bg-surface py-2.5 pr-24 pl-9 text-sm placeholder:text-faint focus:border-accent focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
          <span className="tabular text-xs text-faint" aria-live="polite">
            {shown === total ? formatNumber(total) : `${formatNumber(shown)}/${formatNumber(total)}`}
          </span>
          {query && (
            <button
              type="button"
              onClick={() => onQuery('')}
              aria-label="Suche leeren"
              className="rounded-md p-1 text-faint hover:text-fg"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleFilters}
          aria-expanded={filtersOpen}
          aria-label={filterCount ? `Filter, ${filterCount} aktiv` : 'Filter'}
          className={cx(
            'relative rounded-xl border p-2.5 transition-colors lg:hidden',
            filtersOpen || filterCount
              ? 'border-accent/50 bg-accent-soft text-accent'
              : 'border-line bg-surface text-muted hover:text-fg',
          )}
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          {filterCount > 0 && (
            <span className="tabular absolute -top-1.5 -right-1.5 grid size-4.5 place-items-center rounded-full bg-accent text-[10px] font-semibold text-canvas">
              {filterCount}
            </span>
          )}
        </button>
        <div role="group" aria-label="Sortieren nach" className="flex min-w-0 flex-1 rounded-xl border border-line bg-surface p-1">
          {SORT_OPTIONS.map(({ key, label, short }) => (
            <button
              key={key}
              type="button"
              aria-pressed={sortKey === key}
              onClick={() => onSort(key, key === sortKey ? sortDir : 'desc')}
              className={cx(
                'flex-1 rounded-lg px-1.5 py-1.5 text-sm whitespace-nowrap transition-colors sm:px-3',
                sortKey === key ? 'bg-raised font-medium text-fg' : 'text-muted hover:text-fg',
              )}
            >
              {short ? (
                <>
                  <span className="sm:hidden" aria-hidden>
                    {short}
                  </span>
                  <span className="max-sm:sr-only">{label}</span>
                </>
              ) : (
                label
              )}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => onSort(sortKey, sortDir === 'desc' ? 'asc' : 'desc')}
          aria-label={sortDir === 'desc' ? 'Absteigend sortiert, umschalten' : 'Aufsteigend sortiert, umschalten'}
          title={sortDir === 'desc' ? 'Absteigend' : 'Aufsteigend'}
          className="rounded-xl border border-line bg-surface p-2.5 text-muted transition-colors hover:text-fg"
        >
          {sortDir === 'desc' ? (
            <ArrowDownWideNarrow className="size-4" aria-hidden />
          ) : (
            <ArrowUpNarrowWide className="size-4" aria-hidden />
          )}
        </button>
      </div>
    </div>
  )
}
