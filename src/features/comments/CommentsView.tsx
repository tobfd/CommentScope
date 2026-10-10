import { AlertTriangle, Info, SearchX } from 'lucide-react'
import { useDeferredValue, useMemo, useState } from 'react'
import {
  activeFilterCount,
  applyFilters,
  channelOptions,
  EMPTY_FILTERS,
  filterChips,
  localDate,
  type Filters,
} from '../../lib/filters'
import { formatNumber } from '../../lib/format'
import { searchComments, sortComments, type CommentView, type SortDir, type SortKey } from '../../lib/sortSearch'
import { computeStats } from '../../lib/stats'
import type { Dataset } from '../../model/dataset'
import type { CommentKind, CommentStatus } from '../../model/types'
import { AppHeader } from './AppHeader'
import { CommentRow } from './CommentRow'
import { FilterChips } from './FilterChips'
import { FilterPanel } from './FilterPanel'
import { StatCards } from './StatCards'
import { Toolbar } from './Toolbar'

type Props = {
  dataset: Dataset
  /** Shown when the data could not be stored (IndexedDB blocked or saving failed). */
  storageWarning?: string
  onNewImport: () => void
  onDeleteAll: () => void
}

function countBy<K extends string>(keys: readonly K[], values: K[]): Record<K, number> {
  const counts = Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>
  for (const value of values) counts[value]++
  return counts
}

export function CommentsView({ dataset, storageWarning, onNewImport, onDeleteAll }: Props) {
  const views = useMemo<CommentView[]>(
    () =>
      dataset.comments.map((comment) => ({
        comment,
        video: comment.videoId ? dataset.videos.get(comment.videoId) : undefined,
      })),
    [dataset],
  )
  const videosLoaded = dataset.videos.size > 0
  const enriched = dataset.meta.enriched

  // Facet data over all comments (independent of the current filters).
  const facets = useMemo(() => {
    const comments = dataset.comments
    const first = comments[0]
    const last = comments.at(-1)
    const channels = channelOptions(views)
    return {
      channels,
      channelNames: new Map(channels.map((c) => [c.channelId, c.title])),
      kindCounts: countBy<CommentKind>(['video', 'reply', 'post', 'playlist'], comments.map((c) => c.kind)),
      statusCounts: countBy<CommentStatus>(
        ['ok', 'pending', 'unavailable', 'unsupported', 'error'],
        comments.map((c) => c.status),
      ),
      dateRange: first && last ? { min: localDate(first.createdAt), max: localDate(last.createdAt) } : undefined,
    }
  }, [dataset, views])

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: enriched ? 'likes' : 'date', dir: 'desc' })

  const visible = useMemo(
    () => sortComments(searchComments(applyFilters(views, filters), deferredQuery), sort.key, sort.dir),
    [views, filters, deferredQuery, sort],
  )
  const stats = useMemo(() => computeStats(visible.map((v) => v.comment)), [visible])
  const chips = useMemo(() => filterChips(filters, facets.channelNames), [filters, facets.channelNames])
  const filterCount = activeFilterCount(filters)
  const narrowed = visible.length !== views.length
  const resetFilters = () => setFilters(EMPTY_FILTERS)

  const panel = (
    <FilterPanel
      filters={filters}
      onChange={setFilters}
      onReset={resetFilters}
      channels={facets.channels}
      kindCounts={facets.kindCounts}
      statusCounts={facets.statusCounts}
      dateRange={facets.dateRange}
    />
  )

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16">
      <AppHeader dataset={dataset} onNewImport={onNewImport} onDeleteAll={onDeleteAll} />

      {storageWarning && (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-xl bg-warn/10 px-4 py-3 text-sm text-warn">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {storageWarning}
        </p>
      )}

      <StatCards stats={stats} />

      <div className="mt-3 space-y-1.5 text-xs text-faint">
        {narrowed && (
          <p className="text-muted">
            Kennzahlen für die Auswahl: <span className="tabular">{formatNumber(visible.length)}</span> von{' '}
            <span className="tabular">{formatNumber(views.length)}</span> Kommentaren
          </p>
        )}
        <p className="flex items-start gap-2">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden />
          Creator-Herzen und angepinnte Kommentare liefert die YouTube-API nicht. Für Kommentare unter Community-Posts
          und Playlists gibt es keine Likes.
        </p>
      </div>

      <div className="mt-6 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        <aside className="hidden lg:block" aria-label="Filter">
          <div className="sticky top-4 pt-3">{panel}</div>
        </aside>

        <section aria-label="Kommentare" className="min-w-0">
          <div className="sticky top-0 z-20 -mx-4 space-y-2.5 bg-canvas/85 px-4 py-3 backdrop-blur-md lg:mx-0 lg:px-0">
            <Toolbar
              query={query}
              onQuery={setQuery}
              sortKey={sort.key}
              sortDir={sort.dir}
              onSort={(key, dir) => setSort({ key, dir })}
              shown={visible.length}
              total={views.length}
              filterCount={filterCount}
              filtersOpen={filtersOpen}
              onToggleFilters={() => setFiltersOpen((open) => !open)}
            />
            <FilterChips chips={chips} filters={filters} onChange={setFilters} onReset={resetFilters} />
          </div>

          {/* Mobile: collapsible panel in normal flow, so it scrolls with the page. */}
          {filtersOpen && <div className="mb-3 rounded-2xl border border-line bg-surface p-4 lg:hidden">{panel}</div>}

          {visible.length === 0 ? (
            <div className="mt-12 flex flex-col items-center gap-3 text-center text-muted">
              <SearchX className="size-8 text-faint" aria-hidden />
              <p>
                {deferredQuery.trim()
                  ? `Keine Treffer für „${deferredQuery.trim()}“${filterCount ? ' mit den aktiven Filtern' : ''}.`
                  : 'Keine Kommentare passen zu den Filtern.'}
              </p>
              {filterCount > 0 && (
                <button type="button" onClick={resetFilters} className="text-sm text-accent hover:underline">
                  Filter zurücksetzen
                </button>
              )}
            </div>
          ) : (
            <ul className="mt-1 space-y-3">
              {visible.map((view) => (
                <li key={view.comment.id}>
                  <CommentRow view={view} enriched={enriched} videosLoaded={videosLoaded} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
