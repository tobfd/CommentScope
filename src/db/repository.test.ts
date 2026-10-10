import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import type { Dataset } from '../model/dataset'
import type { Comment } from '../model/types'
import { clearAll, loadDataset, openDb, saveDataset } from './repository'
import type { CommentScopeDb } from './schema'

let counter = 0
const opened: CommentScopeDb[] = []

async function freshDb(): Promise<CommentScopeDb> {
  const db = await openDb(`test-${counter++}`)
  if (!db) throw new Error('IndexedDB not available')
  opened.push(db)
  return db
}

afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()))
})

function comment(id: string, createdAt: string, extra: Partial<Comment> = {}): Comment {
  return { id, kind: 'video', createdAt, text: id, segments: [{ type: 'text', text: id }], status: 'ok', ...extra }
}

function dataset(fileName: string, comments: Comment[]): Dataset {
  return {
    meta: {
      fileName,
      importedAt: '2026-10-10T10:00:00.000Z',
      lastFetchedAt: '2026-10-10T10:01:00.000Z',
      quotaUsed: 20,
      enriched: true,
      channelId: 'UCown',
      parseWarnings: 0,
    },
    comments,
    videos: new Map([['vid1', { id: 'vid1', title: 'T', channelId: 'UC1', channelTitle: 'C', thumbnailUrl: 'u' }]]),
  }
}

describe('repository', () => {
  it('returns null when nothing has been imported', async () => {
    expect(await loadDataset(await freshDb())).toBeNull()
  })

  it('round-trips a dataset and sorts comments by date', async () => {
    const db = await freshDb()
    const input = dataset('a.zip', [
      comment('b', '2025-02-01T00:00:00.000Z', { likeCount: 3, videoId: 'vid1' }),
      comment('a', '2024-01-01T00:00:00.000Z', { kind: 'post', postId: 'p', status: 'unsupported' }),
    ])
    await saveDataset(db, input)

    const loaded = await loadDataset(db)
    expect(loaded?.meta).toEqual(input.meta)
    expect(loaded?.comments.map((c) => c.id)).toEqual(['a', 'b'])
    expect(loaded?.comments[1]).toEqual(input.comments[0])
    expect(loaded?.videos.get('vid1')?.title).toBe('T')
  })

  it('replaces the previous import completely', async () => {
    const db = await freshDb()
    await saveDataset(db, dataset('old.zip', [comment('old', '2024-01-01T00:00:00.000Z')]))
    await saveDataset(db, { ...dataset('new.zip', [comment('new', '2025-01-01T00:00:00.000Z')]), videos: new Map() })

    const loaded = await loadDataset(db)
    expect(loaded?.meta.fileName).toBe('new.zip')
    expect(loaded?.comments.map((c) => c.id)).toEqual(['new'])
    expect(loaded?.videos.size).toBe(0)
  })

  it('keeps the old data if saving fails midway', async () => {
    const db = await freshDb()
    await saveDataset(db, dataset('old.zip', [comment('old', '2024-01-01T00:00:00.000Z')]))
    // A comment without its primary key makes bulkPut fail inside the transaction.
    const broken = { ...dataset('new.zip', []), comments: [{} as Comment] }
    await expect(saveDataset(db, broken)).rejects.toThrow()

    const loaded = await loadDataset(db)
    expect(loaded?.meta.fileName).toBe('old.zip')
    expect(loaded?.comments.map((c) => c.id)).toEqual(['old'])
  })

  it('clears everything', async () => {
    const db = await freshDb()
    await saveDataset(db, dataset('a.zip', [comment('a', '2024-01-01T00:00:00.000Z')]))
    await clearAll(db)
    expect(await loadDataset(db)).toBeNull()
    expect(await db.comments.count()).toBe(0)
    expect(await db.videos.count()).toBe(0)
  })
})
