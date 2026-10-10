import { describe, expect, it } from 'vitest'
import { fakeYouTubeApi, googleError, jsonResponse, TEST_KEY, type FakeData } from '../test/fakeYouTubeApi'
import {
  classifyError,
  createYouTubeClient,
  YouTubeApiError,
  type BatchUpdate,
  type CommentResource,
  type FetchFn,
  type YouTubeErrorCode,
} from './youtubeClient'

const noSleep = async () => {}

function ids(n: number, prefix = 'c'): string[] {
  return Array.from({ length: n }, (_, i) => `${prefix}${i}`)
}

function commentData(list: string[]): FakeData {
  return { comments: list.map((id) => ({ id, snippet: { likeCount: 1 } })) }
}

function client(fetch: FetchFn, extra: Partial<Parameters<typeof createYouTubeClient>[0]> = {}) {
  return createYouTubeClient({ apiKey: TEST_KEY, fetch, sleep: noSleep, ...extra })
}

async function rejection(promise: Promise<unknown>): Promise<YouTubeApiError> {
  try {
    await promise
  } catch (e) {
    if (e instanceof YouTubeApiError) return e
    throw e
  }
  throw new Error('expected a rejection')
}

describe('batching and quota', () => {
  it('splits IDs into batches of 50 and counts one unit per request', async () => {
    const all = ids(120)
    const api = fakeYouTubeApi(commentData(all))
    const yt = client(api.fetch)

    const result = await yt.listComments(all)

    expect(api.calls.map((c) => c.ids.length)).toEqual([50, 50, 20])
    expect(result.items.size).toBe(120)
    expect(result.failed.size).toBe(0)
    expect(yt.quotaUsed).toBe(3)
  })

  it('deduplicates IDs and skips the request for an empty list', async () => {
    const api = fakeYouTubeApi(commentData(['a']))
    const yt = client(api.fetch)

    await yt.listComments(['a', 'a', 'a'])
    await yt.listVideos([])

    expect(api.calls.map((c) => c.ids)).toEqual([['a']])
    expect(yt.quotaUsed).toBe(1)
  })

  it('sends part, fields, ids and key per endpoint', async () => {
    const api = fakeYouTubeApi()
    const yt = client(api.fetch)

    await yt.listComments(['a', 'b'])
    await yt.listCommentThreads(['a'])
    await yt.listVideos(['v'])

    const [comments, threads, videos] = api.calls
    expect(comments?.url.startsWith('https://www.googleapis.com/youtube/v3/comments?')).toBe(true)
    expect(comments?.params.get('part')).toBe('snippet')
    expect(comments?.params.get('id')).toBe('a,b')
    expect(comments?.params.get('key')).toBe(TEST_KEY)
    expect(comments?.params.get('fields')).toContain('likeCount')
    expect(threads?.endpoint).toBe('commentThreads')
    expect(threads?.params.get('fields')).toContain('totalReplyCount')
    expect(videos?.params.get('part')).toBe('snippet,statistics')
  })

  it('reports every batch with its IDs and running totals', async () => {
    const all = ids(60)
    const api = fakeYouTubeApi(commentData(all.slice(0, 55)))
    const updates: BatchUpdate<CommentResource>[] = []

    await client(api.fetch).listComments(all, { onBatch: (u) => updates.push(u) })

    expect(updates.map((u) => [u.ids.length, u.items.size, u.done, u.total])).toEqual([
      [50, 50, 50, 60],
      [10, 5, 60, 60],
    ])
  })

  it('returns only IDs present in the response (missing = deleted/private)', async () => {
    const api = fakeYouTubeApi(commentData(['a']))
    const result = await client(api.fetch).listComments(['a', 'gone'])
    expect([...result.items.keys()]).toEqual(['a'])
    expect(result.failed.size).toBe(0)
  })
})

describe('error classification', () => {
  it.each<[string, number, unknown, YouTubeErrorCode]>([
    ['keyInvalid reason', 400, { error: { errors: [{ reason: 'keyInvalid' }] } }, 'keyInvalid'],
    [
      'API_KEY_INVALID detail',
      400,
      { error: { errors: [{ reason: 'badRequest' }], details: [{ reason: 'API_KEY_INVALID' }] } },
      'keyInvalid',
    ],
    ['quotaExceeded', 403, { error: { errors: [{ reason: 'quotaExceeded' }] } }, 'quotaExceeded'],
    ['dailyLimitExceeded', 403, { error: { errors: [{ reason: 'dailyLimitExceeded' }] } }, 'quotaExceeded'],
    ['rateLimitExceeded', 403, { error: { errors: [{ reason: 'rateLimitExceeded' }] } }, 'rateLimited'],
    ['service blocked', 403, { error: { details: [{ reason: 'API_KEY_SERVICE_BLOCKED' }] } }, 'keyRestricted'],
    ['referrer blocked', 403, { error: { errors: [{ reason: 'ipRefererBlocked' }] } }, 'keyRestricted'],
    ['API disabled', 403, { error: { errors: [{ reason: 'accessNotConfigured' }] } }, 'apiNotEnabled'],
    ['other 4xx', 400, { error: { errors: [{ reason: 'invalidParameter' }] } }, 'badRequest'],
    ['404 without body', 404, null, 'badRequest'],
    ['5xx', 503, { error: { errors: [{ reason: 'backendError' }] } }, 'server'],
    ['5xx without body', 500, 'not json', 'server'],
  ])('%s → %s', (_, status, body, code) => {
    expect(classifyError(status, body).code).toBe(code)
  })
})

describe('fatal errors', () => {
  it.each<[YouTubeErrorCode, Response]>([
    ['keyInvalid', googleError(400, 'badRequest', { message: 'API key not valid.', detailReason: 'API_KEY_INVALID' })],
    ['quotaExceeded', googleError(403, 'quotaExceeded')],
    ['keyRestricted', googleError(403, 'forbidden', { detailReason: 'API_KEY_SERVICE_BLOCKED' })],
    ['apiNotEnabled', googleError(403, 'accessNotConfigured')],
  ])('%s rejects immediately without retry', async (code, response) => {
    const api = fakeYouTubeApi({}, () => response.clone())
    const yt = client(api.fetch)

    const error = await rejection(yt.listComments(['a']))

    expect(error.code).toBe(code)
    expect(error.fatal).toBe(true)
    expect(error.endpoint).toBe('comments')
    expect(error.message).not.toContain(TEST_KEY)
    expect(api.calls).toHaveLength(1)
    expect(yt.quotaUsed).toBe(1)
  })

  it('stops after the first failing batch', async () => {
    const api = fakeYouTubeApi(commentData(ids(120)), (_, i) =>
      i === 1 ? googleError(403, 'quotaExceeded') : undefined,
    )
    const batches: number[] = []
    const error = await rejection(
      client(api.fetch).listComments(ids(120), { onBatch: (u) => batches.push(u.items.size) }),
    )
    expect(error.code).toBe('quotaExceeded')
    expect(batches).toEqual([50])
    expect(api.calls).toHaveLength(2)
  })
})

describe('retries', () => {
  it('retries 5xx with growing backoff, then succeeds', async () => {
    const delays: number[] = []
    const api = fakeYouTubeApi(commentData(['a']), (_, i) =>
      i < 2 ? googleError(503, 'backendError') : undefined,
    )
    const yt = client(api.fetch, { sleep: async (ms) => void delays.push(ms) })

    const result = await yt.listComments(['a'])

    expect(result.items.has('a')).toBe(true)
    expect(api.calls).toHaveLength(3)
    expect(yt.quotaUsed).toBe(3)
    expect(delays).toHaveLength(2)
    expect(delays[0]).toBeGreaterThanOrEqual(500)
    expect(delays[0]).toBeLessThan(1000)
    expect(delays[1]).toBeGreaterThanOrEqual(1000)
    expect(delays[1]).toBeLessThan(1500)
  })

  it('marks the batch as failed (non-fatal) when 5xx persists', async () => {
    const api = fakeYouTubeApi({}, () => googleError(500, 'backendError'))
    const yt = client(api.fetch, { maxRetries: 3 })

    const result = await yt.listComments(['a', 'b'])

    expect(api.calls).toHaveLength(4)
    expect([...result.failed.keys()]).toEqual(['a', 'b'])
    expect(result.failed.get('a')?.code).toBe('server')
    expect(result.failed.get('a')?.fatal).toBe(false)
  })

  it('retries network errors, then succeeds', async () => {
    const api = fakeYouTubeApi(commentData(['a']), (_, i) => {
      if (i < 2) throw new TypeError('fetch failed')
      return undefined
    })
    const result = await client(api.fetch).listComments(['a'])
    expect(result.items.has('a')).toBe(true)
    expect(api.calls).toHaveLength(3)
  })

  it('gives up on persistent network errors without leaking the key', async () => {
    const api = fakeYouTubeApi({}, (call) => {
      throw new TypeError(`fetch failed: ${call.url}`)
    })
    const error = await rejection(client(api.fetch, { maxRetries: 2 }).listComments(['a']))
    expect(error.code).toBe('network')
    expect(error.fatal).toBe(true)
    expect(error.message).not.toContain(TEST_KEY)
    expect(error.message).toContain('***')
    expect(api.calls).toHaveLength(3)
  })

  it('retries a success response with invalid JSON', async () => {
    const api = fakeYouTubeApi(commentData(['a']), (_, i) =>
      i === 0 ? new Response('{"items": [', { status: 200 }) : undefined,
    )
    const result = await client(api.fetch).listComments(['a'])
    expect(result.items.has('a')).toBe(true)
  })

  it('does not retry 4xx', async () => {
    const api = fakeYouTubeApi({}, () => googleError(400, 'invalidParameter'))
    const result = await client(api.fetch).listComments(['a'])
    expect(api.calls).toHaveLength(1)
    expect(result.failed.get('a')?.code).toBe('badRequest')
  })
})

describe('bad ID isolation', () => {
  it('splits a rejected batch until the bad ID is isolated', async () => {
    const api = fakeYouTubeApi(commentData(['a', 'b', 'c']), (call) =>
      call.ids.includes('bad') ? googleError(400, 'invalidParameter') : undefined,
    )
    const result = await client(api.fetch).listComments(['a', 'b', 'bad', 'c'])

    expect([...result.items.keys()].sort()).toEqual(['a', 'b', 'c'])
    expect([...result.failed.keys()]).toEqual(['bad'])
    expect(api.calls.map((c) => c.ids)).toEqual([['a', 'b', 'bad', 'c'], ['a', 'b'], ['bad', 'c'], ['bad'], ['c']])
  })
})

describe('abort', () => {
  it('rejects with code aborted when the signal is aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const api = fakeYouTubeApi()
    const error = await rejection(client(api.fetch, { signal: controller.signal }).listComments(['a']))
    expect(error.code).toBe('aborted')
    expect(api.calls).toHaveLength(0)
  })

  it('maps an AbortError from fetch to aborted without retry', async () => {
    const api = fakeYouTubeApi({}, () => {
      throw new DOMException('aborted', 'AbortError')
    })
    const error = await rejection(client(api.fetch).listComments(['a']))
    expect(error.code).toBe('aborted')
    expect(api.calls).toHaveLength(1)
  })
})

describe('response parsing', () => {
  it('treats a missing items array as an empty result', async () => {
    const result = await client(async () => jsonResponse(200, {})).listVideos(['v'])
    expect(result.items.size).toBe(0)
  })
})
