// CSV/JSON export of the visible comments. Loaded on demand (it pulls in Papa Parse).
import Papa from 'papaparse'
import type { ImportMeta } from '../model/dataset'
import { localDate, type Filters } from './filters'
import { formatDateTime } from './format'
import { KIND_LABEL, STATUS_LABEL } from './labels'
import { commentUrl } from './links'
import type { CommentView } from './sortSearch'

const BOM = '\uFEFF'

export type ExportRow = {
  id: string
  kind: string
  status: string
  createdAtLocal: string
  createdAtUtc: string
  text: string
  likes: number | ''
  replies: number | ''
  videoId: string
  videoTitle: string
  channelTitle: string
  channelId: string
  postId: string
  playlistId: string
  parentId: string
  missingSince: string
  url: string
}

/** Column headers in German, matching the UI; keys stay English in JSON. */
const CSV_HEADERS: Record<keyof ExportRow, string> = {
  id: 'Kommentar-ID',
  kind: 'Typ',
  status: 'Status',
  createdAtLocal: 'Datum (lokal)',
  createdAtUtc: 'Datum (UTC)',
  text: 'Text',
  likes: 'Likes',
  replies: 'Antworten',
  videoId: 'Video-ID',
  videoTitle: 'Videotitel',
  channelTitle: 'Kanal',
  channelId: 'Kanal-ID',
  postId: 'Beitrags-ID',
  playlistId: 'Playlist-ID',
  parentId: 'Übergeordnete Kommentar-ID',
  missingSince: 'Nicht mehr im Export seit',
  url: 'YouTube-Link',
}

export function toExportRow({ comment, video }: CommentView, timeZone?: string): ExportRow {
  return {
    id: comment.id,
    kind: KIND_LABEL[comment.kind],
    status: STATUS_LABEL[comment.status],
    createdAtLocal: formatDateTime(comment.createdAt, timeZone),
    createdAtUtc: comment.createdAt,
    text: comment.text,
    likes: comment.status === 'ok' ? (comment.likeCount ?? 0) : '',
    replies: comment.replyCount ?? '',
    videoId: comment.videoId ?? '',
    videoTitle: video?.title ?? '',
    channelTitle: video?.channelTitle ?? '',
    channelId: video?.channelId ?? '',
    postId: comment.postId ?? '',
    playlistId: comment.playlistId ?? '',
    parentId: comment.parentId ?? '',
    missingSince: comment.missingFromExportSince ? formatDateTime(comment.missingFromExportSince, timeZone) : '',
    url: commentUrl(comment) ?? '',
  }
}

/**
 * CSV for Excel with German locale: UTF-8 BOM (so umlauts render), semicolon delimiter,
 * CRLF. Cells starting with = + - @ are prefixed with ' so Excel does not run them as formulas.
 */
export function toCsv(views: readonly CommentView[], timeZone?: string): string {
  const keys = Object.keys(CSV_HEADERS) as (keyof ExportRow)[]
  const data = views.map((view) => {
    const row = toExportRow(view, timeZone)
    return keys.map((key) => row[key])
  })
  const csv = Papa.unparse(
    { fields: keys.map((key) => CSV_HEADERS[key]), data },
    { delimiter: ';', newline: '\r\n', escapeFormulae: true },
  )
  return BOM + csv
}

/** Full-fidelity JSON: raw comments (with segments) plus the joined video, filters and metadata. */
export function toJson(views: readonly CommentView[], filters: Filters, query: string, meta: ImportMeta, now = new Date()): string {
  return JSON.stringify(
    {
      exportedAt: now.toISOString(),
      source: { fileName: meta.fileName, importedAt: meta.importedAt, lastFetchedAt: meta.lastFetchedAt ?? null },
      filters: { ...filters, query: query.trim() || null },
      count: views.length,
      comments: views.map(({ comment, video }) => ({ ...comment, url: commentUrl(comment) ?? null, video: video ?? null })),
    },
    null,
    2,
  )
}

export function exportFileName(extension: 'csv' | 'json', now = new Date()): string {
  const day = localDate(now.toISOString())
  return `commentscope-${day}.${extension}`
}
