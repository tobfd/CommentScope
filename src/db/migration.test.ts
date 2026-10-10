import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import type { Comment, Video } from '../model/types'
import { loadDataset } from './repository'
import { CommentScopeDb } from './schema'

/**
 * Frozen copy of the v1 schema as shipped in milestone 4. Deliberately not imported from
 * schema.ts, so an accidental edit there cannot make this test pass.
 */
const FROZEN_V1 = {
  comments: 'id, kind, status, createdAt, videoId',
  videos: 'id, channelId',
  meta: 'key',
}

const names: string[] = []
let counter = 0

afterEach(async () => {
  await Promise.all(names.splice(0).map((name) => Dexie.delete(name)))
})

const FETCHED = '2026-10-10T03:22:00.000Z'

const COMMENTS: Comment[] = [
  {
    id: 'Ugx1',
    kind: 'video',
    videoId: 'vid1',
    createdAt: '2023-12-03T18:23:00.000Z',
    text: 'Klingt interessant',
    segments: [{ type: 'text', text: 'Klingt interessant' }],
    status: 'ok',
    likeCount: 463,
    replyCount: 8,
    updatedAt: '2023-12-03T18:23:00Z',
    lastFetchedAt: FETCHED,
  },
  {
    id: 'Ugx1.r1',
    kind: 'reply',
    videoId: 'vid1',
    parentId: 'Ugx1',
    topLevelId: 'Ugx1',
    createdAt: '2023-12-04T10:00:00.000Z',
    text: '@someone danke',
    segments: [
      { type: 'mention', text: '@someone', channelId: 'UCm' },
      { type: 'text', text: ' danke' },
    ],
    status: 'ok',
    likeCount: 0,
    // Written before lastFetchedAt existed on every comment: falls back to meta.lastFetchedAt.
  },
  {
    id: 'Ugx2',
    kind: 'post',
    postId: 'Ugkx',
    createdAt: '2024-01-10T21:17:56.140Z',
    text: 'Post',
    segments: [],
    status: 'unsupported',
  },
  {
    id: 'Ugx3',
    kind: 'video',
    videoId: 'gone',
    createdAt: '2024-02-14T19:36:00.000Z',
    text: 'gelöscht',
    segments: [],
    status: 'unavailable',
    likeCount: 4,
    lastFetchedAt: FETCHED,
  },
  {
    id: 'Ugx4',
    kind: 'video',
    videoId: 'vid1',
    createdAt: '2025-01-01T00:00:00.000Z',
    text: 'nie abgerufen',
    segments: [],
    status: 'pending',
  },
]

const VIDEOS: Video[] = [
  { id: 'vid1', title: 'Video 1', channelId: 'UCa', channelTitle: 'Kanal', thumbnailUrl: 'https://i.ytimg.com/x.jpg', viewCount: 1000 },
]

const META = {
  key: 'current',
  fileName: 'takeout-20261009.zip',
  importedAt: '2026-10-10T03:21:00.000Z',
  lastFetchedAt: FETCHED,
  quotaUsed: 19,
  enriched: true,
  channelId: 'UCown',
  parseWarnings: 0,
}

/** Creates a database exactly as milestone 4 left it. */
async function createV1(name: string): Promise<void> {
  const v1 = new Dexie(name)
  v1.version(1).stores(FROZEN_V1)
  await v1.open()
  await v1.table('comments').bulkPut(COMMENTS)
  await v1.table('videos').bulkPut(VIDEOS)
  await v1.table('meta').put(META)
  v1.close()
}

async function upgraded(): Promise<CommentScopeDb> {
  const name = `migration-${counter++}`
  names.push(name)
  await createV1(name)
  const db = new CommentScopeDb(name)
  await db.open()
  return db
}

describe('schema migration v1 → v2', () => {
  it('upgrades to version 2 and adds the snapshots table', async () => {
    const db = await upgraded()
    expect(db.verno).toBe(2)
    expect(db.tables.map((t) => t.name).sort()).toEqual(['comments', 'meta', 'snapshots', 'videos'])
    db.close()
  })

  it('keeps every comment, video and the metadata unchanged', async () => {
    const db = await upgraded()
    expect(await db.comments.orderBy('id').toArray()).toEqual([...COMMENTS].sort((a, b) => a.id.localeCompare(b.id)))
    expect(await db.videos.toArray()).toEqual(VIDEOS)
    expect(await db.meta.get('current')).toEqual(META)
    db.close()
  })

  it('seeds one snapshot per comment with like data', async () => {
    const db = await upgraded()
    const snapshots = (await db.snapshots.toArray()).map(({ id: _id, ...rest }) => rest)
    expect(snapshots).toEqual([
      { commentId: 'Ugx1', at: FETCHED, likeCount: 463, replyCount: 8 },
      { commentId: 'Ugx1.r1', at: FETCHED, likeCount: 0 },
    ])
    db.close()
  })

  it('loads as a complete dataset after the upgrade', async () => {
    const db = await upgraded()
    const dataset = await loadDataset(db)
    expect(dataset?.comments).toHaveLength(COMMENTS.length)
    expect(dataset?.meta.fileName).toBe('takeout-20261009.zip')
    expect(dataset?.snapshots.get('Ugx1')?.[0]?.likeCount).toBe(463)
    db.close()
  })

  it('does not run again on the next open', async () => {
    const db = await upgraded()
    const name = db.name
    db.close()
    const again = new CommentScopeDb(name)
    await again.open()
    expect(await again.snapshots.count()).toBe(2)
    again.close()
  })

  it('creates a fresh v2 database without snapshots', async () => {
    const name = `fresh-${counter++}`
    names.push(name)
    const db = new CommentScopeDb(name)
    await db.open()
    expect(db.verno).toBe(2)
    expect(await db.snapshots.count()).toBe(0)
    db.close()
  })
})
