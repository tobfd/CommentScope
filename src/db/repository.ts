import { groupSnapshots } from '../lib/history'
import type { Dataset, ImportMeta } from '../model/dataset'
import type { Comment, LikeSnapshot, Video } from '../model/types'
import { CommentScopeDb } from './schema'

/** Opens the database; resolves to `null` if IndexedDB is unavailable (e.g. blocked storage). */
export async function openDb(name?: string): Promise<CommentScopeDb | null> {
  try {
    const db = new CommentScopeDb(name)
    await db.open()
    return db
  } catch {
    return null
  }
}

/** Snapshots as stored rows: the in-memory copies may carry an `id` from an earlier load. */
function flatSnapshots(dataset: Dataset): LikeSnapshot[] {
  return [...dataset.snapshots.values()].flat().map(({ id: _id, ...rest }) => rest)
}

/** Replaces all stored data with `dataset` in one transaction (all or nothing). */
export async function saveDataset(db: CommentScopeDb, dataset: Dataset): Promise<void> {
  await db.transaction('rw', [db.comments, db.videos, db.meta, db.snapshots], async () => {
    await Promise.all([db.comments.clear(), db.videos.clear(), db.meta.clear(), db.snapshots.clear()])
    await db.comments.bulkPut(dataset.comments)
    await db.videos.bulkPut([...dataset.videos.values()])
    await db.snapshots.bulkAdd(flatSnapshots(dataset))
    await db.meta.put({ key: 'current', ...dataset.meta })
  })
}

export type RefreshUpdate = {
  comments: Comment[]
  videos: Video[]
  /** Only the snapshots added by this refresh. */
  snapshots: LikeSnapshot[]
  meta: ImportMeta
}

/** Stores the result of a like refresh in one transaction; existing history is kept. */
export async function applyRefresh(db: CommentScopeDb, update: RefreshUpdate): Promise<void> {
  await db.transaction('rw', [db.comments, db.videos, db.meta, db.snapshots], async () => {
    await db.comments.bulkPut(update.comments)
    await db.videos.bulkPut(update.videos)
    await db.snapshots.bulkAdd(update.snapshots)
    await db.meta.put({ key: 'current', ...update.meta })
  })
}

/** Loads the stored dataset, or `null` if nothing has been imported yet. */
export async function loadDataset(db: CommentScopeDb): Promise<Dataset | null> {
  return db.transaction('r', [db.comments, db.videos, db.meta, db.snapshots], async () => {
    const metaRow = await db.meta.get('current')
    if (!metaRow) return null
    const [comments, videos, snapshots] = await Promise.all([
      db.comments.toArray(),
      db.videos.toArray(),
      db.snapshots.toArray(),
    ])
    const { key: _key, ...meta } = metaRow
    comments.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    return { meta, comments, videos: new Map(videos.map((v) => [v.id, v])), snapshots: groupSnapshots(snapshots) }
  })
}

export async function clearAll(db: CommentScopeDb): Promise<void> {
  await db.transaction('rw', [db.comments, db.videos, db.meta, db.snapshots], async () => {
    await Promise.all([db.comments.clear(), db.videos.clear(), db.meta.clear(), db.snapshots.clear()])
  })
}
