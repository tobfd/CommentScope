import type { CommentKind, CommentStatus } from '../model/types'
import { formatNumber } from './format'
import { KIND_LABEL, STATUS_LABEL } from './labels'
import type { CommentView } from './sortSearch'

export type Filters = {
  /** Inclusive local date, `YYYY-MM-DD`. */
  from?: string
  /** Inclusive local date, `YYYY-MM-DD`. */
  to?: string
  minLikes?: number
  maxLikes?: number
  /** Empty = all kinds. */
  kinds: CommentKind[]
  /** Empty = all statuses. */
  statuses: CommentStatus[]
  /** Empty = all channels. */
  channelIds: string[]
  /** Only comments that are no longer in the latest Takeout export. */
  missingOnly?: boolean
}

export const EMPTY_FILTERS: Filters = { kinds: [], statuses: [], channelIds: [] }

/** Local calendar date of an ISO timestamp as `YYYY-MM-DD` (en-CA happens to use that format). */
export function localDate(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(
    new Date(iso),
  )
}

function likesFilterActive(filters: Filters): boolean {
  return filters.minLikes !== undefined || filters.maxLikes !== undefined
}

/**
 * Applies all filters. Comments without like data are excluded as soon as a likes bound is
 * set; comments without a channel (posts, playlists, deleted videos) as soon as a channel is.
 */
export function applyFilters(views: readonly CommentView[], filters: Filters, timeZone?: string): CommentView[] {
  const kinds = new Set(filters.kinds)
  const statuses = new Set(filters.statuses)
  const channels = new Set(filters.channelIds)
  const checkLikes = likesFilterActive(filters)

  return views.filter(({ comment, video }) => {
    if (kinds.size && !kinds.has(comment.kind)) return false
    if (statuses.size && !statuses.has(comment.status)) return false
    if (channels.size && !(video && channels.has(video.channelId))) return false
    if (filters.missingOnly && !comment.missingFromExportSince) return false

    if (filters.from || filters.to) {
      const day = localDate(comment.createdAt, timeZone)
      if (filters.from && day < filters.from) return false
      if (filters.to && day > filters.to) return false
    }

    if (checkLikes) {
      if (comment.status !== 'ok') return false
      const likes = comment.likeCount ?? 0
      if (filters.minLikes !== undefined && likes < filters.minLikes) return false
      if (filters.maxLikes !== undefined && likes > filters.maxLikes) return false
    }
    return true
  })
}

export function activeFilterCount(filters: Filters): number {
  return (
    (filters.from || filters.to ? 1 : 0) +
    (likesFilterActive(filters) ? 1 : 0) +
    filters.kinds.length +
    filters.statuses.length +
    filters.channelIds.length +
    (filters.missingOnly ? 1 : 0)
  )
}

export type FilterChip = {
  id: string
  label: string
  /** Returns the filters without this chip's condition. */
  remove: (filters: Filters) => Filters
}

function formatDay(day: string): string {
  const [y, m, d] = day.split('-')
  return `${d}.${m}.${y}`
}

/** One removable chip per active condition, in a stable order. */
export function filterChips(filters: Filters, channelNames: ReadonlyMap<string, string>): FilterChip[] {
  const chips: FilterChip[] = []

  if (filters.from || filters.to) {
    const label =
      filters.from && filters.to
        ? `${formatDay(filters.from)} – ${formatDay(filters.to)}`
        : filters.from
          ? `ab ${formatDay(filters.from)}`
          : `bis ${formatDay(filters.to as string)}`
    chips.push({ id: 'date', label, remove: (f) => ({ ...f, from: undefined, to: undefined }) })
  }

  if (likesFilterActive(filters)) {
    const { minLikes: min, maxLikes: max } = filters
    const label =
      min !== undefined && max !== undefined
        ? `${formatNumber(min)}–${formatNumber(max)} Likes`
        : min !== undefined
          ? `≥ ${formatNumber(min)} Likes`
          : `≤ ${formatNumber(max as number)} Likes`
    chips.push({ id: 'likes', label, remove: (f) => ({ ...f, minLikes: undefined, maxLikes: undefined }) })
  }

  for (const kind of filters.kinds) {
    chips.push({
      id: `kind:${kind}`,
      label: KIND_LABEL[kind],
      remove: (f) => ({ ...f, kinds: f.kinds.filter((k) => k !== kind) }),
    })
  }
  for (const status of filters.statuses) {
    chips.push({
      id: `status:${status}`,
      label: STATUS_LABEL[status],
      remove: (f) => ({ ...f, statuses: f.statuses.filter((s) => s !== status) }),
    })
  }
  if (filters.missingOnly) {
    chips.push({ id: 'missing', label: 'Nicht mehr im Export', remove: (f) => ({ ...f, missingOnly: undefined }) })
  }
  for (const channelId of filters.channelIds) {
    chips.push({
      id: `channel:${channelId}`,
      label: channelNames.get(channelId) ?? channelId,
      remove: (f) => ({ ...f, channelIds: f.channelIds.filter((c) => c !== channelId) }),
    })
  }
  return chips
}

export type ChannelOption = { channelId: string; title: string; count: number }

/** Channels of all commented videos, most comments first. */
export function channelOptions(views: readonly CommentView[]): ChannelOption[] {
  const byId = new Map<string, ChannelOption>()
  for (const { video } of views) {
    if (!video?.channelId) continue
    const option = byId.get(video.channelId)
    if (option) option.count++
    else byId.set(video.channelId, { channelId: video.channelId, title: video.channelTitle || video.channelId, count: 1 })
  }
  return [...byId.values()].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title, 'de'))
}

/** Parses a number input; empty or invalid input means "no bound". */
export function parseBound(value: string): number | undefined {
  if (value.trim() === '') return undefined
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : undefined
}
