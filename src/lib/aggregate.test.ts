import Papa from 'papaparse'
import { describe, expect, it } from 'vitest'
import type { ImportMeta } from '../model/dataset'
import type { Comment, Video } from '../model/types'
import { channelRanking, groupByTarget, monthlySeries, sortGroups, timeBuckets, topComments } from './aggregate'
import { exportFileName, toCsv, toExportRow, toJson } from './export'
import { EMPTY_FILTERS } from './filters'
import type { CommentView } from './sortSearch'

const TZ = 'Europe/Berlin'

function comment(id: string, createdAt: string, extra: Partial<Comment> = {}): Comment {
  return { id, kind: 'video', createdAt, text: id, segments: [], status: 'ok', likeCount: 0, ...extra }
}

function video(id: string, channelId: string, channelTitle: string): Video {
  return { id, title: `Title ${id}`, channelId, channelTitle, thumbnailUrl: '' }
}

describe('monthlySeries', () => {
  it('counts comments and likes per local month and fills gaps', () => {
    const series = monthlySeries(
      [
        comment('a', '2024-01-31T23:30:00.000Z', { likeCount: 5 }), // 1 Feb in Berlin
        comment('b', '2024-01-15T10:00:00.000Z', { likeCount: 2 }),
        comment('c', '2024-04-02T10:00:00.000Z', { likeCount: 7, status: 'unavailable' }),
      ],
      TZ,
    )
    expect(series).toEqual([
      { month: '2024-01', comments: 1, likes: 2 },
      { month: '2024-02', comments: 1, likes: 5 },
      { month: '2024-03', comments: 0, likes: 0 },
      { month: '2024-04', comments: 1, likes: 0 },
    ])
  })

  it('crosses year boundaries', () => {
    const series = monthlySeries(
      [comment('a', '2023-11-10T10:00:00.000Z'), comment('b', '2024-02-10T10:00:00.000Z')],
      TZ,
    )
    expect(series.map((p) => p.month)).toEqual(['2023-11', '2023-12', '2024-01', '2024-02'])
  })

  it('handles no comments', () => {
    expect(monthlySeries([], TZ)).toEqual([])
  })
})

describe('timeBuckets', () => {
  // 2024-01-01 is a Monday. 02:30 UTC = 03:30 in Berlin.
  const comments = [
    comment('viral', '2024-01-01T02:30:00.000Z', { likeCount: 1000 }),
    ...Array.from({ length: 6 }, (_, i) =>
      comment(`m${i}`, `2024-01-0${2 + (i % 2) * 7}T17:00:00.000Z`, { likeCount: i }),
    ), // Tuesdays, 18:00 Berlin
    comment('noLikes', '2024-01-01T02:40:00.000Z', { status: 'unsupported', likeCount: undefined }),
  ]

  it('buckets by local weekday, Monday first, with n and low-sample flag', () => {
    const buckets = timeBuckets(comments, 'weekday', TZ)
    expect(buckets.map((b) => b.label)).toEqual(['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'])
    expect(buckets[0]).toEqual({ key: 'Mon', label: 'Mo', n: 1, mean: 1000, median: 1000, max: 1000, lowSample: true })
    expect(buckets[1]).toMatchObject({ n: 6, mean: 2.5, median: 2.5, max: 5, lowSample: false })
    expect(buckets[2]).toMatchObject({ n: 0, mean: 0, lowSample: true })
  })

  it('buckets by local hour 0–23 and ignores comments without like data', () => {
    const buckets = timeBuckets(comments, 'hour', TZ)
    expect(buckets).toHaveLength(24)
    expect(buckets[3]).toMatchObject({ n: 1, mean: 1000, lowSample: true })
    expect(buckets[18]).toMatchObject({ n: 6, lowSample: false })
    expect(buckets.reduce((sum, b) => sum + b.n, 0)).toBe(7)
  })
})

describe('channels, top comments, groups', () => {
  const A = video('va', 'UCa', 'Alpha')
  const B = video('vb', 'UCb', 'Beta')
  const views: CommentView[] = [
    { comment: comment('a1', '2024-01-01T10:00:00.000Z', { videoId: 'va', likeCount: 1 }), video: A },
    { comment: comment('a2', '2024-02-01T10:00:00.000Z', { videoId: 'va', likeCount: 3 }), video: A },
    { comment: comment('b1', '2024-03-01T10:00:00.000Z', { videoId: 'vb', likeCount: 50 }), video: B },
    {
      comment: comment('p1', '2024-04-01T10:00:00.000Z', { kind: 'post', postId: 'p', status: 'unsupported', likeCount: undefined }),
    },
    {
      comment: comment('p1.r', '2024-05-01T10:00:00.000Z', {
        kind: 'reply',
        postId: 'p',
        parentId: 'p1',
        status: 'unsupported',
        likeCount: undefined,
      }),
    },
    { comment: comment('gone', '2024-06-01T10:00:00.000Z', { videoId: 'deleted', status: 'unavailable' }) },
  ]

  it('ranks channels by comments and by likes', () => {
    const { byComments, byLikes } = channelRanking(views)
    expect(byComments.map((c) => [c.title, c.comments])).toEqual([
      ['Alpha', 2],
      ['Beta', 1],
    ])
    expect(byLikes.map((c) => [c.title, c.likes])).toEqual([
      ['Beta', 50],
      ['Alpha', 4],
    ])
  })

  it('lists the most-liked comments', () => {
    expect(topComments(views, 2).map((v) => v.comment.id)).toEqual(['b1', 'a2'])
  })

  it('groups by video, post (replies included) and deleted video', () => {
    const groups = groupByTarget(views)
    expect(groups.map((g) => [g.key, g.views.length, g.likes])).toEqual([
      ['video:va', 2, 4],
      ['video:vb', 1, 50],
      ['post:p', 2, 0],
      ['video:deleted', 1, 0],
    ])
    expect(sortGroups(groups, 'likes', 'desc').map((g) => g.key)).toEqual(['video:vb', 'video:va', 'video:deleted', 'post:p'])
    expect(sortGroups(groups, 'count', 'desc').map((g) => g.key)).toEqual(['post:p', 'video:va', 'video:deleted', 'video:vb'])
    expect(sortGroups(groups, 'count', 'asc')[0]?.key).toBe('video:deleted')
  })
})

describe('export', () => {
  const v = video('va', 'UCa', 'Kanal Ä')
  const views: CommentView[] = [
    {
      comment: comment('c1', '2026-10-09T13:13:16.407Z', {
        videoId: 'va',
        likeCount: 12,
        replyCount: 2,
        text: 'Grüße; "zitiert"\nzweite Zeile',
      }),
      video: v,
    },
    { comment: comment('c2', '2026-10-09T14:00:00.000Z', { kind: 'post', postId: 'p', status: 'unsupported', text: '=)' }) },
  ]

  it('builds rows with empty likes for comments without like data', () => {
    expect(toExportRow(views[1] as CommentView, TZ)).toMatchObject({ likes: '', status: 'Keine Likes verfügbar', kind: 'Community-Post' })
    expect(toExportRow(views[0] as CommentView, TZ)).toMatchObject({
      likes: 12,
      replies: 2,
      createdAtLocal: '09.10.2026, 15:13',
      url: 'https://www.youtube.com/watch?v=va&lc=c1',
    })
  })

  it('writes Excel-friendly CSV: BOM, semicolons, CRLF, quoting, formula guard', () => {
    const csv = toCsv(views, TZ)
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    const body = csv.slice(1)
    expect(body.split('\r\n')[0]?.startsWith('Kommentar-ID;Typ;Status;')).toBe(true)

    const parsed = Papa.parse<string[]>(body, { delimiter: ';', newline: '\r\n' }).data
    expect(parsed).toHaveLength(3)
    const header = parsed[0] as string[]
    const row1 = parsed[1] as string[]
    const row2 = parsed[2] as string[]
    expect(row1[header.indexOf('Text')]).toBe('Grüße; "zitiert"\nzweite Zeile')
    expect(row1[header.indexOf('Kanal')]).toBe('Kanal Ä')
    expect(row2[header.indexOf('Text')]).toBe("'=)")
    expect(row2[header.indexOf('Likes')]).toBe('')
  })

  it('writes JSON with filters, metadata and raw comments', () => {
    const meta: ImportMeta = {
      fileName: 'takeout.zip',
      importedAt: '2026-10-10T10:00:00.000Z',
      quotaUsed: 19,
      enriched: true,
      parseWarnings: 0,
    }
    const json = JSON.parse(toJson(views, { ...EMPTY_FILTERS, minLikes: 1 }, ' grüße ', meta, new Date('2026-10-10T12:00:00.000Z')))
    expect(json).toMatchObject({
      exportedAt: '2026-10-10T12:00:00.000Z',
      source: { fileName: 'takeout.zip', lastFetchedAt: null },
      filters: { minLikes: 1, query: 'grüße' },
      count: 2,
    })
    expect(json.comments[0]).toMatchObject({ id: 'c1', text: 'Grüße; "zitiert"\nzweite Zeile', video: { channelTitle: 'Kanal Ä' } })
    expect(json.comments[1].video).toBeNull()
  })

  it('names files by local date', () => {
    expect(exportFileName('csv', new Date('2026-10-10T12:00:00.000Z'))).toBe('commentscope-2026-10-10.csv')
  })
})
