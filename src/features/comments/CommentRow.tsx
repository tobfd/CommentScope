import { ExternalLink, ListMusic, MessageCircle, Megaphone, ThumbsUp, VideoOff } from 'lucide-react'
import { memo, type ReactNode } from 'react'
import { Sparkline } from '../../components/Sparkline'
import { Badge, type Tone } from '../../components/ui'
import { cx } from '../../lib/cx'
import { formatDateTime, formatNumber } from '../../lib/format'
import { sparkline } from '../../lib/history'
import { KIND_LABEL, STATUS_HINT, STATUS_LABEL } from '../../lib/labels'
import { channelUrl, commentUrl, contextUrl } from '../../lib/links'
import type { CommentView } from '../../lib/sortSearch'
import type { CommentStatus } from '../../model/types'
import { ExpandableText } from './ExpandableText'
import { RichText } from './RichText'

const STATUS_TONE: Record<CommentStatus, Tone> = {
  ok: 'ok',
  pending: 'neutral',
  unavailable: 'warn',
  unsupported: 'info',
  error: 'danger',
}

const LINK_PROPS = { target: '_blank', rel: 'noopener noreferrer' } as const

type RowProps = {
  view: CommentView
  /** False when the user skipped the API: "pending" is then the normal state, not worth a badge. */
  enriched: boolean
  /** False when no video metadata was fetched (API skipped or run aborted early). */
  videosLoaded: boolean
  /** Describes the growth window for the "+N" badge, e.g. "seit letztem Abruf". */
  growthLabel?: string
}

export const CommentRow = memo(function CommentRow({ view, enriched, videosLoaded, growthLabel }: RowProps) {
  const { comment } = view
  const href = commentUrl(comment)
  const context = contextUrl(comment)
  const hasLikes = comment.status === 'ok'
  const spark = hasLikes ? sparkline(view.snapshots, comment.lastFetchedAt) : undefined
  const growth = view.growth

  return (
    <article className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-3 rounded-2xl border border-line bg-surface p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4 sm:p-4">
      <Thumbnail view={view} href={context} />

      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-faint">
          <Badge tone={comment.kind === 'reply' ? 'accent' : 'neutral'}>{KIND_LABEL[comment.kind]}</Badge>
          {comment.status !== 'ok' && (enriched || comment.status !== 'pending') && (
            <Badge tone={STATUS_TONE[comment.status]} title={STATUS_HINT[comment.status]}>
              {STATUS_LABEL[comment.status]}
            </Badge>
          )}
          {comment.missingFromExportSince && (
            <Badge
              tone="warn"
              title={`Seit dem Import vom ${formatDateTime(comment.missingFromExportSince)} nicht mehr im Takeout-Export, vermutlich gelöscht.`}
            >
              Nicht mehr im Export
            </Badge>
          )}
          {growth !== undefined && growth !== 0 && (
            <Badge tone={growth > 0 ? 'ok' : 'neutral'} title={`Likes ${growthLabel ?? ''}`.trim()}>
              {growth > 0 ? '+' : '−'}
              {formatNumber(Math.abs(growth))} {growthLabel}
            </Badge>
          )}
          <time dateTime={comment.createdAt} className="tabular ml-0.5">
            {formatDateTime(comment.createdAt)}
          </time>
        </div>

        <ExpandableText>
          <RichText segments={comment.segments} fallback={comment.text} />
        </ExpandableText>

        <ContextLine view={view} href={context} videosLoaded={videosLoaded} />
      </div>

      <div className="col-span-2 flex items-center gap-4 border-t border-line pt-2.5 sm:col-span-1 sm:flex-col sm:items-end sm:justify-between sm:border-t-0 sm:pt-0">
        <div className="flex items-center gap-4 sm:flex-col sm:items-end sm:gap-1.5">
          <Metric
            icon={<ThumbsUp className="size-4" aria-hidden />}
            value={hasLikes ? (comment.likeCount ?? 0) : undefined}
            label="Likes"
            emptyHint={STATUS_HINT[comment.status]}
            strong
          />
          {spark && <Sparkline points={spark} />}
          {comment.replyCount !== undefined && (
            <Metric icon={<MessageCircle className="size-4" aria-hidden />} value={comment.replyCount} label="Antworten" />
          )}
        </div>
        {href && (
          <a
            href={href}
            {...LINK_PROPS}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:text-fg sm:ml-0"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            Auf YouTube öffnen
          </a>
        )}
      </div>
    </article>
  )
})

function Metric({
  icon,
  value,
  label,
  emptyHint,
  strong = false,
}: {
  icon: ReactNode
  value: number | undefined
  label: string
  emptyHint?: string
  strong?: boolean
}) {
  return (
    <span
      className={cx('inline-flex items-center gap-1.5', value === undefined ? 'text-faint' : strong ? 'text-fg' : 'text-muted')}
      title={value === undefined ? emptyHint : `${formatNumber(value)} ${label}`}
    >
      {icon}
      <span className={cx('tabular', strong && 'text-base font-semibold')}>
        {value === undefined ? '–' : formatNumber(value)}
      </span>
      <span className="sr-only">{label}</span>
    </span>
  )
}

function Thumbnail({ view, href }: { view: CommentView; href?: string }) {
  const { comment, video } = view
  const box = 'block aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-raised sm:w-40'

  const inner = video?.thumbnailUrl ? (
    <img
      src={video.thumbnailUrl}
      alt=""
      loading="lazy"
      decoding="async"
      width={320}
      height={180}
      className="size-full object-cover transition-transform duration-300 group-hover/thumb:scale-105"
    />
  ) : (
    <span className="grid size-full place-items-center text-faint">
      {comment.postId ? (
        <Megaphone className="size-6" aria-hidden />
      ) : comment.playlistId ? (
        <ListMusic className="size-6" aria-hidden />
      ) : (
        <VideoOff className="size-6" aria-hidden />
      )}
    </span>
  )

  if (!href) return <span className={box}>{inner}</span>
  return (
    <a href={href} {...LINK_PROPS} className={cx(box, 'group/thumb')} tabIndex={-1} aria-hidden>
      {inner}
    </a>
  )
}

function ContextLine({ view, href, videosLoaded }: { view: CommentView; href?: string; videosLoaded: boolean }) {
  const { comment, video } = view

  const title = video?.title
    ? video.title
    : comment.postId
      ? 'Community-Post'
      : comment.playlistId
        ? 'Playlist / Album'
        : videosLoaded
          ? 'Video nicht verfügbar'
          : 'Zum Video'
  // A missing video is only "unavailable" if video metadata was actually fetched.
  const linked = href && (video?.title || !comment.videoId || !videosLoaded)

  return (
    <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-sm text-muted">
      {linked ? (
        <a href={href} {...LINK_PROPS} className="min-w-0 truncate font-medium text-fg/90 hover:text-accent">
          {title}
        </a>
      ) : (
        <span className="text-faint">{title}</span>
      )}
      {video?.channelTitle && (
        <>
          <span className="text-faint" aria-hidden>
            ·
          </span>
          <a
            href={channelUrl(video.channelId)}
            {...LINK_PROPS}
            className="truncate hover:text-fg"
          >
            {video.channelTitle}
          </a>
        </>
      )}
    </p>
  )
}
