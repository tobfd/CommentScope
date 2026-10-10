import { ChevronDown, ExternalLink, ListMusic, Megaphone, MessageCircle, ThumbsUp, VideoOff } from 'lucide-react'
import { memo, useMemo, useState } from 'react'
import type { VideoGroup } from '../../lib/aggregate'
import { cx } from '../../lib/cx'
import { formatDateTime, formatNumber } from '../../lib/format'
import { channelUrl, contextUrl } from '../../lib/links'
import { sortComments } from '../../lib/sortSearch'
import { CommentRow } from '../comments/CommentRow'

type Props = {
  groups: VideoGroup[]
  enriched: boolean
  videosLoaded: boolean
  growthLabel?: string
}

/** Renders groups lazily in pages, since there can be a few hundred of them. */
const PAGE = 60

export function ByVideoTab({ groups, enriched, videosLoaded, growthLabel }: Props) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [limit, setLimit] = useState(PAGE)

  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  if (groups.length === 0) {
    return <p className="mt-12 text-center text-muted">Keine Kommentare in der Auswahl.</p>
  }

  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {groups.slice(0, limit).map((group) => (
          <li key={group.key}>
            <GroupCard
              group={group}
              open={expanded.has(group.key)}
              onToggle={() => toggle(group.key)}
              enriched={enriched}
              videosLoaded={videosLoaded}
              growthLabel={growthLabel}
            />
          </li>
        ))}
      </ul>
      {groups.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE)}
          className="w-full rounded-xl border border-line py-2.5 text-sm text-muted hover:border-line-strong hover:text-fg"
        >
          Weitere {formatNumber(Math.min(PAGE, groups.length - limit))} von {formatNumber(groups.length - limit)} anzeigen
        </button>
      )}
    </div>
  )
}

const GroupCard = memo(function GroupCard({
  group,
  open,
  onToggle,
  enriched,
  videosLoaded,
  growthLabel,
}: {
  group: VideoGroup
  open: boolean
  onToggle: () => void
  enriched: boolean
  videosLoaded: boolean
  growthLabel?: string
}) {
  const first = group.views[0]?.comment
  const href = first ? contextUrl(first) : undefined
  const { video } = group
  const title =
    video?.title ??
    (group.kind === 'post'
      ? 'Community-Post'
      : group.kind === 'playlist'
        ? 'Playlist / Album'
        : videosLoaded
          ? 'Video nicht verfügbar'
          : 'Video')
  const hasLikes = group.views.some((v) => v.comment.status === 'ok')
  const sorted = useMemo(() => (open ? sortComments(group.views, 'likes', 'desc') : []), [open, group.views])
  const count = group.views.length

  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-center gap-3 p-3 sm:gap-4 sm:p-4">
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          tabIndex={-1}
          aria-hidden
          className="block aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-raised sm:w-32"
        >
          {video?.thumbnailUrl ? (
            <img src={video.thumbnailUrl} alt="" loading="lazy" decoding="async" width={320} height={180} className="size-full object-cover" />
          ) : (
            <span className="grid size-full place-items-center text-faint">
              {group.kind === 'post' ? (
                <Megaphone className="size-5" />
              ) : group.kind === 'playlist' ? (
                <ListMusic className="size-5" />
              ) : (
                <VideoOff className="size-5" />
              )}
            </span>
          )}
        </a>

        <div className="min-w-0 flex-1">
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="line-clamp-2 font-medium break-words hover:text-accent"
            >
              {title}
            </a>
          ) : (
            <p className="line-clamp-2 font-medium text-faint">{title}</p>
          )}
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-faint">
            {video?.channelTitle && (
              <>
                <a href={channelUrl(video.channelId)} target="_blank" rel="noopener noreferrer" className="hover:text-fg">
                  {video.channelTitle}
                </a>
                <span aria-hidden>·</span>
              </>
            )}
            <span>zuletzt {formatDateTime(group.latest)}</span>
          </p>
          <div className="mt-2 flex items-center gap-4 text-sm">
            <span className="inline-flex items-center gap-1.5 text-fg" title="Likes gesamt">
              <ThumbsUp className="size-4" aria-hidden />
              <span className="tabular font-semibold">{enriched && hasLikes ? formatNumber(group.likes) : '–'}</span>
              <span className="sr-only">Likes gesamt</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-muted" title="Anzahl Kommentare">
              <MessageCircle className="size-4" aria-hidden />
              <span className="tabular">{formatNumber(count)}</span>
              <span className="sr-only">Kommentare</span>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label={open ? 'Kommentare zuklappen' : `${count} ${count === 1 ? 'Kommentar' : 'Kommentare'} anzeigen`}
          className="flex shrink-0 items-center gap-1 self-stretch rounded-lg px-2 text-sm text-muted hover:bg-raised hover:text-fg"
        >
          <span className="tabular hidden sm:inline">{count}</span>
          <ChevronDown className={cx('size-5 transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
      </div>

      {open && (
        <ul className="space-y-2 border-t border-line bg-canvas/40 p-2 sm:p-3">
          {sorted.map((view) => (
            <li key={view.comment.id}>
              <CommentRow view={view} enriched={enriched} videosLoaded={videosLoaded} growthLabel={growthLabel} />
            </li>
          ))}
          {href && (
            <li className="pt-1 text-right">
              <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-fg">
                <ExternalLink className="size-3.5" aria-hidden />
                {group.kind === 'post' ? 'Post' : group.kind === 'playlist' ? 'Playlist' : 'Video'} auf YouTube öffnen
              </a>
            </li>
          )}
        </ul>
      )}
    </article>
  )
})
