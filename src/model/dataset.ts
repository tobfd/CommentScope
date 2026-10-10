import type { ParseResult } from '../import/takeoutParser'
import type { Comment, Video } from './types'

/** Everything the comment views need after onboarding. Lives in memory only (persistence: M4). */
export type Dataset = {
  fileName: string
  parse: ParseResult
  comments: Comment[]
  videos: Map<string, Video>
  /** Quota units used in this session (key test + enrichment). */
  quotaUsed: number
  /** False when the user continued without the API. */
  enriched: boolean
}
