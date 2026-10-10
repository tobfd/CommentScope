// Pure aggregations for the stats and by-video views. All "likes" numbers only use comments
// with like data (status `ok`); everything else would silently count as 0.
import type { Comment, Video } from '../model/types'
import type { CommentView, SortDir } from './sortSearch'
import { median } from './stats'

/** Buckets with fewer comments than this are flagged as not meaningful. */
export const MIN_SAMPLE = 5

const hasLikes = (c: Comment): boolean => c.status === 'ok'
const likesOf = (c: Comment): number => c.likeCount ?? 0

// ---------------------------------------------------------------------------------------
// Per month

export type MonthPoint = {
  /** `YYYY-MM` in local time. */
  month: string
  comments: number
  likes: number
}

function localParts(iso: string, timeZone?: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).formatToParts(new Date(iso))
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? ''
  return { year: get('year'), month: get('month'), weekday: get('weekday'), hour: Number(get('hour')) }
}

function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}

/** Comments and likes per local month, with empty months filled in as 0. */
export function monthlySeries(comments: readonly Comment[], timeZone?: string): MonthPoint[] {
  const byMonth = new Map<string, MonthPoint>()
  for (const c of comments) {
    const { year, month } = localParts(c.createdAt, timeZone)
    const key = `${year}-${month}`
    const point = byMonth.get(key) ?? { month: key, comments: 0, likes: 0 }
    point.comments++
    if (hasLikes(c)) point.likes += likesOf(c)
    byMonth.set(key, point)
  }
  const keys = [...byMonth.keys()].sort()
  const first = keys[0]
  const last = keys.at(-1)
  if (!first || !last) return []
  const series: MonthPoint[] = []
  for (let m = first; m <= last; m = nextMonth(m)) {
    series.push(byMonth.get(m) ?? { month: m, comments: 0, likes: 0 })
  }
  return series
}

// ---------------------------------------------------------------------------------------
// Weekday / hour

export type TimeBucket = {
  key: string
  label: string
  /** Comments with like data in this bucket. */
  n: number
  mean: number
  median: number
  max: number
  lowSample: boolean
}

const WEEKDAYS = [
  ['Mon', 'Mo'],
  ['Tue', 'Di'],
  ['Wed', 'Mi'],
  ['Thu', 'Do'],
  ['Fri', 'Fr'],
  ['Sat', 'Sa'],
  ['Sun', 'So'],
] as const

function toBucket(key: string, label: string, likes: number[]): TimeBucket {
  const n = likes.length
  return {
    key,
    label,
    n,
    mean: n ? likes.reduce((a, b) => a + b, 0) / n : 0,
    median: median(likes),
    max: n ? Math.max(...likes) : 0,
    lowSample: n < MIN_SAMPLE,
  }
}

/** Like statistics per local weekday (Monday first) or hour of day (0–23). */
export function timeBuckets(comments: readonly Comment[], by: 'weekday' | 'hour', timeZone?: string): TimeBucket[] {
  const groups = new Map<string, number[]>()
  for (const c of comments) {
    if (!hasLikes(c)) continue
    const parts = localParts(c.createdAt, timeZone)
    const key = by === 'weekday' ? parts.weekday : String(parts.hour)
    const list = groups.get(key) ?? []
    list.push(likesOf(c))
    groups.set(key, list)
  }
  if (by === 'weekday') return WEEKDAYS.map(([key, label]) => toBucket(key, label, groups.get(key) ?? []))
  return Array.from({ length: 24 }, (_, h) => toBucket(String(h), String(h), groups.get(String(h)) ?? []))
}

// ---------------------------------------------------------------------------------------
// Channels

export type ChannelStat = { channelId: string; title: string; comments: number; likes: number }

/** Top channels by comment count and by likes received (ties: alphabetical). */
export function channelRanking(views: readonly CommentView[], limit = 10) {
  const byId = new Map<string, ChannelStat>()
  for (const { comment, video } of views) {
    if (!video?.channelId) continue
    const stat = byId.get(video.channelId) ?? {
      channelId: video.channelId,
      title: video.channelTitle || video.channelId,
      comments: 0,
      likes: 0,
    }
    stat.comments++
    if (hasLikes(comment)) stat.likes += likesOf(comment)
    byId.set(video.channelId, stat)
  }
  const all = [...byId.values()]
  const byTitle = (a: ChannelStat, b: ChannelStat) => a.title.localeCompare(b.title, 'de')
  return {
    byComments: [...all].sort((a, b) => b.comments - a.comments || byTitle(a, b)).slice(0, limit),
    byLikes: all
      .filter((c) => c.likes > 0)
      .sort((a, b) => b.likes - a.likes || byTitle(a, b))
      .slice(0, limit),
  }
}

/** The most-liked comments (only comments with like data and at least one like). */
export function topComments(views: readonly CommentView[], limit = 10): CommentView[] {
  return views
    .filter((v) => hasLikes(v.comment) && likesOf(v.comment) > 0)
    .sort((a, b) => likesOf(b.comment) - likesOf(a.comment) || b.comment.createdAt.localeCompare(a.comment.createdAt))
    .slice(0, limit)
}

// ---------------------------------------------------------------------------------------
// By video

export type GroupKind = 'video' | 'post' | 'playlist'

export type VideoGroup = {
  /** Stable key, e.g. `video:abc`, `post:xyz`. */
  key: string
  kind: GroupKind
  /** Video, post or playlist ID. */
  targetId: string
  video?: Video
  views: CommentView[]
  likes: number
  /** Newest comment in the group, ISO. */
  latest: string
}

export type GroupSortKey = 'likes' | 'count'

/** Groups comments by what they were written on: video, community post or playlist. */
export function groupByTarget(views: readonly CommentView[]): VideoGroup[] {
  const groups = new Map<string, VideoGroup>()
  for (const view of views) {
    const { comment } = view
    const [kind, targetId]: [GroupKind, string | undefined] = comment.postId
      ? ['post', comment.postId]
      : comment.videoId
        ? ['video', comment.videoId]
        : ['playlist', comment.playlistId]
    if (!targetId) continue
    const key = `${kind}:${targetId}`
    const group = groups.get(key) ?? { key, kind, targetId, video: view.video, views: [], likes: 0, latest: '' }
    group.views.push(view)
    if (hasLikes(comment)) group.likes += likesOf(comment)
    if (comment.createdAt > group.latest) group.latest = comment.createdAt
    groups.set(key, group)
  }
  return [...groups.values()]
}

export function sortGroups(groups: readonly VideoGroup[], key: GroupSortKey, dir: SortDir): VideoGroup[] {
  const sign = dir === 'asc' ? 1 : -1
  const value = (g: VideoGroup) => (key === 'likes' ? g.likes : g.views.length)
  return [...groups].sort(
    (a, b) => (value(a) - value(b)) * sign || b.latest.localeCompare(a.latest) || a.key.localeCompare(b.key),
  )
}
