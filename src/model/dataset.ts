import type { Comment, LikeSnapshot, Video } from './types'

/** Metadata of the current import. */
export type ImportMeta = {
  fileName: string
  /** ISO timestamp of the import. */
  importedAt: string
  /** ISO timestamp of the last enrichment run, if any. */
  lastFetchedAt?: string
  /** Quota units used for this import (key test + enrichment). */
  quotaUsed: number
  /** False when the user continued without the API. */
  enriched: boolean
  /** Your own channel ID from the export. */
  channelId?: string
  /** Number of rows the parser skipped. */
  parseWarnings: number
}

/** Everything the views need; persisted in IndexedDB (see src/db). */
export type Dataset = {
  meta: ImportMeta
  comments: Comment[]
  videos: Map<string, Video>
  /** Like history per comment ID, oldest first. */
  snapshots: Map<string, LikeSnapshot[]>
}
