import { describe, expect, it } from 'vitest'
import type { Comment, Video } from '../model/types'
import {
  activeFilterCount,
  applyFilters,
  channelOptions,
  EMPTY_FILTERS,
  filterChips,
  localDate,
  parseBound,
  type Filters,
} from './filters'
import type { CommentView } from './sortSearch'

const TZ = 'Europe/Berlin'

function video(id: string, channelId: string, channelTitle: string): Video {
  return { id, title: id, channelId, channelTitle, thumbnailUrl: '' }
}

function view(id: string, extra: Partial<Comment> = {}, v?: Video): CommentView {
  return {
    comment: { id, kind: 'video', createdAt: '2025-01-01T12:00:00.000Z', text: id, segments: [], status: 'ok', ...extra },
    video: v,
  }
}

const A = video('va', 'UCa', 'Alpha')
const B = video('vb', 'UCb', 'Beta')

const VIEWS: CommentView[] = [
  view('c1', { likeCount: 0, createdAt: '2024-12-31T22:30:00.000Z' }, A), // 2024-12-31 23:30 in Berlin
  view('c2', { likeCount: 10, createdAt: '2024-12-31T23:30:00.000Z' }, A), // 2025-01-01 00:30 in Berlin
  view('c3', { likeCount: 50, kind: 'reply', parentId: 'c2' }, B),
  view('c4', { kind: 'post', postId: 'p', status: 'unsupported' }),
  view('c5', { status: 'unavailable', likeCount: 99 }, B),
]

const ids = (list: CommentView[]) => list.map((v) => v.comment.id)
const filter = (f: Partial<Filters>) => ids(applyFilters(VIEWS, { ...EMPTY_FILTERS, ...f }, TZ))

describe('applyFilters', () => {
  it('returns everything without filters', () => {
    expect(filter({})).toEqual(['c1', 'c2', 'c3', 'c4', 'c5'])
  })

  it('filters by local date, bounds inclusive', () => {
    expect(localDate('2024-12-31T23:30:00.000Z', TZ)).toBe('2025-01-01')
    expect(filter({ to: '2024-12-31' })).toEqual(['c1'])
    expect(filter({ from: '2025-01-01' })).toEqual(['c2', 'c3', 'c4', 'c5'])
    expect(filter({ from: '2025-01-01', to: '2025-01-01' })).toEqual(['c2', 'c3', 'c4', 'c5'])
  })

  it('filters by likes and drops comments without like data', () => {
    expect(filter({ minLikes: 10 })).toEqual(['c2', 'c3'])
    expect(filter({ maxLikes: 10 })).toEqual(['c1', 'c2'])
    expect(filter({ minLikes: 0 })).toEqual(['c1', 'c2', 'c3'])
  })

  it('filters by kind and status (multi-select)', () => {
    expect(filter({ kinds: ['reply', 'post'] })).toEqual(['c3', 'c4'])
    expect(filter({ statuses: ['unsupported', 'unavailable'] })).toEqual(['c4', 'c5'])
  })

  it('filters by channel and drops comments without a channel', () => {
    expect(filter({ channelIds: ['UCb'] })).toEqual(['c3', 'c5'])
    expect(filter({ channelIds: ['UCa', 'UCb'] })).toEqual(['c1', 'c2', 'c3', 'c5'])
  })

  it('filters comments that are no longer in the export', () => {
    const views = [...VIEWS, view('gone', { missingFromExportSince: '2026-10-10T00:00:00.000Z' }, A)]
    expect(ids(applyFilters(views, { ...EMPTY_FILTERS, missingOnly: true }, TZ))).toEqual(['gone'])
    expect(activeFilterCount({ ...EMPTY_FILTERS, missingOnly: true })).toBe(1)
    const [chip] = filterChips({ ...EMPTY_FILTERS, missingOnly: true }, new Map())
    expect(chip?.label).toBe('Nicht mehr im Export')
    expect(chip?.remove({ ...EMPTY_FILTERS, missingOnly: true }).missingOnly).toBeUndefined()
  })

  it('combines filters with AND', () => {
    expect(filter({ channelIds: ['UCa', 'UCb'], minLikes: 5, kinds: ['video'] })).toEqual(['c2'])
  })
})

describe('chips and counts', () => {
  const names = new Map([['UCa', 'Alpha']])

  it('creates one chip per condition and removes it', () => {
    const f: Filters = {
      from: '2024-05-01',
      to: '2024-12-31',
      minLikes: 10,
      kinds: ['reply'],
      statuses: ['ok'],
      channelIds: ['UCa', 'UCzz'],
    }
    const chips = filterChips(f, names)
    expect(chips.map((c) => c.label)).toEqual([
      '01.05.2024 – 31.12.2024',
      '≥ 10 Likes',
      'Antwort',
      'OK',
      'Alpha',
      'UCzz',
    ])
    expect(activeFilterCount(f)).toBe(6)

    const withoutAlpha = chips.find((c) => c.id === 'channel:UCa')?.remove(f)
    expect(withoutAlpha?.channelIds).toEqual(['UCzz'])
    const withoutDate = chips[0]?.remove(f)
    expect(withoutDate).toMatchObject({ from: undefined, to: undefined, minLikes: 10 })
  })

  it('labels open ranges', () => {
    expect(filterChips({ ...EMPTY_FILTERS, from: '2024-05-01' }, names)[0]?.label).toBe('ab 01.05.2024')
    expect(filterChips({ ...EMPTY_FILTERS, to: '2024-05-01' }, names)[0]?.label).toBe('bis 01.05.2024')
    expect(filterChips({ ...EMPTY_FILTERS, maxLikes: 1000 }, names)[0]?.label).toBe('≤ 1.000 Likes')
    expect(filterChips({ ...EMPTY_FILTERS, minLikes: 1, maxLikes: 5 }, names)[0]?.label).toBe('1–5 Likes')
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0)
  })
})

describe('channelOptions', () => {
  it('lists channels by comment count', () => {
    expect(channelOptions(VIEWS)).toEqual([
      { channelId: 'UCa', title: 'Alpha', count: 2 },
      { channelId: 'UCb', title: 'Beta', count: 2 },
    ])
  })
})

describe('parseBound', () => {
  it.each([
    ['', undefined],
    ['  ', undefined],
    ['10', 10],
    ['3.7', 3],
    ['-1', undefined],
    ['abc', undefined],
  ])('%j → %j', (input, expected) => {
    expect(parseBound(input)).toBe(expected)
  })
})
