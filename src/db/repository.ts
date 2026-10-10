import type { Dataset } from '../model/dataset'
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

/** Replaces all stored data with `dataset` in one transaction (all or nothing). */
export async function saveDataset(db: CommentScopeDb, dataset: Dataset): Promise<void> {
  await db.transaction('rw', db.comments, db.videos, db.meta, async () => {
    await Promise.all([db.comments.clear(), db.videos.clear(), db.meta.clear()])
    await db.comments.bulkPut(dataset.comments)
    await db.videos.bulkPut([...dataset.videos.values()])
    await db.meta.put({ key: 'current', ...dataset.meta })
  })
}

/** Loads the stored dataset, or `null` if nothing has been imported yet. */
export async function loadDataset(db: CommentScopeDb): Promise<Dataset | null> {
  return db.transaction('r', db.comments, db.videos, db.meta, async () => {
    const metaRow = await db.meta.get('current')
    if (!metaRow) return null
    const [comments, videos] = await Promise.all([db.comments.toArray(), db.videos.toArray()])
    const { key: _key, ...meta } = metaRow
    comments.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    return { meta, comments, videos: new Map(videos.map((v) => [v.id, v])) }
  })
}

export async function clearAll(db: CommentScopeDb): Promise<void> {
  await db.transaction('rw', db.comments, db.videos, db.meta, async () => {
    await Promise.all([db.comments.clear(), db.videos.clear(), db.meta.clear()])
  })
}
