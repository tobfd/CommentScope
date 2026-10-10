// Data model, see SPEC.md §6.

export type CommentKind = 'video' | 'reply' | 'post' | 'playlist'

export type TextSegment =
  | { type: 'text'; text: string }
  | { type: 'mention'; text: string; channelId: string }
  | { type: 'link'; text: string; url: string }
  | { type: 'videoLink'; text: string; videoId: string }
  | { type: 'hashtag'; text: string; tag: string }
  /** `url` is missing when the export had no valid http(s) URL for the emoji. */
  | { type: 'emoji'; url?: string }

export type CommentStatus = 'pending' | 'ok' | 'unavailable' | 'unsupported' | 'error'

export type Comment = {
  id: string
  kind: CommentKind
  videoId?: string
  postId?: string
  playlistId?: string
  parentId?: string
  topLevelId?: string
  /** ISO 8601, UTC. */
  createdAt: string
  /** Flattened plain text. */
  text: string
  segments: TextSegment[]
  // enrichment
  likeCount?: number
  /** Top-level comments only. */
  replyCount?: number
  updatedAt?: string
  status: CommentStatus
  lastFetchedAt?: string
  /**
   * Set when a later (merged) Takeout export no longer contained this comment, most likely
   * because you deleted it. ISO timestamp of that import; cleared if it shows up again.
   */
  missingFromExportSince?: string
}

/** One observed like/reply count. Only written when a value changed (SPEC.md §6). */
export type LikeSnapshot = {
  /** Auto-increment key in IndexedDB; absent before saving. */
  id?: number
  commentId: string
  /** ISO timestamp of the fetch that observed the values. */
  at: string
  likeCount: number
  replyCount?: number
}

export type Video = {
  id: string
  title: string
  channelId: string
  channelTitle: string
  thumbnailUrl: string
  viewCount?: number
}
