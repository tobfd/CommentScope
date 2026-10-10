import { Gauge, Info, RotateCcw, SearchX } from 'lucide-react'
import { useDeferredValue, useMemo, useState } from 'react'
import { Logo } from '../../components/Logo'
import { Button } from '../../components/ui'
import { formatNumber } from '../../lib/format'
import { searchComments, sortComments, type CommentView, type SortDir, type SortKey } from '../../lib/sortSearch'
import { computeStats } from '../../lib/stats'
import type { Dataset } from '../../model/dataset'
import { CommentRow } from './CommentRow'
import { StatCards } from './StatCards'
import { Toolbar } from './Toolbar'

export function CommentsView({ dataset, onReset }: { dataset: Dataset; onReset: () => void }) {
  const views = useMemo<CommentView[]>(
    () =>
      dataset.comments.map((comment) => ({
        comment,
        video: comment.videoId ? dataset.videos.get(comment.videoId) : undefined,
      })),
    [dataset],
  )
  const stats = useMemo(() => computeStats(dataset.comments), [dataset])
  const videosLoaded = dataset.videos.size > 0

  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({
    key: dataset.enriched ? 'likes' : 'date',
    dir: 'desc',
  })

  const visible = useMemo(
    () => sortComments(searchComments(views, deferredQuery), sort.key, sort.dir),
    [views, deferredQuery, sort],
  )

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16">
      <AppBar dataset={dataset} onReset={onReset} />

      <StatCards stats={stats} />

      <p className="mt-3 flex items-start gap-2 text-xs text-faint">
        <Info className="mt-px size-3.5 shrink-0" aria-hidden />
        Creator-Herzen und angepinnte Kommentare liefert die YouTube-API nicht. Für Kommentare unter Community-Posts und
        Playlists gibt es keine Likes.
      </p>

      <div className="sticky top-0 z-10 -mx-4 mt-6 bg-canvas/85 px-4 py-3 backdrop-blur-md">
        <Toolbar
          query={query}
          onQuery={setQuery}
          sortKey={sort.key}
          sortDir={sort.dir}
          onSort={(key, dir) => setSort({ key, dir })}
          shown={visible.length}
          total={views.length}
        />
      </div>

      {visible.length === 0 ? (
        <div className="mt-12 flex flex-col items-center gap-2 text-center text-muted">
          <SearchX className="size-8 text-faint" aria-hidden />
          <p>Keine Treffer für „{deferredQuery.trim()}“.</p>
        </div>
      ) : (
        <ul className="mt-1 space-y-3">
          {visible.map((view) => (
            <li key={view.comment.id}>
              <CommentRow view={view} enriched={dataset.enriched} videosLoaded={videosLoaded} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function AppBar({ dataset, onReset }: { dataset: Dataset; onReset: () => void }) {
  const [confirming, setConfirming] = useState(false)

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 py-5">
      <Logo />
      <div className="flex items-center gap-2">
        {dataset.quotaUsed > 0 && (
          <span
            className="hidden items-center gap-1.5 rounded-lg px-2 text-xs text-faint sm:inline-flex"
            title="In dieser Sitzung verbrauchte Quota-Einheiten (Tageslimit 10.000)"
          >
            <Gauge className="size-3.5" aria-hidden />
            <span className="tabular">{formatNumber(dataset.quotaUsed)}</span> Quota
          </span>
        )}
        {confirming ? (
          <>
            <span className="text-xs text-muted">Daten verwerfen?</span>
            <Button variant="primary" onClick={onReset}>
              Ja, neu importieren
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Abbrechen
            </Button>
          </>
        ) : (
          <Button variant="ghost" onClick={() => setConfirming(true)}>
            <RotateCcw className="size-4" aria-hidden />
            Neuer Import
          </Button>
        )}
      </div>
    </header>
  )
}
