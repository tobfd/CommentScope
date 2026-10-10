import { describe, expect, it } from 'vitest'
import { testApiKey } from '../api/testKey'
import type { Comment, Video } from '../model/types'
import { fakeYouTubeApi, googleError } from '../test/fakeYouTubeApi'
import { formatCompactDecimal, formatDateTime, formatRelative, formatDecimal, formatMonth, formatNumber, formatPercent } from './format'
import { API_ERROR_MESSAGE } from './labels'
import { channelUrl, commentUrl, contextUrl, hashtagUrl, safeExternalUrl } from './links'
import { normalizeForSearch, searchComments, sortComments, textLength, type CommentView } from './sortSearch'
import { computeStats, median } from './stats'

function comment(id: string, extra: Partial<Comment> = {}): Comment {
  return {
    id,
    kind: 'video',
    createdAt: '2025-01-01T00:00:00.000Z',
    text: '',
    segments: [],
    status: 'ok',
    ...extra,
  }
}

describe('links', () => {
  it('links video comments and replies with lc', () => {
    expect(commentUrl(comment('Ugx1', { videoId: 'vid1' }))).toBe('https://www.youtube.com/watch?v=vid1&lc=Ugx1')
    expect(commentUrl(comment('Ugx1.r', { kind: 'reply', videoId: 'vid1', parentId: 'Ugx1' }))).toBe(
      'https://www.youtube.com/watch?v=vid1&lc=Ugx1.r',
    )
  })

  it('links post comments, also replies under a post, to the post with lc', () => {
    expect(commentUrl(comment('Ugx2', { kind: 'post', postId: 'Ugkx' }))).toBe('https://www.youtube.com/post/Ugkx?lc=Ugx2')
    expect(commentUrl(comment('Ugx2.r', { kind: 'reply', postId: 'Ugkx', parentId: 'Ugx2' }))).toBe(
      'https://www.youtube.com/post/Ugkx?lc=Ugx2.r',
    )
  })

  it('links playlist comments to the playlist without lc', () => {
    const c = comment('Ugx3', { kind: 'playlist', playlistId: 'OLAK5' })
    expect(commentUrl(c)).toBe('https://www.youtube.com/playlist?list=OLAK5')
    expect(contextUrl(c)).toBe('https://www.youtube.com/playlist?list=OLAK5')
  })

  it('builds context links without lc', () => {
    expect(contextUrl(comment('a', { videoId: 'v' }))).toBe('https://www.youtube.com/watch?v=v')
    expect(contextUrl(comment('a', { postId: 'p' }))).toBe('https://www.youtube.com/post/p')
    expect(contextUrl(comment('a'))).toBeUndefined()
  })

  it('encodes IDs and tags', () => {
    expect(channelUrl('UC a')).toBe('https://www.youtube.com/channel/UC%20a')
    expect(hashtagUrl('größe')).toBe('https://www.youtube.com/hashtag/gr%C3%B6%C3%9Fe')
  })

  it.each([
    ['http://127.0.0.1/', 'http://127.0.0.1/'],
    ['https://example.com/a?b=c', 'https://example.com/a?b=c'],
    ['javascript:alert(1)', undefined],
    ['data:text/html,x', undefined],
    ['not a url', undefined],
  ])('safeExternalUrl(%j) → %j', (input, expected) => {
    expect(safeExternalUrl(input)).toBe(expected)
  })
})

describe('sortComments', () => {
  const views: CommentView[] = [
    { comment: comment('a', { likeCount: 5, replyCount: 1, text: 'kurz', createdAt: '2024-01-01T00:00:00.000Z' }) },
    { comment: comment('b', { likeCount: 20, text: 'deutlich länger', createdAt: '2023-01-01T00:00:00.000Z' }) },
    { comment: comment('c', { status: 'unsupported', kind: 'post', postId: 'p', text: '🎉🎉', createdAt: '2026-01-01T00:00:00.000Z' }) },
    { comment: comment('d', { likeCount: 5, replyCount: 3, text: 'mittel lang', createdAt: '2025-01-01T00:00:00.000Z' }) },
  ]
  const ids = (list: CommentView[]) => list.map((v) => v.comment.id)

  it('sorts by likes, ties by newest first, comments without like data last', () => {
    expect(ids(sortComments(views, 'likes', 'desc'))).toEqual(['b', 'd', 'a', 'c'])
    expect(ids(sortComments(views, 'likes', 'asc'))).toEqual(['d', 'a', 'b', 'c'])
  })

  it('sorts by date', () => {
    expect(ids(sortComments(views, 'date', 'desc'))).toEqual(['c', 'd', 'a', 'b'])
    expect(ids(sortComments(views, 'date', 'asc'))).toEqual(['b', 'a', 'd', 'c'])
  })

  it('sorts by replies with missing counts last', () => {
    expect(ids(sortComments(views, 'replies', 'desc'))).toEqual(['d', 'a', 'c', 'b'])
  })

  it('sorts by text length in code points', () => {
    expect(textLength('🎉🎉')).toBe(2)
    expect(ids(sortComments(views, 'length', 'asc'))).toEqual(['c', 'a', 'd', 'b'])
  })

  it('does not mutate the input', () => {
    const before = ids(views)
    sortComments(views, 'likes', 'desc')
    expect(ids(views)).toEqual(before)
  })
})

describe('searchComments', () => {
  const video: Video = { id: 'v', title: 'Café Tutorial', channelId: 'UC', channelTitle: 'Müller Kanal', thumbnailUrl: '' }
  const views: CommentView[] = [
    { comment: comment('a', { text: 'Großartiges Video!' }), video },
    { comment: comment('b', { text: 'Danke für die Erklärung' }) },
  ]

  it('ignores case and diacritics', () => {
    expect(normalizeForSearch('Café MÜLLER')).toBe('cafe muller')
    expect(searchComments(views, 'grossartiges').map((v) => v.comment.id)).toEqual([])
    expect(searchComments(views, 'GROẞARTIGES').map((v) => v.comment.id)).toEqual(['a'])
    expect(searchComments(views, 'erklarung').map((v) => v.comment.id)).toEqual(['b'])
  })

  it('searches video title and channel, requiring all terms', () => {
    expect(searchComments(views, 'cafe muller').map((v) => v.comment.id)).toEqual(['a'])
    expect(searchComments(views, 'cafe danke')).toEqual([])
  })

  it('returns everything for an empty query', () => {
    expect(searchComments(views, '   ')).toHaveLength(2)
  })
})

describe('computeStats', () => {
  it('computes like stats over comments with like data only', () => {
    const stats = computeStats([
      comment('a', { likeCount: 10 }),
      comment('b', { likeCount: 0 }),
      comment('c', { likeCount: 3, kind: 'reply' }),
      comment('d', { status: 'unsupported' }),
      comment('e', { status: 'unavailable', likeCount: 99 }),
    ])
    expect(stats).toEqual({
      total: 5,
      replies: 1,
      withLikeData: 3,
      likeSum: 13,
      likeAvg: 13 / 3,
      likeMedian: 3,
      hits: 2,
      hitRate: 2 / 3,
    })
  })

  it('handles no like data', () => {
    expect(computeStats([comment('a', { status: 'pending' })])).toMatchObject({ likeAvg: 0, hitRate: 0 })
  })

  it('computes the median', () => {
    expect(median([])).toBe(0)
    expect(median([5, 1, 3])).toBe(3)
    expect(median([4, 1, 3, 2])).toBe(2.5)
  })
})

describe('format', () => {
  it('formats numbers the German way', () => {
    expect(formatNumber(2705)).toBe('2.705')
    expect(formatDecimal(8.869)).toBe('8,9')
    expect(formatCompactDecimal(1)).toBe('1')
    expect(formatCompactDecimal(2.5)).toBe('2,5')
    // Intl separates the percent sign with a no-break space.
    expect(formatPercent(0.754)).toMatch(/^75\s%$/)
  })

  it('formats dates in the given time zone', () => {
    expect(formatDateTime('2026-10-09T13:13:16.407Z', 'Europe/Berlin')).toBe('09.10.2026, 15:13')
    expect(formatDateTime('2026-01-09T13:13:16.407Z', 'Europe/Berlin')).toBe('09.01.2026, 14:13')
    expect(formatMonth('2023-05-10T00:00:00.000Z', 'Europe/Berlin')).toBe('Mai 2023')
  })
})

describe('formatRelative', () => {
  const now = new Date('2026-10-10T12:00:00.000Z')
  it.each([
    ['2026-10-10T11:59:30.000Z', 'gerade eben'],
    ['2026-10-10T11:55:00.000Z', 'vor 5 Minuten'],
    ['2026-10-10T09:00:00.000Z', 'vor 3 Stunden'],
    ['2026-10-09T12:00:00.000Z', 'gestern'],
    ['2026-10-07T12:00:00.000Z', 'vor 3 Tagen'],
    ['2026-08-10T12:00:00.000Z', 'vor 2 Monaten'],
    ['2024-10-10T12:00:00.000Z', 'vor 2 Jahren'],
  ])('%s → %s', (iso, expected) => {
    expect(formatRelative(iso, now)).toBe(expected)
  })
})

describe('API error messages', () => {
  it('has a German title and hint for every code', () => {
    for (const message of Object.values(API_ERROR_MESSAGE)) {
      expect(message.title.length).toBeGreaterThan(0)
      expect(message.hint.length).toBeGreaterThan(0)
    }
  })
})

describe('testApiKey', () => {
  it('reports success with one quota unit', async () => {
    const api = fakeYouTubeApi()
    expect(await testApiKey('k', { fetch: api.fetch })).toEqual({ ok: true, quotaUsed: 1 })
    expect(api.calls[0]?.endpoint).toBe('videos')
  })

  it('reports an invalid key', async () => {
    const api = fakeYouTubeApi({}, () => googleError(400, 'badRequest', { detailReason: 'API_KEY_INVALID' }))
    const result = await testApiKey('k', { fetch: api.fetch })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('keyInvalid')
  })

  it('reports a non-fatal rejection as failure too', async () => {
    const api = fakeYouTubeApi({}, () => googleError(400, 'invalidParameter'))
    const result = await testApiKey('k', { fetch: api.fetch })
    expect(result.ok).toBe(false)
  })
})
