import { describe, expect, it } from 'vitest'
import type { Comment, LikeSnapshot } from '../model/types'
import {
  appendSnapshots,
  groupSnapshots,
  hasHistory,
  likeGrowth,
  snapshotsForRun,
  sparkline,
  totalLikesOverTime,
  valueAt,
} from './history'

// Fake clock: fetch runs on fixed days.
const D1 = '2026-09-01T10:00:00.000Z'
const D2 = '2026-09-20T10:00:00.000Z'
const D3 = '2026-10-05T10:00:00.000Z'
const D4 = '2026-10-10T10:00:00.000Z'
const NOW = new Date('2026-10-10T12:00:00.000Z')

function comment(id: string, extra: Partial<Comment> = {}): Comment {
  return { id, kind: 'video', createdAt: '2026-01-01T00:00:00.000Z', text: '', segments: [], status: 'ok', ...extra }
}

function snap(commentId: string, at: string, likeCount: number, replyCount?: number): LikeSnapshot {
  return replyCount === undefined ? { commentId, at, likeCount } : { commentId, at, likeCount, replyCount }
}

describe('snapshotsForRun', () => {
  const history = groupSnapshots([snap('a', D1, 10, 1), snap('b', D1, 5)])

  it('writes a snapshot only when likes or replies changed', () => {
    const result = snapshotsForRun(history, [
      comment('a', { likeCount: 12, replyCount: 1, lastFetchedAt: D2 }), // likes changed
      comment('b', { likeCount: 5, lastFetchedAt: D2 }), // unchanged
      comment('c', { likeCount: 0, lastFetchedAt: D2 }), // first observation
    ])
    expect(result).toEqual([snap('a', D2, 12, 1), snap('c', D2, 0)])
  })

  it('treats a reply-count change as a change', () => {
    expect(snapshotsForRun(history, [comment('a', { likeCount: 10, replyCount: 2, lastFetchedAt: D2 })])).toEqual([
      snap('a', D2, 10, 2),
    ])
  })

  it('skips comments without fresh like data', () => {
    expect(
      snapshotsForRun(history, [
        comment('a', { likeCount: 99, lastFetchedAt: D1 }), // not fetched after the last snapshot
        comment('b', { status: 'unavailable', likeCount: 7, lastFetchedAt: D2 }),
        comment('c', { status: 'pending' }),
        comment('d', { status: 'unsupported', kind: 'post', postId: 'p' }),
      ]),
    ).toEqual([])
  })
})

describe('appendSnapshots / groupSnapshots', () => {
  it('appends sorted by time without mutating the input', () => {
    const history = groupSnapshots([snap('a', D2, 2), snap('a', D1, 1)])
    expect(history.get('a')?.map((s) => s.at)).toEqual([D1, D2])
    const next = appendSnapshots(history, [snap('a', D3, 3), snap('b', D3, 9)])
    expect(next.get('a')?.map((s) => s.likeCount)).toEqual([1, 2, 3])
    expect(next.get('b')).toHaveLength(1)
    expect(history.get('a')).toHaveLength(2)
  })
})

describe('likeGrowth', () => {
  // a: 10 on D1, 15 on D2 (unchanged on D3), 20 on D4.
  const a = [snap('a', D1, 10), snap('a', D2, 15), snap('a', D4, 20)]
  const aComment = comment('a', { likeCount: 20, lastFetchedAt: D4 })

  it('since last fetch: difference written by the latest fetch', () => {
    expect(likeGrowth(a, aComment, 'lastFetch', NOW)).toBe(5)
  })

  it('since last fetch: 0 when the latest fetch changed nothing', () => {
    const unchanged = comment('a', { likeCount: 20, lastFetchedAt: '2026-10-10T11:00:00.000Z' })
    expect(likeGrowth(a, unchanged, 'lastFetch', NOW)).toBe(0)
  })

  it('7 and 30 days: change since the value at now − window', () => {
    // NOW − 7d = 2026-10-03 → value then: 15 (from D2).
    expect(likeGrowth(a, aComment, '7d', NOW)).toBe(5)
    // NOW − 30d = 2026-09-10 → value then: 10 (from D1).
    expect(likeGrowth(a, aComment, '30d', NOW)).toBe(10)
  })

  it('two quick refreshes: lastFetch is 0, the 7-day window still shows growth', () => {
    const quick = [snap('q', D3, 100), snap('q', '2026-10-10T11:00:00.000Z', 110)]
    const refreshedAgain = comment('q', { likeCount: 110, lastFetchedAt: '2026-10-10T11:05:00.000Z' })
    expect(likeGrowth(quick, refreshedAgain, 'lastFetch', NOW)).toBe(0)
    expect(likeGrowth(quick, refreshedAgain, '7d', NOW)).toBe(10)
  })

  it('history shorter than the window: growth since the first observation', () => {
    const young = [snap('y', D3, 3), snap('y', D4, 8)]
    expect(likeGrowth(young, comment('y', { likeCount: 8, lastFetchedAt: D4 }), '30d', NOW)).toBe(5)
  })

  it('can be negative', () => {
    const lost = [snap('l', D3, 10), snap('l', D4, 8)]
    expect(likeGrowth(lost, comment('l', { likeCount: 8, lastFetchedAt: D4 }), 'lastFetch', NOW)).toBe(-2)
  })

  it('is undefined with a single observation or without like data', () => {
    const one = [snap('o', D4, 3)]
    expect(likeGrowth(one, comment('o', { likeCount: 3, lastFetchedAt: D4 }), 'lastFetch', NOW)).toBeUndefined()
    expect(likeGrowth(one, comment('o', { likeCount: 3, lastFetchedAt: D4 }), '7d', NOW)).toBeUndefined()
    expect(likeGrowth(undefined, comment('o', { likeCount: 3, lastFetchedAt: D4 }), '7d', NOW)).toBeUndefined()
    expect(likeGrowth(a, comment('a', { status: 'unavailable', lastFetchedAt: D4 }), '7d', NOW)).toBeUndefined()
  })

  it('a single snapshot that was re-fetched unchanged reports 0', () => {
    const one = [snap('o', D1, 3)]
    expect(likeGrowth(one, comment('o', { likeCount: 3, lastFetchedAt: D4 }), 'lastFetch', NOW)).toBe(0)
    expect(likeGrowth(one, comment('o', { likeCount: 3, lastFetchedAt: D4 }), '30d', NOW)).toBe(0)
  })
})

describe('valueAt / sparkline / totals', () => {
  const a = [snap('a', D1, 10), snap('a', D3, 20)]
  const b = [snap('b', D2, 5)]

  it('finds the value at a point in time', () => {
    expect(valueAt(a, '2026-08-01T00:00:00.000Z')).toBeUndefined()
    expect(valueAt(a, D2)?.likeCount).toBe(10)
    expect(valueAt(a, D3)?.likeCount).toBe(20)
  })

  it('builds a sparkline only with two or more snapshots, carrying the last value forward', () => {
    expect(sparkline(b, D4)).toBeUndefined()
    expect(sparkline(a, D4)).toEqual([
      { t: Date.parse(D1), v: 10 },
      { t: Date.parse(D3), v: 20 },
      { t: Date.parse(D4), v: 20 },
    ])
    expect(sparkline(a, D3)).toHaveLength(2)
  })

  it('sums likes over time for the selected comments', () => {
    const history = new Map([
      ['a', a],
      ['b', b],
    ])
    expect(totalLikesOverTime(history, ['a', 'b'], D4)).toEqual([
      { at: D1, likes: 10 },
      { at: D2, likes: 15 },
      { at: D3, likes: 25 },
      { at: D4, likes: 25 },
    ])
    expect(totalLikesOverTime(history, ['b'])).toEqual([{ at: D2, likes: 5 }])
    expect(totalLikesOverTime(history, [], D4)).toEqual([])
  })

  it('detects whether any history exists', () => {
    expect(hasHistory(new Map([['b', b]]))).toBe(false)
    expect(hasHistory(new Map([['a', a]]))).toBe(true)
  })
})
