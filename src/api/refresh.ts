// "Likes aktualisieren": re-fetches the known comments and their videos, records changed values
// as snapshots and returns both the new in-memory dataset and the rows to store.
import type { RefreshUpdate } from '../db/repository'
import { appendSnapshots, snapshotsForRun } from '../lib/history'
import type { Dataset } from '../model/dataset'
import { enrichComments, type EnrichOptions } from './enrich'
import type { YouTubeApiError, YouTubeClient } from './youtubeClient'

export type RefreshSummary = {
  /** Comments fetched in this run (any outcome). */
  fetched: number
  /** Comments with like data after the run. */
  withLikes: number
  /** Comments whose like or reply count changed (= new snapshots). */
  changed: number
  /** Sum of like changes over comments that had like data before and after. */
  likeDelta: number
  quotaUsed: number
}

export type RefreshResult = {
  dataset: Dataset
  update: RefreshUpdate
  summary: RefreshSummary
  /** Set when the run stopped early; everything fetched until then is still in the result. */
  error?: YouTubeApiError
}

export async function refreshDataset(
  dataset: Dataset,
  client: YouTubeClient,
  options: EnrichOptions = {},
): Promise<RefreshResult> {
  const result = await enrichComments(dataset.comments, client, options)

  const before = new Map(dataset.comments.map((c) => [c.id, c]))
  const fetched = result.comments.filter((c) => c.lastFetchedAt && c.lastFetchedAt !== before.get(c.id)?.lastFetchedAt)
  const fetchedAt = fetched.reduce<string | undefined>((max, c) => (c.lastFetchedAt && (!max || c.lastFetchedAt > max) ? c.lastFetchedAt : max), undefined)

  const snapshots = snapshotsForRun(dataset.snapshots, result.comments)
  const videos = new Map(dataset.videos)
  for (const [id, video] of result.videos) videos.set(id, video)

  let likeDelta = 0
  for (const comment of fetched) {
    const old = before.get(comment.id)
    if (comment.status === 'ok' && old?.status === 'ok') likeDelta += (comment.likeCount ?? 0) - (old.likeCount ?? 0)
  }

  const meta = {
    ...dataset.meta,
    enriched: true,
    lastFetchedAt: fetchedAt ?? dataset.meta.lastFetchedAt,
    quotaUsed: dataset.meta.quotaUsed + result.quotaUsed,
  }

  const refreshed: RefreshResult = {
    dataset: { meta, comments: result.comments, videos, snapshots: appendSnapshots(dataset.snapshots, snapshots) },
    update: { comments: fetched, videos: [...result.videos.values()], snapshots, meta },
    summary: {
      fetched: fetched.length,
      withLikes: result.comments.filter((c) => c.status === 'ok').length,
      changed: snapshots.length,
      likeDelta,
      quotaUsed: result.quotaUsed,
    },
  }
  if (result.error) refreshed.error = result.error
  return refreshed
}
