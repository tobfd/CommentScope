// Like history: snapshots are only written when a value changed, so "the value at time t"
// is always the newest snapshot at or before t.
import type { Comment, LikeSnapshot } from '../model/types'

export type SnapshotHistory = ReadonlyMap<string, readonly LikeSnapshot[]>

/** Groups snapshots by comment, oldest first. */
export function groupSnapshots(snapshots: readonly LikeSnapshot[]): Map<string, LikeSnapshot[]> {
  const byComment = new Map<string, LikeSnapshot[]>()
  for (const snapshot of snapshots) {
    const list = byComment.get(snapshot.commentId)
    if (list) list.push(snapshot)
    else byComment.set(snapshot.commentId, [snapshot])
  }
  for (const list of byComment.values()) list.sort((a, b) => a.at.localeCompare(b.at))
  return byComment
}

/**
 * Snapshots to store after a fetch. A comment gets one if it was fetched successfully after its
 * newest snapshot and its like or reply count differs from that snapshot (or it has none yet).
 * The snapshot time is the comment's `lastFetchedAt`, i.e. the run that observed the values.
 */
export function snapshotsForRun(history: SnapshotHistory, comments: readonly Comment[]): LikeSnapshot[] {
  const result: LikeSnapshot[] = []
  for (const comment of comments) {
    if (comment.status !== 'ok' || comment.likeCount === undefined || !comment.lastFetchedAt) continue
    const last = history.get(comment.id)?.at(-1)
    if (last && last.at >= comment.lastFetchedAt) continue
    if (last && last.likeCount === comment.likeCount && last.replyCount === comment.replyCount) continue
    const snapshot: LikeSnapshot = { commentId: comment.id, at: comment.lastFetchedAt, likeCount: comment.likeCount }
    if (comment.replyCount !== undefined) snapshot.replyCount = comment.replyCount
    result.push(snapshot)
  }
  return result
}

/** Returns a new history with `added` appended (input is not mutated). */
export function appendSnapshots(history: SnapshotHistory, added: readonly LikeSnapshot[]): Map<string, LikeSnapshot[]> {
  const next = new Map<string, LikeSnapshot[]>()
  for (const [id, list] of history) next.set(id, [...list])
  for (const snapshot of added) {
    const list = next.get(snapshot.commentId)
    if (list) list.push(snapshot)
    else next.set(snapshot.commentId, [snapshot])
  }
  for (const list of next.values()) list.sort((a, b) => a.at.localeCompare(b.at))
  return next
}

export type GrowthWindow = 'lastFetch' | '7d' | '30d'

const WINDOW_DAYS: Record<Exclude<GrowthWindow, 'lastFetch'>, number> = { '7d': 7, '30d': 30 }
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Like growth of a comment.
 * - `lastFetch`: change between the previous and the latest fetch of this comment.
 * - `7d` / `30d`: change since the value at `now - window`; if the history starts later, since
 *   the first observation.
 * Returns `undefined` when there is nothing to compare (no like data or a single observation).
 */
export function likeGrowth(
  snapshots: readonly LikeSnapshot[] | undefined,
  comment: Comment,
  window: GrowthWindow,
  now: Date,
): number | undefined {
  if (comment.status !== 'ok' || !snapshots?.length || !comment.lastFetchedAt) return undefined
  const first = snapshots[0] as LikeSnapshot
  const last = snapshots.at(-1) as LikeSnapshot
  // Only one observation so far: no growth to report yet.
  if (snapshots.length === 1 && comment.lastFetchedAt <= first.at) return undefined

  if (window === 'lastFetch') {
    // The newest snapshot was not written by the latest fetch: nothing changed in that fetch.
    if (last.at !== comment.lastFetchedAt) return 0
    const previous = snapshots.at(-2)
    return previous ? last.likeCount - previous.likeCount : undefined
  }

  const since = new Date(now.getTime() - WINDOW_DAYS[window] * DAY_MS).toISOString()
  const base = valueAt(snapshots, since) ?? first
  return last.likeCount - base.likeCount
}

/** Newest snapshot at or before `at`. */
export function valueAt(snapshots: readonly LikeSnapshot[], at: string): LikeSnapshot | undefined {
  let found: LikeSnapshot | undefined
  for (const snapshot of snapshots) {
    if (snapshot.at > at) break
    found = snapshot
  }
  return found
}

export type SparkPoint = { t: number; v: number }

/**
 * Points for a sparkline: one per snapshot, plus the last value carried forward to
 * the latest fetch. `undefined` with fewer than two snapshots.
 */
export function sparkline(snapshots: readonly LikeSnapshot[] | undefined, lastFetchedAt?: string): SparkPoint[] | undefined {
  if (!snapshots || snapshots.length < 2) return undefined
  const points = snapshots.map((s) => ({ t: Date.parse(s.at), v: s.likeCount }))
  const last = snapshots.at(-1) as LikeSnapshot
  if (lastFetchedAt && lastFetchedAt > last.at) points.push({ t: Date.parse(lastFetchedAt), v: last.likeCount })
  return points
}

export type TotalPoint = { at: string; likes: number }

/**
 * Sum of likes of the given comments at every point in time where any of them changed, plus
 * `until` (the latest fetch). Comments count 0 before their first snapshot.
 */
export function totalLikesOverTime(history: SnapshotHistory, commentIds: Iterable<string>, until?: string): TotalPoint[] {
  const lists: (readonly LikeSnapshot[])[] = []
  const times = new Set<string>()
  for (const id of commentIds) {
    const list = history.get(id)
    if (!list?.length) continue
    lists.push(list)
    for (const s of list) times.add(s.at)
  }
  if (until && times.size > 0) times.add(until)
  return [...times].sort().map((at) => ({
    at,
    likes: lists.reduce((sum, list) => sum + (valueAt(list, at)?.likeCount ?? 0), 0),
  }))
}

/** True if any comment has at least two snapshots, i.e. growth can be shown. */
export function hasHistory(history: SnapshotHistory): boolean {
  for (const list of history.values()) if (list.length >= 2) return true
  return false
}
