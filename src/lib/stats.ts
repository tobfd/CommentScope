import type { Comment } from '../model/types'

export type CommentStats = {
  total: number
  replies: number
  /** Comments with like data from the API (status `ok`); the base for all like numbers. */
  withLikeData: number
  likeSum: number
  likeAvg: number
  likeMedian: number
  /** Comments with at least one like. */
  hits: number
  /** `hits / withLikeData`, 0..1. */
  hitRate: number
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const upper = sorted[mid] ?? 0
  return sorted.length % 2 ? upper : ((sorted[mid - 1] ?? 0) + upper) / 2
}

export function computeStats(comments: readonly Comment[]): CommentStats {
  const likes = comments.filter((c) => c.status === 'ok').map((c) => c.likeCount ?? 0)
  const likeSum = likes.reduce((sum, n) => sum + n, 0)
  const hits = likes.filter((n) => n > 0).length
  return {
    total: comments.length,
    replies: comments.filter((c) => c.kind === 'reply').length,
    withLikeData: likes.length,
    likeSum,
    likeAvg: likes.length ? likeSum / likes.length : 0,
    likeMedian: median(likes),
    hits,
    hitRate: likes.length ? hits / likes.length : 0,
  }
}
