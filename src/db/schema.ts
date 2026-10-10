import Dexie, { type EntityTable, type Transaction } from 'dexie'
import type { ImportMeta } from '../model/dataset'
import type { Comment, LikeSnapshot, Video } from '../model/types'

export const DB_NAME = 'commentscope'

/** Single-row table; the current import lives under `key: 'current'`. */
export type MetaRow = ImportMeta & { key: 'current' }

/**
 * Schema versions. Never edit or remove an existing version: users' browsers upgrade from
 * whatever version they have. Only indexed fields are listed in `stores()`; all other
 * properties are stored as-is. To change the schema, append a version with an `upgrade()`.
 */
export const SCHEMA_V1 = {
  comments: 'id, kind, status, createdAt, videoId',
  videos: 'id, channelId',
  meta: 'key',
} as const

export const SCHEMA_V2 = {
  ...SCHEMA_V1,
  snapshots: '++id, commentId, at',
} as const

/**
 * v1 → v2: seeds the like history with one snapshot per comment that has like data, taken at the
 * time those likes were fetched. Comments, videos and meta are only read, never modified.
 */
export async function upgradeToV2(tx: Transaction): Promise<void> {
  const meta = (await tx.table('meta').get('current')) as MetaRow | undefined
  const fallbackAt = meta?.lastFetchedAt ?? meta?.importedAt
  const snapshots: LikeSnapshot[] = []
  await tx
    .table('comments')
    .toCollection()
    .each((comment: Comment) => {
      const at = comment.lastFetchedAt ?? fallbackAt
      if (comment.status !== 'ok' || comment.likeCount === undefined || !at) return
      const snapshot: LikeSnapshot = { commentId: comment.id, at, likeCount: comment.likeCount }
      if (comment.replyCount !== undefined) snapshot.replyCount = comment.replyCount
      snapshots.push(snapshot)
    })
  await tx.table('snapshots').bulkAdd(snapshots)
}

export class CommentScopeDb extends Dexie {
  // `declare` instead of class fields: fields would overwrite the tables Dexie sets up.
  declare comments: EntityTable<Comment, 'id'>
  declare videos: EntityTable<Video, 'id'>
  declare meta: EntityTable<MetaRow, 'key'>
  declare snapshots: EntityTable<LikeSnapshot, 'id'>

  constructor(name: string = DB_NAME) {
    super(name)
    this.version(1).stores(SCHEMA_V1)
    this.version(2).stores(SCHEMA_V2).upgrade(upgradeToV2)
  }
}
