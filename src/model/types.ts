// Data model, see SPEC.md §6.

export type CommentKind = 'video' | 'reply' | 'post' | 'playlist'

export type TextSegment =
  | { type: 'text'; text: string }
  | { type: 'mention'; text: string; channelId: string }
  | { type: 'link'; text: string; url: string }
  | { type: 'videoLink'; text: string; videoId: string }
  | { type: 'hashtag'; text: string; tag: string }
  | { type: 'emoji'; url: string }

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
}

export type Video = {
  id: string
  title: string
  channelId: string
  channelTitle: string
  thumbnailUrl: string
  viewCount?: number
}
