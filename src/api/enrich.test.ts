import { describe, expect, it } from 'vitest'
import type { Comment } from '../model/types'
import { fakeYouTubeApi, googleError, TEST_KEY, type FakeData, type FakeHandler } from '../test/fakeYouTubeApi'
import { enrichComments, isApiSupported, toVideo, type EnrichProgress } from './enrich'
import { createYouTubeClient } from './youtubeClient'

const NOW = new Date('2026-10-10T12:00:00.000Z')

function comment(id: string, extra: Partial<Comment> = {}): Comment {
  return {
    id,
    kind: 'video',
    createdAt: '2025-01-01T00:00:00.000Z',
    text: id,
    segments: [{ type: 'text', text: id }],
    status: 'pending',
    ...extra,
  }
}

const COMMENTS: Comment[] = [
  comment('v1', { videoId: 'vid1' }),
  comment('v2', { videoId: 'vid2' }),
  comment('v1.r1', { kind: 'reply', videoId: 'vid1', parentId: 'v1', topLevelId: 'v1' }),
  comment('p1', { kind: 'post', postId: 'post1' }),
  comment('p1.r1', { kind: 'reply', postId: 'post1', parentId: 'p1', topLevelId: 'p1' }),
  comment('l1', { kind: 'playlist', playlistId: 'list1' }),
  comment('l2', { kind: 'playlist', playlistId: 'list1' }),
]

const DATA: FakeData = {
  comments: [
    { id: 'v1', snippet: { likeCount: 5, updatedAt: '2025-01-02T00:00:00Z' } },
    { id: 'v1.r1', snippet: { likeCount: 1 } },
    // Would be ignored anyway: post/playlist comments are never requested.
    { id: 'l1', snippet: { likeCount: 0 } },
  ],
  commentThreads: [{ id: 'v1', snippet: { totalReplyCount: 2 } }],
  videos: [
    {
      id: 'vid1',
      snippet: {
        title: 'Video 1',
        channelId: 'UCchan',
        channelTitle: 'Channel',
        thumbnails: {
          default: { url: 'https://i.ytimg.com/default.jpg' },
          medium: { url: 'https://i.ytimg.com/medium.jpg' },
        },
      },
      statistics: { viewCount: '1234' },
    },
  ],
}

async function run(comments: Comment[], data: FakeData = DATA, handler?: FakeHandler) {
  const api = fakeYouTubeApi(data, handler)
  const client = createYouTubeClient({ apiKey: TEST_KEY, fetch: api.fetch, sleep: async () => {} })
  const progress: EnrichProgress[] = []
  const result = await enrichComments(comments, client, {
    onProgress: (p) => progress.push(p),
    now: () => NOW,
  })
  const byId = new Map(result.comments.map((c) => [c.id, c]))
  return { api, result, progress, get: (id: string) => byId.get(id) }
}

describe('enrichComments', () => {
  it('sets likes, update time and reply count for found comments', async () => {
    const { get } = await run(COMMENTS)
    expect(get('v1')).toMatchObject({
      status: 'ok',
      likeCount: 5,
      replyCount: 2,
      updatedAt: '2025-01-02T00:00:00Z',
      lastFetchedAt: NOW.toISOString(),
    })
    expect(get('v1.r1')).toMatchObject({ status: 'ok', likeCount: 1 })
    expect(get('v1.r1')?.replyCount).toBeUndefined()
  })

  it('marks missing video comments as unavailable', async () => {
    const { get } = await run(COMMENTS)
    expect(get('v2')).toMatchObject({ status: 'unavailable', lastFetchedAt: NOW.toISOString() })
    expect(get('v2')?.likeCount).toBeUndefined()
  })

  it('marks post and playlist comments (replies included) as unsupported without requesting them', async () => {
    const { api, get } = await run(COMMENTS)
    for (const id of ['p1', 'p1.r1', 'l1', 'l2']) {
      expect(get(id)?.status).toBe('unsupported')
      expect(get(id)?.lastFetchedAt).toBeUndefined()
    }
    const requested = api.calls.flatMap((c) => (c.endpoint === 'videos' ? [] : c.ids))
    expect(requested).not.toContain('p1')
    expect(requested).not.toContain('p1.r1')
    expect(requested).not.toContain('l1')
    expect(get('p1.r1')?.postId).toBe('post1')
  })

  it('requests reply counts only for found top-level comments', async () => {
    const { api } = await run(COMMENTS)
    const calls = api.calls.map((c) => [c.endpoint, c.ids])
    expect(calls).toEqual([
      ['comments', ['v1', 'v2', 'v1.r1']],
      ['commentThreads', ['v1']],
      ['videos', ['vid1', 'vid2']],
    ])
  })

  it('builds the video map from all referenced videos', async () => {
    const { api, result } = await run(COMMENTS)
    expect(api.calls.filter((c) => c.endpoint === 'videos').map((c) => c.ids)).toEqual([['vid1', 'vid2']])
    expect([...result.videos.keys()]).toEqual(['vid1'])
    expect(result.videos.get('vid1')).toEqual({
      id: 'vid1',
      title: 'Video 1',
      channelId: 'UCchan',
      channelTitle: 'Channel',
      thumbnailUrl: 'https://i.ytimg.com/medium.jpg',
      viewCount: 1234,
    })
  })

  it('keeps input order and does not mutate the input', async () => {
    const input = COMMENTS.map((c) => ({ ...c }))
    const snapshot = structuredClone(input)
    const { result } = await run(input)
    expect(result.comments.map((c) => c.id)).toEqual(input.map((c) => c.id))
    expect(input).toEqual(snapshot)
  })

  it('keeps the previous like count when a comment became unavailable', async () => {
    const { get } = await run([comment('old', { videoId: 'vid1', status: 'ok', likeCount: 3 })])
    expect(get('old')).toMatchObject({ status: 'unavailable', likeCount: 3 })
  })

  it('counts quota and reports progress per phase', async () => {
    const { result, progress } = await run(COMMENTS)
    expect(result.quotaUsed).toBe(3)
    expect(result.error).toBeUndefined()
    expect(progress).toEqual([
      { phase: 'comments', done: 0, total: 3, quotaUsed: 0 },
      { phase: 'comments', done: 3, total: 3, quotaUsed: 1 },
      { phase: 'threads', done: 0, total: 1, quotaUsed: 1 },
      { phase: 'threads', done: 1, total: 1, quotaUsed: 2 },
      { phase: 'videos', done: 0, total: 2, quotaUsed: 2 },
      { phase: 'videos', done: 2, total: 2, quotaUsed: 3 },
    ])
  })

  it('marks comments of a persistently failing batch as error', async () => {
    const { get, result } = await run([comment('x', { videoId: 'vid1' })], DATA, (call) =>
      call.endpoint === 'comments' ? googleError(503, 'backendError') : undefined,
    )
    expect(get('x')?.status).toBe('error')
    expect(result.error).toBeUndefined()
  })

  it('returns a partial result when a fatal error stops the run', async () => {
    const many = Array.from({ length: 60 }, (_, i) => comment(`c${i}`, { videoId: 'vid1' }))
    const data: FakeData = { comments: many.map((c) => ({ id: c.id, snippet: { likeCount: 1 } })) }

    const { api, result, get } = await run(many, data, (_, i) =>
      i === 1 ? googleError(403, 'quotaExceeded') : undefined,
    )

    expect(result.error?.code).toBe('quotaExceeded')
    expect(get('c0')).toMatchObject({ status: 'ok', likeCount: 1 })
    expect(get('c49')?.status).toBe('ok')
    expect(get('c50')).toEqual(many[50])
    expect(api.calls.map((c) => c.endpoint)).toEqual(['comments', 'comments'])
    expect(result.videos.size).toBe(0)
  })

  it('handles an empty list without requests', async () => {
    const { api, result } = await run([])
    expect(api.calls).toHaveLength(0)
    expect(result).toMatchObject({ comments: [], quotaUsed: 0 })
  })
})

describe('isApiSupported', () => {
  it('excludes comments with a post or playlist context', () => {
    expect(isApiSupported(comment('a', { videoId: 'v' }))).toBe(true)
    expect(isApiSupported(comment('b', { postId: 'p' }))).toBe(false)
    expect(isApiSupported(comment('c', { kind: 'reply', parentId: 'x', playlistId: 'l' }))).toBe(false)
  })
})

describe('toVideo', () => {
  it('tolerates missing fields', () => {
    expect(toVideo({ id: 'v' })).toEqual({ id: 'v', title: '', channelId: '', channelTitle: '', thumbnailUrl: '' })
  })

  it('falls back through thumbnail sizes and ignores invalid view counts', () => {
    const video = toVideo({
      id: 'v',
      snippet: { thumbnails: { default: { url: 'd.jpg' } } },
      statistics: { viewCount: 'n/a' },
    })
    expect(video.thumbnailUrl).toBe('d.jpg')
    expect(video.viewCount).toBeUndefined()
  })
})
