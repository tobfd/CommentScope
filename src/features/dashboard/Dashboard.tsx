import { AlertTriangle, BarChart3, GitMerge, Info, LayoutList, LoaderCircle, SearchX, Video, X } from 'lucide-react'
import { lazy, Suspense, useDeferredValue, useMemo, useState, type ReactNode } from 'react'
import type { RefreshResult } from '../../api/refresh'
import { groupByTarget, sortGroups, type GroupSortKey } from '../../lib/aggregate'
import { cx } from '../../lib/cx'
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
import { hasHistory, likeGrowth, type GrowthWindow } from '../../lib/history'
import { searchComments, sortComments, type CommentView, type SortDir, type SortKey } from '../../lib/sortSearch'
import { computeStats } from '../../lib/stats'
import type { MergeSummary } from '../../lib/merge'
import type { Dataset } from '../../model/dataset'
import type { ImportMode } from '../onboarding/Onboarding'
import type { CommentKind, CommentStatus } from '../../model/types'
import { ByVideoTab } from '../byVideo/ByVideoTab'
import { CommentRow } from '../comments/CommentRow'
import { FilterChips } from '../comments/FilterChips'
import { FilterPanel } from '../comments/FilterPanel'
import { StatCards } from '../comments/StatCards'
import { Toolbar, type SortControl, type SortOption } from '../comments/Toolbar'
import { AppHeader } from './AppHeader'
import { ExportMenu } from './ExportMenu'
import { TABS, useHashTab, type TabId } from './useHashTab'

// Recharts is only loaded when the statistics tab is opened.
const StatsTab = lazy(() => import('../stats/StatsTab'))

const COMMENT_SORTS: SortOption<SortKey>[] = [
  { key: 'likes', label: 'Likes' },
  { key: 'date', label: 'Datum' },
  { key: 'replies', label: 'Antworten', short: 'Antw.' },
  { key: 'length', label: 'Länge' },
]

const GROWTH_SORT: SortOption<SortKey> = { key: 'growth', label: 'Zuwachs', short: 'Zuw.' }

const GROWTH_WINDOWS: { key: GrowthWindow; label: string; badge: string }[] = [
  { key: 'lastFetch', label: 'seit letztem Abruf', badge: 'seit letztem Abruf' },
  { key: '7d', label: '7 Tage', badge: 'in 7 Tagen' },
  { key: '30d', label: '30 Tage', badge: 'in 30 Tagen' },
]

const GROUP_SORTS: SortOption<GroupSortKey>[] = [
  { key: 'likes', label: 'Likes gesamt' },
  { key: 'count', label: 'Anzahl Kommentare', short: 'Anzahl' },
]

const TAB_ICONS: Record<TabId, ReactNode> = {
  kommentare: <LayoutList className="size-4" aria-hidden />,
  statistik: <BarChart3 className="size-4" aria-hidden />,
  videos: <Video className="size-4" aria-hidden />,
}

type Props = {
  dataset: Dataset
  /** Shown when the data could not be stored (IndexedDB blocked or saving failed). */
  storageWarning?: string
  onNewImport: (mode: ImportMode) => void
  onDeleteAll: () => void
  onRefreshed: (result: RefreshResult) => void
  /** Result of the last merge, shown once as a dismissible banner. */
  mergeNotice?: MergeSummary
  onDismissNotice: () => void
}

function countBy<K extends string>(keys: readonly K[], values: K[]): Record<K, number> {
  const counts = Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>
  for (const value of values) counts[value]++
  return counts
}

export function Dashboard({
  dataset,
  storageWarning,
  onNewImport,
  onDeleteAll,
  onRefreshed,
  mergeNotice,
  onDismissNotice,
}: Props) {
  const [growthWindow, setGrowthWindow] = useState<GrowthWindow>('lastFetch')
  const withHistory = useMemo(() => hasHistory(dataset.snapshots), [dataset])
  // Reference time for the 7/30-day windows; fixed per mount, which is precise enough for days.
  const [now] = useState(() => new Date())
  const views = useMemo<CommentView[]>(() => {
    return dataset.comments.map((comment) => {
      const snapshots = dataset.snapshots.get(comment.id)
      return {
        comment,
        video: comment.videoId ? dataset.videos.get(comment.videoId) : undefined,
        snapshots,
        growth: likeGrowth(snapshots, comment, growthWindow, now),
      }
    })
  }, [dataset, growthWindow, now])
  const growthLabel = GROWTH_WINDOWS.find((w) => w.key === growthWindow)?.badge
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
      missingCount: comments.filter((c) => c.missingFromExportSince).length,
    }
  }, [dataset, views])

  const [tab, setTab] = useHashTab()
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [commentSort, setCommentSort] = useState<{ key: SortKey; dir: SortDir }>({
    key: enriched ? 'likes' : 'date',
    dir: 'desc',
  })
  const [groupSort, setGroupSort] = useState<{ key: GroupSortKey; dir: SortDir }>({
    key: enriched ? 'likes' : 'count',
    dir: 'desc',
  })

  // Filters and search apply to every tab; sorting is per tab.
  const selection = useMemo(
    () => searchComments(applyFilters(views, filters), deferredQuery),
    [views, filters, deferredQuery],
  )
  const sortedComments = useMemo(
    () => (tab === 'kommentare' ? sortComments(selection, commentSort.key, commentSort.dir) : []),
    [tab, selection, commentSort],
  )
  const groups = useMemo(
    () => (tab === 'videos' ? sortGroups(groupByTarget(selection), groupSort.key, groupSort.dir) : []),
    [tab, selection, groupSort],
  )

  const stats = useMemo(() => computeStats(selection.map((v) => v.comment)), [selection])
  const chips = useMemo(() => filterChips(filters, facets.channelNames), [filters, facets.channelNames])
  const filterCount = activeFilterCount(filters)
  const narrowed = selection.length !== views.length
  const resetFilters = () => setFilters(EMPTY_FILTERS)

  const commentSortControl: SortControl<SortKey> = {
    options: withHistory ? [...COMMENT_SORTS, GROWTH_SORT] : COMMENT_SORTS,
    ...commentSort,
    onChange: (key, dir) => setCommentSort({ key, dir }),
  }
  const groupSortControl: SortControl<GroupSortKey> = {
    options: GROUP_SORTS,
    ...groupSort,
    onChange: (key, dir) => setGroupSort({ key, dir }),
  }
  const toolbarProps = {
    query,
    onQuery: setQuery,
    // Always counts comments, also on the by-video tab, so the number means the same everywhere.
    shown: selection.length,
    total: views.length,
    filterCount,
    filtersOpen,
    onToggleFilters: () => setFiltersOpen((open) => !open),
  }

  const panel = (
    <FilterPanel
      filters={filters}
      onChange={setFilters}
      onReset={resetFilters}
      channels={facets.channels}
      kindCounts={facets.kindCounts}
      statusCounts={facets.statusCounts}
      dateRange={facets.dateRange}
      missingCount={facets.missingCount}
    />
  )

  const empty = (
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
  )

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16">
      <AppHeader dataset={dataset} onNewImport={onNewImport} onDeleteAll={onDeleteAll} onRefreshed={onRefreshed} />

      {storageWarning && (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-xl bg-warn/10 px-4 py-3 text-sm text-warn">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {storageWarning}
        </p>
      )}

      {mergeNotice && (
        <MergeBanner
          summary={mergeNotice}
          onDismiss={onDismissNotice}
          onShowMissing={() => {
            setFilters({ ...EMPTY_FILTERS, missingOnly: true })
            setTab('kommentare')
            onDismissNotice()
          }}
        />
      )}

      <StatCards stats={stats} />

      <div className="mt-3 space-y-1.5 text-xs text-faint">
        {narrowed && (
          <p className="text-muted">
            Kennzahlen für die Auswahl: <span className="tabular">{formatNumber(selection.length)}</span> von{' '}
            <span className="tabular">{formatNumber(views.length)}</span> Kommentaren
          </p>
        )}
        <p className="flex items-start gap-2">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden />
          Creator-Herzen und angepinnte Kommentare liefert die YouTube-API nicht. Für Kommentare unter Community-Posts
          und Playlists gibt es keine Likes.
        </p>
      </div>

      <div className="mt-6 flex items-center justify-between gap-2 border-b border-line">
        <div role="tablist" aria-label="Ansicht" className="-mb-px flex min-w-0 gap-1 overflow-x-auto">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              onClick={() => setTab(id)}
              className={cx(
                'inline-flex shrink-0 items-center gap-2 border-b-2 px-2.5 py-2.5 text-sm transition-colors sm:px-3',
                tab === id ? 'border-accent font-medium text-fg' : 'border-transparent text-muted hover:text-fg',
              )}
            >
              {/* Icons only from sm up: three labels plus the export button just fit at 375 px. */}
              <span className="hidden sm:inline">{TAB_ICONS[id]}</span>
              {label}
            </button>
          ))}
        </div>
        <ExportMenu views={selection} filters={filters} query={deferredQuery} meta={dataset.meta} narrowed={narrowed} />
      </div>

      <div className="mt-2 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        <aside className="hidden lg:block" aria-label="Filter">
          <div className="sticky top-4 pt-3">{panel}</div>
        </aside>

        <section role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="min-w-0">
          <div className="sticky top-0 z-20 -mx-4 space-y-2.5 bg-canvas/85 px-4 py-3 backdrop-blur-md lg:mx-0 lg:px-0">
            {tab === 'kommentare' ? (
              <Toolbar {...toolbarProps} sort={commentSortControl} />
            ) : tab === 'videos' ? (
              <Toolbar {...toolbarProps} sort={groupSortControl} />
            ) : (
              <Toolbar {...toolbarProps} />
            )}
            <FilterChips chips={chips} filters={filters} onChange={setFilters} onReset={resetFilters} />
          </div>

          {/* Mobile: collapsible panel in normal flow, so it scrolls with the page. */}
          {filtersOpen && <div className="mb-3 rounded-2xl border border-line bg-surface p-4 lg:hidden">{panel}</div>}

          {selection.length === 0 ? (
            empty
          ) : tab === 'kommentare' ? (
            <>
            {withHistory && (
              <GrowthWindowPicker value={growthWindow} onChange={setGrowthWindow} />
            )}
            <ul className="mt-1 space-y-3">
              {sortedComments.map((view) => (
                <li key={view.comment.id}>
                  <CommentRow view={view} enriched={enriched} videosLoaded={videosLoaded} growthLabel={growthLabel} />
                </li>
              ))}
            </ul>
            </>
          ) : tab === 'statistik' ? (
            <Suspense
              fallback={
                <div className="mt-12 flex justify-center">
                  <LoaderCircle className="size-6 animate-spin text-faint" aria-label="Statistik lädt" />
                </div>
              }
            >
              <StatsTab views={selection} history={dataset.snapshots} lastFetchedAt={dataset.meta.lastFetchedAt} />
            </Suspense>
          ) : (
            <ByVideoTab groups={groups} enriched={enriched} videosLoaded={videosLoaded} growthLabel={growthLabel} />
          )}
        </section>
      </div>
    </div>
  )
}

function GrowthWindowPicker({ value, onChange }: { value: GrowthWindow; onChange: (value: GrowthWindow) => void }) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-faint">
      <span>Zuwachs:</span>
      <div role="group" aria-label="Zeitraum für Zuwachs" className="flex rounded-lg border border-line bg-surface p-0.5">
        {GROWTH_WINDOWS.map((w) => (
          <button
            key={w.key}
            type="button"
            aria-pressed={value === w.key}
            onClick={() => onChange(w.key)}
            className={cx('rounded-md px-2.5 py-1', value === w.key ? 'bg-raised font-medium text-fg' : 'text-muted hover:text-fg')}
          >
            {w.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function MergeBanner({
  summary,
  onDismiss,
  onShowMissing,
}: {
  summary: MergeSummary
  onDismiss: () => void
  onShowMissing: () => void
}) {
  const known = summary.unchanged + summary.textChanged
  return (
    <div role="status" className="mb-4 flex items-start gap-3 rounded-xl border border-accent/30 bg-accent-soft px-4 py-3 text-sm">
      <GitMerge className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium">Import zusammengeführt</p>
        <p className="mt-0.5 text-muted">
          <span className="tabular text-fg">{formatNumber(summary.added)}</span> neu ·{' '}
          <span className="tabular text-fg">{formatNumber(summary.unchanged)}</span> unverändert
          {summary.textChanged > 0 && (
            <>
              {' '}
              · <span className="tabular text-fg">{formatNumber(summary.textChanged)}</span> bearbeitet
            </>
          )}{' '}
          · <span className="tabular text-fg">{formatNumber(summary.missing)}</span> nicht mehr im Export
          {summary.returned > 0 && ` · ${formatNumber(summary.returned)} wieder aufgetaucht`}
        </p>
        {known === 0 && (
          <p className="mt-1 text-warn">Kein Kommentar war schon bekannt. Ist es wirklich ein Export desselben Kontos?</p>
        )}
        {summary.missing > 0 && (
          <button type="button" onClick={onShowMissing} className="mt-1 text-accent underline-offset-2 hover:underline">
            Fehlende anzeigen
          </button>
        )}
      </div>
      <button type="button" onClick={onDismiss} aria-label="Hinweis schließen" className="rounded-md p-1 text-faint hover:text-fg">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  )
}
