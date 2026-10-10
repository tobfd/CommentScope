import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { parseTakeout } from '../import/takeoutParser'
import { readCsvFilesFromZip } from '../import/zipReader'
import type { Comment } from '../model/types'
import { mergeImport } from './merge'

const IMPORTED = '2026-10-10T12:00:00.000Z'

function comment(id: string, extra: Partial<Comment> = {}): Comment {
  return { id, kind: 'video', videoId: 'v', createdAt: '2025-01-01T00:00:00.000Z', text: id, segments: [], status: 'pending', ...extra }
}

describe('mergeImport', () => {
  const stored: Comment[] = [
    comment('keep', { status: 'ok', likeCount: 40, replyCount: 2, lastFetchedAt: 'T1', createdAt: '2024-01-01T00:00:00.000Z' }),
    comment('edited', { status: 'ok', likeCount: 3, text: 'alt', createdAt: '2024-02-01T00:00:00.000Z' }),
    comment('deleted', { status: 'ok', likeCount: 9, createdAt: '2024-03-01T00:00:00.000Z' }),
    comment('back', { status: 'unavailable', missingFromExportSince: '2026-01-01T00:00:00.000Z', createdAt: '2024-04-01T00:00:00.000Z' }),
    comment('stillGone', { missingFromExportSince: '2026-01-01T00:00:00.000Z', createdAt: '2024-05-01T00:00:00.000Z' }),
  ]
  const incoming: Comment[] = [
    comment('keep', { createdAt: '2024-01-01T00:00:00.000Z' }),
    comment('edited', { text: 'neu', segments: [{ type: 'text', text: 'neu' }], createdAt: '2024-02-01T00:00:00.000Z' }),
    comment('back', { createdAt: '2024-04-01T00:00:00.000Z' }),
    comment('fresh', { createdAt: '2026-10-01T00:00:00.000Z' }),
  ]
  const { comments, summary } = mergeImport(stored, incoming, IMPORTED)
  const byId = new Map(comments.map((c) => [c.id, c]))

  it('summarizes the merge', () => {
    expect(summary).toEqual({ added: 1, unchanged: 2, textChanged: 1, missing: 2, returned: 1 })
    expect(comments.map((c) => c.id)).toEqual(['keep', 'edited', 'deleted', 'back', 'stillGone', 'fresh'])
  })

  it('keeps likes, status and fetch time of known comments', () => {
    expect(byId.get('keep')).toEqual(stored[0])
  })

  it('takes the text of edited comments from the export', () => {
    expect(byId.get('edited')).toMatchObject({ text: 'neu', segments: [{ type: 'text', text: 'neu' }], likeCount: 3, status: 'ok' })
  })

  it('marks comments missing from the export instead of deleting them', () => {
    expect(byId.get('deleted')).toMatchObject({ likeCount: 9, status: 'ok', missingFromExportSince: IMPORTED })
    // An earlier mark keeps its original date.
    expect(byId.get('stillGone')?.missingFromExportSince).toBe('2026-01-01T00:00:00.000Z')
  })

  it('clears the mark when a comment is back in the export', () => {
    expect(byId.get('back')).not.toHaveProperty('missingFromExportSince')
    expect(byId.get('back')?.status).toBe('unavailable')
  })

  it('adds new comments as pending', () => {
    expect(byId.get('fresh')).toEqual(incoming[3])
  })

  it('does not mutate its input', () => {
    expect(stored[2]).not.toHaveProperty('missingFromExportSince')
  })
})

describe('mergeImport with a modified fixture export', () => {
  const fixture = readFileSync(resolve(process.cwd(), 'fixtures/sample-takeout.zip'))

  /** Builds a variant of the fixture: one row removed, one text edited, one row added. */
  async function modifiedFixture(): Promise<Uint8Array> {
    const files = await readCsvFilesFromZip(fixture)
    const zip = new JSZip()
    for (const file of files) {
      let content = file.content
        .split('\n')
        .filter((line) => !line.startsWith('UgxFAKEtop0003,')) // community-post comment deleted
        .join('\n')
      content = content.replace('Plain top-level comment 🎉', 'Plain top-level comment 🎉 (edited)')
      if (file.name.endsWith('Kommentare(1).csv')) {
        content += `UgxFAKEtop0009,UCfakeChannelId0000000000,2026-10-09T13:13:16.407418+00:00,0,,,,vid00000006,"{""text"":""Brand new comment""}",\n`
      }
      zip.file(file.name, content)
    }
    return zip.generateAsync({ type: 'uint8array' })
  }

  it('reports 1 new, 6 unchanged, 1 edited, 1 missing', async () => {
    const original = await parseTakeout(fixture)
    // Pretend the original import was enriched.
    const stored = original.comments.map((c) => ({ ...c, status: 'ok' as const, likeCount: 5, lastFetchedAt: 'T1' }))

    const variant = await parseTakeout(await modifiedFixture())
    expect(variant.warnings).toEqual([])
    const { comments, summary } = mergeImport(stored, variant.comments, IMPORTED)

    expect(summary).toEqual({ added: 1, unchanged: 6, textChanged: 1, missing: 1, returned: 0 })
    expect(comments).toHaveLength(9)
    const byId = new Map(comments.map((c) => [c.id, c]))
    expect(byId.get('UgxFAKEtop0003')).toMatchObject({ kind: 'post', likeCount: 5, missingFromExportSince: IMPORTED })
    expect(byId.get('UgxFAKEtop0001')).toMatchObject({ text: 'Plain top-level comment 🎉 (edited)', likeCount: 5 })
    expect(byId.get('UgxFAKEtop0009')).toMatchObject({ status: 'pending', text: 'Brand new comment' })
    expect(byId.get('UgxFAKEtop0005.BBBreply02')).toMatchObject({ likeCount: 5, parentId: 'UgxFAKEtop0005.BBBreply01' })
  })
})
