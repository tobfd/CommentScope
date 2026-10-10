import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Papa from 'papaparse'
import { describe, expect, it } from 'vitest'
import { normalizeTimestamp, parseTakeout, parseTakeoutCsvFiles } from './takeoutParser'
import type { Comment } from '../model/types'

const fixture = readFileSync(resolve(process.cwd(), 'fixtures/sample-takeout.zip'))

const DE_HEADERS = [
  'Kommentar-ID',
  'Kanal-ID',
  'Zeitstempel der Erstellung des Kommentars',
  'Preis',
  'Übergeordnete Kommentar-ID',
  'Playlist-ID',
  'Beitrags-ID',
  'Video-ID',
  'Kommentartext',
  'Kommentar-ID der obersten Ebene',
]

type Row = Partial<{
  id: string
  createdAt: string
  parentId: string
  playlistId: string
  postId: string
  videoId: string
  text: string
  topLevelId: string
}>

/** Builds a German-header CSV row in header order; the text is wrapped as one segment. */
function deRow(row: Row): string[] {
  return [
    row.id ?? '',
    'UCown',
    row.createdAt ?? '2025-01-01T00:00:00+00:00',
    '0',
    row.parentId ?? '',
    row.playlistId ?? '',
    row.postId ?? '',
    row.videoId ?? '',
    row.text ?? JSON.stringify({ text: 'hi' }),
    row.topLevelId ?? '',
  ]
}

function csv(headers: string[], rows: string[][]): string {
  return Papa.unparse({ fields: headers, data: rows }, { newline: '\n' })
}

function byId(comments: Comment[]): Map<string, Comment> {
  return new Map(comments.map((c) => [c.id, c]))
}

describe('parseTakeout with fixtures/sample-takeout.zip', async () => {
  const result = await parseTakeout(fixture)
  const comments = byId(result.comments)
  const get = (id: string): Comment => {
    const comment = comments.get(id)
    if (!comment) throw new Error(`comment ${id} missing`)
    return comment
  }

  it('reads both CSVs without warnings', () => {
    expect(result.filesUsed).toHaveLength(2)
    expect(result.filesSkipped).toEqual([])
    expect(result.warnings).toEqual([])
    expect(result.textFallbacks).toBe(0)
    expect(result.channelId).toBe('UCfakeChannelId0000000000')
  })

  it('imports all 8 comments sorted by date', () => {
    expect(result.comments.map((c) => c.id)).toEqual([
      'UgxFAKEtop0001',
      'UgxFAKEtop0002.AAAreply01',
      'UgxFAKEtop0003',
      'UgxFAKEtop0004',
      'UgxFAKEtop0005.BBBreply02',
      'UgxFAKEtop0006',
      'UgxFAKEtop0007',
      'UgxFAKEtop0008',
    ])
    expect(result.comments.every((c) => c.status === 'pending')).toBe(true)
  })

  it('derives the kind of each comment', () => {
    const kinds = Object.fromEntries(result.comments.map((c) => [c.id, c.kind]))
    expect(kinds).toEqual({
      UgxFAKEtop0001: 'video',
      'UgxFAKEtop0002.AAAreply01': 'reply',
      UgxFAKEtop0003: 'post',
      UgxFAKEtop0004: 'video',
      'UgxFAKEtop0005.BBBreply02': 'reply',
      UgxFAKEtop0006: 'playlist',
      UgxFAKEtop0007: 'video',
      UgxFAKEtop0008: 'video',
    })
  })

  it('normalizes timestamps with varying fraction length to UTC ISO', () => {
    expect(get('UgxFAKEtop0001').createdAt).toBe('2023-06-01T12:00:00.123Z')
    expect(get('UgxFAKEtop0002.AAAreply01').createdAt).toBe('2023-07-02T08:30:00.500Z')
    expect(get('UgxFAKEtop0004').createdAt).toBe('2025-03-03T10:00:00.000Z')
  })

  it('links a reply to its parent and top-level comment', () => {
    expect(get('UgxFAKEtop0002.AAAreply01')).toMatchObject({
      parentId: 'UgxFAKEtop0002',
      topLevelId: 'UgxFAKEtop0002',
      videoId: 'vid00000002',
      text: '@someone reply with mention',
    })
  })

  it('keeps a reply-to-reply parent ID as is', () => {
    expect(get('UgxFAKEtop0005.BBBreply02')).toMatchObject({
      kind: 'reply',
      parentId: 'UgxFAKEtop0005.BBBreply01',
      topLevelId: 'UgxFAKEtop0005',
      videoId: 'vid00000004',
    })
  })

  it('handles post and playlist comments (file without Playlist-ID column included)', () => {
    const post = get('UgxFAKEtop0003')
    expect(post.postId).toBe('UgkxFAKEpost0001')
    expect(post.videoId).toBeUndefined()
    expect(post.playlistId).toBeUndefined()

    const playlist = get('UgxFAKEtop0006')
    expect(playlist.playlistId).toBe('OLAKfakePlaylist0001')
    expect(playlist.videoId).toBeUndefined()
  })

  it('does not set parent IDs on top-level comments', () => {
    const top = get('UgxFAKEtop0001')
    expect(top.parentId).toBeUndefined()
    expect(top.topLevelId).toBeUndefined()
  })

  it('parses all text segment types', () => {
    expect(get('UgxFAKEtop0001').text).toBe('Plain top-level comment 🎉')
    expect(get('UgxFAKEtop0002.AAAreply01').segments).toEqual([
      { type: 'mention', text: '@someone', channelId: 'UCmention0001' },
      { type: 'text', text: ' reply with mention' },
    ])
    expect(get('UgxFAKEtop0004')).toMatchObject({
      text: 'Look at 127.0.0.1 and #hashtag',
      segments: [
        { type: 'text', text: 'Look at ' },
        { type: 'link', text: '127.0.0.1', url: 'http://127.0.0.1/' },
        { type: 'text', text: ' and ' },
        { type: 'hashtag', text: '#hashtag', tag: 'hashtag' },
      ],
    })
    expect(get('UgxFAKEtop0007')).toMatchObject({
      text: 'Nice tutorial see this video',
      segments: [
        { type: 'text', text: 'Nice tutorial' },
        { type: 'emoji', url: 'https://example.invalid/emoji.png' },
        { type: 'text', text: ' see ' },
        { type: 'videoLink', text: 'this video', videoId: 'vid00000001' },
      ],
    })
  })

  it('strips the zero-width space segment', () => {
    const reply = get('UgxFAKEtop0005.BBBreply02')
    expect(reply.text).toBe('@other reply to a reply')
    expect(reply.segments).toHaveLength(2)
  })

  it('keeps quotes, commas and newlines', () => {
    expect(get('UgxFAKEtop0008').text).toBe('Text with "quotes", commas,\nand a newline')
  })
})

describe('parseTakeoutCsvFiles', () => {
  it('keeps postId, playlistId and videoId on replies', () => {
    const content = csv(DE_HEADERS, [
      deRow({ id: 'P1.r1', parentId: 'P1', postId: 'UgkxPost' }),
      deRow({ id: 'L1.r1', parentId: 'L1', playlistId: 'OLAKlist' }),
      deRow({ id: 'V1.r1', parentId: 'V1', videoId: 'vid1' }),
    ])
    const comments = byId(parseTakeoutCsvFiles([{ name: 'a.csv', content }]).comments)

    expect(comments.get('P1.r1')).toMatchObject({ kind: 'reply', postId: 'UgkxPost', topLevelId: 'P1' })
    expect(comments.get('P1.r1')?.videoId).toBeUndefined()
    expect(comments.get('L1.r1')).toMatchObject({ kind: 'reply', playlistId: 'OLAKlist' })
    expect(comments.get('V1.r1')).toMatchObject({ kind: 'reply', videoId: 'vid1' })
  })

  it('maps columns by header name, not by position', () => {
    const headers = ['Kommentartext', 'Video-ID', 'Zeitstempel der Erstellung des Kommentars', 'Kommentar-ID']
    const content = csv(headers, [[JSON.stringify({ text: 'x' }), 'vid1', '2024-02-02T02:02:02+00:00', 'C1']])
    const [comment] = parseTakeoutCsvFiles([{ name: 'a.csv', content }]).comments
    expect(comment).toMatchObject({ id: 'C1', videoId: 'vid1', text: 'x', kind: 'video' })
  })

  it('accepts English headers', () => {
    const headers = [
      'Comment ID',
      'Channel ID',
      'Comment create timestamp',
      'Price',
      'Parent comment ID',
      'Post ID',
      'Video ID',
      'Comment text',
      'Top-level comment ID',
    ]
    const content = csv(headers, [
      ['E1', 'UCen', '2024-01-01T00:00:00+00:00', '0', '', '', 'vid1', '{"text":"hello"}', ''],
      ['E1.r', 'UCen', '2024-01-02T00:00:00+00:00', '0', 'E1', '', 'vid1', '{"text":"re"}', 'E1'],
    ])
    const result = parseTakeoutCsvFiles([{ name: 'comments.csv', content }])
    expect(result.warnings).toEqual([])
    expect(result.channelId).toBe('UCen')
    expect(result.comments.map((c) => [c.id, c.kind, c.text])).toEqual([
      ['E1', 'video', 'hello'],
      ['E1.r', 'reply', 're'],
    ])
  })

  it('tolerates a UTF-8 BOM, extra unknown columns and CRLF line endings', () => {
    const content =
      '\uFEFF' +
      csv([...DE_HEADERS, 'Neue Spalte'], [[...deRow({ id: 'B1', videoId: 'v' }), 'extra']]).replace(
        /\n/g,
        '\r\n',
      )
    const result = parseTakeoutCsvFiles([{ name: 'a.csv', content }])
    expect(result.warnings).toEqual([])
    expect(result.comments.map((c) => c.id)).toEqual(['B1'])
  })

  it('skips CSVs that are not comment exports', () => {
    const result = parseTakeoutCsvFiles([
      { name: 'other.csv', content: 'Video-ID,Titel\nv1,Something' },
      { name: 'empty.csv', content: '' },
      { name: 'c.csv', content: csv(DE_HEADERS, [deRow({ id: 'C1' })]) },
    ])
    expect(result.filesSkipped).toEqual(['other.csv', 'empty.csv'])
    expect(result.filesUsed).toEqual(['c.csv'])
    expect(result.comments).toHaveLength(1)
  })

  it('skips malformed rows with a warning and keeps the rest', () => {
    const good1 = csv(DE_HEADERS, [deRow({ id: 'G1' })])
    const lines = [
      good1,
      'G2,UCown,2025-01-01T00:00:00+00:00,0', // too few fields
      csv(DE_HEADERS, [deRow({ id: 'BADDATE', createdAt: 'gestern' })]).split('\n')[1],
      csv(DE_HEADERS, [deRow({ id: '' })]).split('\n')[1],
      csv(DE_HEADERS, [deRow({ id: 'G3' })]).split('\n')[1],
    ]
    const result = parseTakeoutCsvFiles([{ name: 'a.csv', content: lines.join('\n') }])

    expect(result.comments.map((c) => c.id)).toEqual(['G1', 'G3'])
    expect(result.warnings).toEqual([
      { file: 'a.csv', record: 2, message: 'expected 10 fields, got 4' },
      { file: 'a.csv', record: 3, message: 'invalid timestamp "gestern" for comment BADDATE' },
      { file: 'a.csv', record: 4, message: 'missing comment ID' },
    ])
  })

  it('survives an unterminated quote at the end of a file', () => {
    const content = `${csv(DE_HEADERS, [deRow({ id: 'G1' })])}\nG2,UCown,2025-01-01T00:00:00+00:00,0,,,,v,"{""text"":""cut`
    const result = parseTakeoutCsvFiles([{ name: 'a.csv', content }])
    expect(result.comments.map((c) => c.id)).toEqual(['G1'])
    expect(result.warnings.length).toBeGreaterThan(0)
  })

  it('imports a comment with unparseable text as raw text', () => {
    const content = csv(DE_HEADERS, [deRow({ id: 'T1', text: 'kein JSON {' })])
    const result = parseTakeoutCsvFiles([{ name: 'a.csv', content }])
    expect(result.comments[0]).toMatchObject({ id: 'T1', text: 'kein JSON {' })
    expect(result.textFallbacks).toBe(1)
  })

  it('derives topLevelId from the reply ID when the column is missing', () => {
    const headers = DE_HEADERS.filter((h) => h !== 'Kommentar-ID der obersten Ebene')
    const content = csv(headers, [deRow({ id: 'TOP.r1', parentId: 'TOP.r0' }).slice(0, -1)])
    const [comment] = parseTakeoutCsvFiles([{ name: 'a.csv', content }]).comments
    expect(comment).toMatchObject({ parentId: 'TOP.r0', topLevelId: 'TOP' })
  })

  it('drops duplicates across files and reports them', () => {
    const content = csv(DE_HEADERS, [deRow({ id: 'D1' })])
    const result = parseTakeoutCsvFiles([
      { name: 'a.csv', content },
      { name: 'b.csv', content },
    ])
    expect(result.comments).toHaveLength(1)
    expect(result.warnings).toEqual([{ file: 'b.csv', record: 1, message: 'duplicate comment D1' }])
  })
})

describe('normalizeTimestamp', () => {
  it.each([
    ['2026-10-09T13:13:16.407418+00:00', '2026-10-09T13:13:16.407Z'],
    ['2026-10-09T13:13:16.4+00:00', '2026-10-09T13:13:16.400Z'],
    ['2026-10-09T13:13:16+00:00', '2026-10-09T13:13:16.000Z'],
    ['2026-10-09T15:13:16.5+02:00', '2026-10-09T13:13:16.500Z'],
    ['2026-10-09T13:13:16Z', '2026-10-09T13:13:16.000Z'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeTimestamp(input)).toBe(expected)
  })

  it.each(['', 'gestern', '2026-10-09', '2026-13-45T99:99:99+00:00'])('rejects %j', (input) => {
    expect(normalizeTimestamp(input)).toBeUndefined()
  })
})
