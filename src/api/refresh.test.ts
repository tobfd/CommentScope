import { describe, expect, it } from 'vitest'
import type { Dataset } from '../model/dataset'
import type { Comment } from '../model/types'
import { fakeYouTubeApi, googleError, TEST_KEY, type FakeData, type FakeHandler } from '../test/fakeYouTubeApi'
import { refreshDataset } from './refresh'
import { createYouTubeClient } from './youtubeClient'

const T1 = '2026-10-01T10:00:00.000Z'
const T2 = new Date('2026-10-10T12:00:00.000Z')

function comment(id: string, extra: Partial<Comment> = {}): Comment {
  return {
    id,
    kind: 'video',
    videoId: 'vid1',
    createdAt: '2025-01-01T00:00:00.000Z',
    text: id,
    segments: [],
    status: 'ok',
    likeCount: 10,
    lastFetchedAt: T1,
    ...extra,
  }
}

function dataset(): Dataset {
  return {
    meta: { fileName: 'a.zip', importedAt: T1, lastFetchedAt: T1, quotaUsed: 19, enriched: true, parseWarnings: 0 },
    comments: [
      comment('same'),
      comment('grew', { likeCount: 5 }),
      comment('gone'),
      comment('post', { kind: 'post', postId: 'p', videoId: undefined, status: 'unsupported', likeCount: undefined }),
    ],
    videos: new Map([['vid1', { id: 'vid1', title: 'Alt', channelId: 'UC', channelTitle: 'K', thumbnailUrl: '', viewCount: 1 }]]),
    snapshots: new Map([
      ['same', [{ commentId: 'same', at: T1, likeCount: 10 }]],
      ['grew', [{ commentId: 'grew', at: T1, likeCount: 5 }]],
      ['gone', [{ commentId: 'gone', at: T1, likeCount: 10 }]],
    ]),
  }
}

const DATA: FakeData = {
  comments: [
    { id: 'same', snippet: { likeCount: 10 } },
    { id: 'grew', snippet: { likeCount: 12 } },
  ],
  commentThreads: [],
  videos: [{ id: 'vid1', snippet: { title: 'Neu', channelId: 'UC', channelTitle: 'K' }, statistics: { viewCount: '500' } }],
}

async function run(handler?: FakeHandler) {
  const api = fakeYouTubeApi(DATA, handler)
  const client = createYouTubeClient({ apiKey: TEST_KEY, fetch: api.fetch, sleep: async () => {} })
  return { api, result: await refreshDataset(dataset(), client, { now: () => T2 }) }
}

describe('refreshDataset', () => {
  it('re-fetches known supported comments only, plus their videos', async () => {
    const { api } = await run()
    const requested = api.calls.filter((c) => c.endpoint === 'comments').flatMap((c) => c.ids)
    expect(requested).toEqual(['same', 'grew', 'gone'])
    expect(api.calls.some((c) => c.endpoint === 'videos')).toBe(true)
  })

  it('writes snapshots only for changed values and keeps the history', async () => {
    const { result } = await run()
    expect(result.update.snapshots).toEqual([{ commentId: 'grew', at: T2.toISOString(), likeCount: 12 }])
    expect(result.dataset.snapshots.get('grew')?.map((s) => s.likeCount)).toEqual([5, 12])
    expect(result.dataset.snapshots.get('same')).toHaveLength(1)
  })

  it('updates comments, videos and meta', async () => {
    const { result } = await run()
    const byId = new Map(result.dataset.comments.map((c) => [c.id, c]))
    expect(byId.get('grew')).toMatchObject({ likeCount: 12, lastFetchedAt: T2.toISOString() })
    expect(byId.get('gone')).toMatchObject({ status: 'unavailable', likeCount: 10 })
    expect(byId.get('post')?.status).toBe('unsupported')
    expect(result.dataset.videos.get('vid1')).toMatchObject({ title: 'Neu', viewCount: 500 })
    expect(result.dataset.meta).toMatchObject({ lastFetchedAt: T2.toISOString(), quotaUsed: 19 + 3 })
    // Only fetched comments are written back.
    expect(result.update.comments.map((c) => c.id)).toEqual(['same', 'grew', 'gone'])
  })

  it('summarizes the run', async () => {
    const { result } = await run()
    expect(result.summary).toEqual({ fetched: 3, withLikes: 2, changed: 1, likeDelta: 7, quotaUsed: 3 })
    expect(result.error).toBeUndefined()
  })

  it('keeps partial results when the run stops early', async () => {
    const { result } = await run((call) => (call.endpoint === 'commentThreads' ? googleError(403, 'quotaExceeded') : undefined))
    expect(result.error?.code).toBe('quotaExceeded')
    expect(result.update.snapshots).toHaveLength(1)
    // Videos were not reached: the stored ones stay.
    expect(result.dataset.videos.get('vid1')?.title).toBe('Alt')
    expect(result.update.videos).toEqual([])
  })

  it('changes nothing when the first request fails', async () => {
    const { result } = await run(() => googleError(400, 'badRequest', { detailReason: 'API_KEY_INVALID' }))
    expect(result.error?.code).toBe('keyInvalid')
    expect(result.summary.fetched).toBe(0)
    expect(result.update.comments).toEqual([])
    expect(result.dataset.meta.lastFetchedAt).toBe(T1)
  })
})
