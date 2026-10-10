import { safeExternalUrl } from '../lib/links'
import type { TextSegment } from '../model/types'

const ZERO_WIDTH_SPACE = /\u200B/g

export type ParsedCommentText = {
  text: string
  segments: TextSegment[]
  /** False if the raw value could not be parsed and was kept as plain text. */
  parsed: boolean
}

function stripZeroWidth(value: string): string {
  return value.replace(ZERO_WIDTH_SPACE, '')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getString(obj: unknown, key: string): string | undefined {
  if (!isRecord(obj)) return undefined
  const value = obj[key]
  return typeof value === 'string' ? value : undefined
}

/** Maps one raw Takeout segment object. Returns null for segments that carry nothing. */
function toSegment(raw: unknown): TextSegment | null {
  if (!isRecord(raw)) return null
  const text = stripZeroWidth(getString(raw, 'text') ?? '')

  // Takeout URLs are untrusted: some exports contain "Failed to get emoji URL" instead of a URL.
  // Only http(s) URLs are kept; a broken emoji becomes a placeholder, a broken link plain text.
  const emojiUrl = getString(raw.emoji, 'customEmojiUrl')
  if (emojiUrl !== undefined) {
    const url = safeExternalUrl(emojiUrl)
    return url === undefined ? { type: 'emoji' } : { type: 'emoji', url }
  }

  const channelId = getString(raw.mention, 'externalChannelId')
  if (channelId !== undefined) return { type: 'mention', text, channelId }

  const linkUrl = getString(raw.link, 'linkUrl')
  if (linkUrl !== undefined) {
    const url = safeExternalUrl(linkUrl)
    if (url !== undefined) return { type: 'link', text, url }
    return text === '' ? null : { type: 'text', text }
  }

  const videoId = getString(raw.videoLink, 'externalVideoId')
  if (videoId !== undefined) return { type: 'videoLink', text, videoId }

  const tag = getString(raw.hashtag, 'hashtag')
  if (tag !== undefined) return { type: 'hashtag', text, tag }

  // Unknown segment types degrade to plain text so nothing is lost.
  return text === '' ? null : { type: 'text', text }
}

function segmentText(segment: TextSegment): string {
  return segment.type === 'emoji' ? '' : segment.text
}

/**
 * Parses the Takeout `Kommentartext` value: a comma-separated list of JSON objects
 * without surrounding brackets. Never throws; falls back to the raw string.
 */
export function parseCommentText(raw: string): ParsedCommentText {
  if (raw.trim() === '') return { text: '', segments: [], parsed: true }

  let data: unknown
  try {
    data = JSON.parse(`[${raw}]`)
  } catch {
    return fallback(raw)
  }
  // Raw values like `42` or `"abc"` are valid JSON but not segment lists.
  if (!Array.isArray(data) || !data.every(isRecord)) return fallback(raw)

  const segments = data.map(toSegment).filter((s): s is TextSegment => s !== null)
  return { text: segments.map(segmentText).join(''), segments, parsed: true }
}

function fallback(raw: string): ParsedCommentText {
  const text = stripZeroWidth(raw)
  return { text, segments: text === '' ? [] : [{ type: 'text', text }], parsed: false }
}
