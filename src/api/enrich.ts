import type { Comment, Video } from '../model/types'
import {
  BATCH_SIZE,
  YouTubeApiError,
  type CommentResource,
  type VideoResource,
  type YouTubeClient,
} from './youtubeClient'

export type EnrichPhase = 'comments' | 'threads' | 'videos'

export type EnrichProgress = {
  phase: EnrichPhase
  /** IDs processed in this phase so far. */
  done: number
  total: number
  quotaUsed: number
}

export type EnrichOptions = {
  onProgress?: (progress: EnrichProgress) => void
  /** Injectable clock for tests. */
  now?: () => Date
}

export type EnrichResult = {
  /** Same order as the input. Comments not reached before a fatal error are returned unchanged. */
  comments: Comment[]
  videos: Map<string, Video>
  /** Quota units used by this run. */
  quotaUsed: number
  /** Set when the run stopped early (invalid key, quota exceeded, offline, …). */
  error?: YouTubeApiError
}

/**
 * Comments on community posts and playlists (replies included) are not returned by
 * comments.list or commentThreads.list (verified Oct 2026, SPEC.md §3.3), so they are not
 * requested at all and marked `unsupported`.
 */
export function isApiSupported(comment: Comment): boolean {
  return comment.postId === undefined && comment.playlistId === undefined
}

/** Requests needed for a full enrichment run, see SPEC.md §3.2. */
export function estimateQuota(comments: readonly Comment[]): number {
  const supported = comments.filter(isApiSupported)
  const topLevel = supported.filter((c) => !c.parentId)
  const videos = new Set(supported.flatMap((c) => (c.videoId ? [c.videoId] : [])))
  return [supported.length, topLevel.length, videos.size].reduce((sum, n) => sum + Math.ceil(n / BATCH_SIZE), 0)
}

export function toVideo(resource: VideoResource): Video {
  const { snippet, statistics } = resource
  const thumbs = snippet?.thumbnails
  const thumbnailUrl =
    thumbs?.medium?.url ?? thumbs?.high?.url ?? thumbs?.default?.url ?? thumbs?.standard?.url ?? ''
  const views = Number(statistics?.viewCount)
  const video: Video = {
    id: resource.id,
    title: snippet?.title ?? '',
    channelId: snippet?.channelId ?? '',
    channelTitle: snippet?.channelTitle ?? '',
    thumbnailUrl,
  }
  if (statistics?.viewCount !== undefined && Number.isFinite(views)) video.viewCount = views
  return video
}

/**
 * Enriches comments with like counts, reply counts and video metadata.
 * Never throws for API errors: a fatal error stops the run and is returned in `error`.
 */
export async function enrichComments(
  comments: readonly Comment[],
  client: YouTubeClient,
  options: EnrichOptions = {},
): Promise<EnrichResult> {
  const { onProgress, now = () => new Date() } = options
  const fetchedAt = now().toISOString()
  const quotaAtStart = client.quotaUsed
  const quotaUsed = () => client.quotaUsed - quotaAtStart
  const report = (phase: EnrichPhase, done: number, total: number) =>
    onProgress?.({ phase, done, total, quotaUsed: quotaUsed() })

  const found = new Map<string, CommentResource>()
  const failed = new Set<string>()
  const processed = new Set<string>()
  const replyCounts = new Map<string, number>()
  const videos = new Map<string, Video>()
  let error: YouTubeApiError | undefined

  const run = async (step: () => Promise<unknown>): Promise<void> => {
    if (error) return
    try {
      await step()
    } catch (e) {
      if (e instanceof YouTubeApiError) error = e
      else throw e
    }
  }

  // 1. Likes and update timestamps for every supported comment, replies included.
  const commentIds = comments.filter(isApiSupported).map((c) => c.id)
  report('comments', 0, new Set(commentIds).size)
  await run(() =>
    client.listComments(commentIds, {
      onBatch: (batch) => {
        for (const id of batch.ids) processed.add(id)
        for (const [id, item] of batch.items) found.set(id, item)
        for (const id of batch.failed.keys()) failed.add(id)
        report('comments', batch.done, batch.total)
      },
    }),
  )

  // 2. Reply counts, only for top-level comments that still exist.
  const threadIds = comments.filter((c) => !c.parentId && found.has(c.id)).map((c) => c.id)
  report('threads', 0, threadIds.length)
  await run(() =>
    client.listCommentThreads(threadIds, {
      onBatch: (batch) => {
        for (const [id, item] of batch.items) {
          const count = item.snippet?.totalReplyCount
          if (typeof count === 'number') replyCounts.set(id, count)
        }
        report('threads', batch.done, batch.total)
      },
    }),
  )

  // 3. Video metadata for every referenced video, also for unavailable comments.
  const videoIds = [...new Set(comments.flatMap((c) => (c.videoId ? [c.videoId] : [])))]
  report('videos', 0, videoIds.length)
  await run(() =>
    client.listVideos(videoIds, {
      onBatch: (batch) => {
        for (const item of batch.items.values()) videos.set(item.id, toVideo(item))
        report('videos', batch.done, batch.total)
      },
    }),
  )

  const enriched = comments.map((comment): Comment => {
    if (!isApiSupported(comment)) return { ...comment, status: 'unsupported' }
    if (!processed.has(comment.id)) return comment
    const next: Comment = { ...comment, lastFetchedAt: fetchedAt }

    const item = found.get(comment.id)
    if (item) {
      next.status = 'ok'
      const likes = item.snippet?.likeCount
      if (typeof likes === 'number') next.likeCount = likes
      const updatedAt = item.snippet?.updatedAt
      if (updatedAt) next.updatedAt = updatedAt
      const replies = replyCounts.get(comment.id)
      if (replies !== undefined) next.replyCount = replies
      return next
    }

    if (failed.has(comment.id)) {
      next.status = 'error'
      return next
    }

    next.status = 'unavailable'
    return next
  })

  const result: EnrichResult = { comments: enriched, videos, quotaUsed: quotaUsed() }
  if (error) result.error = error
  return result
}
