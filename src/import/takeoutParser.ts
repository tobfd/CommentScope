import Papa from 'papaparse'
import { parseCommentText } from './commentText'
import type { Comment, CommentKind } from '../model/types'
import { readUpload, type CsvFile, type ZipInput } from './zipReader'

/** Canonical column keys, independent of the export language. */
export type ColumnKey =
  | 'id'
  | 'channelId'
  | 'createdAt'
  | 'price'
  | 'parentId'
  | 'playlistId'
  | 'postId'
  | 'videoId'
  | 'text'
  | 'topLevelId'

/**
 * Header aliases per column. Adding an export language means adding one entry per column.
 * German headers are verified against a real export; English ones are not (SPEC.md §3.1).
 */
export const COLUMN_ALIASES: Record<ColumnKey, readonly string[]> = {
  id: ['Kommentar-ID', 'Comment ID'],
  channelId: ['Kanal-ID', 'Channel ID'],
  createdAt: ['Zeitstempel der Erstellung des Kommentars', 'Comment create timestamp'],
  price: ['Preis', 'Price'],
  parentId: ['Übergeordnete Kommentar-ID', 'Parent comment ID'],
  playlistId: ['Playlist-ID', 'Playlist ID'],
  postId: ['Beitrags-ID', 'Post ID'],
  videoId: ['Video-ID', 'Video ID'],
  text: ['Kommentartext', 'Comment text'],
  topLevelId: ['Kommentar-ID der obersten Ebene', 'Top-level comment ID'],
}

/** Columns a CSV must have to be recognized as a comments file. */
const REQUIRED_COLUMNS: readonly ColumnKey[] = ['id', 'createdAt', 'text']

function normalizeHeader(header: string): string {
  return header.replace(/^\uFEFF/, '').trim().normalize('NFC').toLowerCase()
}

const HEADER_LOOKUP: ReadonlyMap<string, ColumnKey> = new Map(
  (Object.entries(COLUMN_ALIASES) as [ColumnKey, readonly string[]][]).flatMap(
    ([key, aliases]) => aliases.map((alias) => [normalizeHeader(alias), key] as const),
  ),
)

export type ParseWarning = {
  file: string
  /** 1-based data record number (header excluded); absent for file-level warnings. */
  record?: number
  message: string
}

export type ParseResult = {
  /** Sorted by `createdAt` ascending, unique by `id`. */
  comments: Comment[]
  warnings: ParseWarning[]
  /** Your own channel ID, taken from the first row that has one. */
  channelId?: string
  filesUsed: string[]
  /** CSV files whose header did not look like a comments export. */
  filesSkipped: string[]
  /** Comments whose text could not be parsed as segments and was kept as the raw string. */
  textFallbacks: number
}

type RawRow = Partial<Record<ColumnKey, string>>

function emptyToUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

/**
 * Parses an ISO 8601 timestamp with any number of fraction digits
 * (`…:16.407418+00:00`, `…:00.5+00:00`, `…:05+00:00`) and returns it in UTC.
 */
export function normalizeTimestamp(value: string): string | undefined {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/.exec(
    value.trim(),
  )
  if (!match) return undefined
  const [, base, fraction = '', zone = 'Z'] = match
  const millis = fraction.slice(0, 3).padEnd(3, '0')
  const date = new Date(`${base}.${millis}${zone}`)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

function kindOf(row: { parentId?: string; postId?: string; playlistId?: string }): CommentKind {
  if (row.parentId) return 'reply'
  if (row.postId) return 'post'
  if (row.playlistId) return 'playlist'
  return 'video'
}

type RowOutcome =
  | { comment: Comment; channelId?: string; textParsed: boolean }
  | { error: string }

function toComment(raw: RawRow): RowOutcome {
  const id = emptyToUndefined(raw.id)
  if (!id) return { error: 'missing comment ID' }

  const rawTimestamp = raw.createdAt ?? ''
  const createdAt = normalizeTimestamp(rawTimestamp)
  if (!createdAt) return { error: `invalid timestamp "${rawTimestamp}" for comment ${id}` }

  const parentId = emptyToUndefined(raw.parentId)
  // Context IDs are kept for every kind: a reply under a post still needs its postId.
  const videoId = emptyToUndefined(raw.videoId)
  const postId = emptyToUndefined(raw.postId)
  const playlistId = emptyToUndefined(raw.playlistId)
  const topLevelId =
    emptyToUndefined(raw.topLevelId) ?? (parentId && id.includes('.') ? id.split('.')[0] : undefined)

  const { text, segments, parsed: textParsed } = parseCommentText(raw.text ?? '')

  const comment: Comment = {
    id,
    kind: kindOf({ parentId, postId, playlistId }),
    createdAt,
    text,
    segments,
    status: 'pending',
  }
  if (videoId) comment.videoId = videoId
  if (postId) comment.postId = postId
  if (playlistId) comment.playlistId = playlistId
  if (parentId) comment.parentId = parentId
  if (topLevelId) comment.topLevelId = topLevelId

  return { comment, channelId: emptyToUndefined(raw.channelId), textParsed }
}

/** Maps a raw header row to column keys; unknown headers map to null. */
function mapHeaders(headers: string[]): (ColumnKey | null)[] {
  return headers.map((h) => HEADER_LOOKUP.get(normalizeHeader(h)) ?? null)
}

type FileOutcome =
  | { kind: 'skipped' }
  | { kind: 'used'; rows: { record: number; outcome: RowOutcome }[]; warnings: ParseWarning[] }

function parseFile(file: CsvFile): FileOutcome {
  const content = file.content.replace(/^\uFEFF/, '')
  // Header mapping is done manually (not `header: true`) so unknown and missing columns are explicit.
  const parsed = Papa.parse<string[]>(content, {
    header: false,
    delimiter: ',',
    skipEmptyLines: 'greedy',
  })

  const [headerRow, ...dataRows] = parsed.data
  if (!headerRow) return { kind: 'skipped' }
  const columns = mapHeaders(headerRow)
  if (!REQUIRED_COLUMNS.every((key) => columns.includes(key))) return { kind: 'skipped' }

  const warnings: ParseWarning[] = []
  // Papa reports errors with the index into `data`, which includes the header row.
  const brokenRecords = new Map<number, string>()
  for (const error of parsed.errors) {
    if (error.row === undefined) {
      warnings.push({ file: file.name, message: `CSV: ${error.message}` })
    } else if (error.row > 0) {
      brokenRecords.set(error.row, error.message)
    }
  }

  const rows = dataRows.map((cells, index) => {
    const record = index + 1
    const csvError = brokenRecords.get(record)
    if (csvError !== undefined) return { record, outcome: { error: `CSV: ${csvError}` } }
    if (cells.length !== headerRow.length) {
      return {
        record,
        outcome: {
          error: `expected ${headerRow.length} fields, got ${cells.length}`,
        },
      }
    }
    const raw: RawRow = {}
    columns.forEach((key, i) => {
      if (key) raw[key] = cells[i]
    })
    try {
      return { record, outcome: toComment(raw) }
    } catch (e) {
      return { record, outcome: { error: e instanceof Error ? e.message : String(e) } }
    }
  })

  return { kind: 'used', rows, warnings }
}

/**
 * Parses all comment CSVs of a Takeout export. CSVs are recognized by their header row,
 * columns are mapped by header name. Malformed rows are skipped and reported in `warnings`.
 */
export function parseTakeoutCsvFiles(files: CsvFile[]): ParseResult {
  const result: ParseResult = {
    comments: [],
    warnings: [],
    filesUsed: [],
    filesSkipped: [],
    textFallbacks: 0,
  }
  const byId = new Map<string, Comment>()

  for (const file of files) {
    let outcome: FileOutcome
    try {
      outcome = parseFile(file)
    } catch (e) {
      result.warnings.push({
        file: file.name,
        message: `file could not be parsed: ${e instanceof Error ? e.message : String(e)}`,
      })
      continue
    }
    if (outcome.kind === 'skipped') {
      result.filesSkipped.push(file.name)
      continue
    }

    result.filesUsed.push(file.name)
    result.warnings.push(...outcome.warnings)
    for (const { record, outcome: row } of outcome.rows) {
      if ('error' in row) {
        result.warnings.push({ file: file.name, record, message: row.error })
        continue
      }
      if (byId.has(row.comment.id)) {
        result.warnings.push({ file: file.name, record, message: `duplicate comment ${row.comment.id}` })
        continue
      }
      byId.set(row.comment.id, row.comment)
      result.channelId ??= row.channelId
      if (!row.textParsed) result.textFallbacks++
    }
  }

  result.comments = [...byId.values()].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  )
  return result
}

/** Reads a Takeout ZIP (or a single comments CSV) and parses it. */
export async function parseTakeout(input: ZipInput, name?: string): Promise<ParseResult> {
  return parseTakeoutCsvFiles(await readUpload(input, name))
}
