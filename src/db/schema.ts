import Dexie, { type EntityTable } from 'dexie'
import type { ImportMeta } from '../model/dataset'
import type { Comment, Video } from '../model/types'

export const DB_NAME = 'commentscope'

/** Single-row table; the current import lives under `key: 'current'`. */
export type MetaRow = ImportMeta & { key: 'current' }

/**
 * IndexedDB schema. Only indexed fields are listed in `stores()`; all other properties are
 * stored as-is. To change the schema, add a new version and keep the old ones, e.g.:
 *
 *   this.version(2)
 *     .stores({ comments: 'id, kind, status, createdAt, videoId, channelId' })
 *     .upgrade((tx) => tx.table('comments').toCollection().modify((c) => { c.channelId = … }))
 *
 * v0.3 will add a `snapshots` table for the like history (SPEC.md §6, LikeSnapshot).
 */
export class CommentScopeDb extends Dexie {
  // `declare` instead of class fields: fields would overwrite the tables Dexie sets up.
  declare comments: EntityTable<Comment, 'id'>
  declare videos: EntityTable<Video, 'id'>
  declare meta: EntityTable<MetaRow, 'key'>

  constructor(name: string = DB_NAME) {
    super(name)
    this.version(1).stores({
      comments: 'id, kind, status, createdAt, videoId',
      videos: 'id, channelId',
      meta: 'key',
    })
  }
}
