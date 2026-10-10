import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { isZip, readCsvFilesFromZip, readUpload } from './zipReader'

const fixture = readFileSync(resolve(process.cwd(), 'fixtures/sample-takeout.zip'))

describe('readCsvFilesFromZip', () => {
  it('returns every CSV of the fixture', async () => {
    const files = await readCsvFilesFromZip(fixture)
    expect(files.map((f) => f.name)).toEqual([
      'Takeout/YouTube und YouTube Music/Kommentare/Kommentare(1).csv',
      'Takeout/YouTube und YouTube Music/Kommentare/Kommentare.csv',
    ])
    expect(files.every((f) => f.content.startsWith('Kommentar-ID,'))).toBe(true)
  })

  it('finds CSVs in any folder and ignores other files', async () => {
    const zip = new JSZip()
    zip.file('Takeout/Some Localized Name/x/comments.CSV', 'a,b\n1,2')
    zip.file('Takeout/archive_browser.html', '<html></html>')
    zip.folder('Takeout/empty.csv')
    const files = await readCsvFilesFromZip(await zip.generateAsync({ type: 'uint8array' }))
    expect(files).toEqual([{ name: 'Takeout/Some Localized Name/x/comments.CSV', content: 'a,b\n1,2' }])
  })
})

describe('readUpload', () => {
  it('detects a ZIP by its content', async () => {
    expect(await isZip(fixture)).toBe(true)
    const files = await readUpload(new Blob([fixture]), 'whatever.bin')
    expect(files).toHaveLength(2)
  })

  it('accepts a single CSV file', async () => {
    const csv = new TextEncoder().encode('Kommentar-ID,Kommentartext\nx,y')
    expect(await isZip(csv)).toBe(false)
    expect(await readUpload(csv, 'Kommentare.csv')).toEqual([
      { name: 'Kommentare.csv', content: 'Kommentar-ID,Kommentartext\nx,y' },
    ])
    expect(await readUpload(new Blob([csv]), 'b.csv')).toEqual([
      { name: 'b.csv', content: 'Kommentar-ID,Kommentartext\nx,y' },
    ])
  })
})
