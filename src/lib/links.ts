import type { Comment } from '../model/types'

const YT = 'https://www.youtube.com'

const enc = encodeURIComponent

export function videoUrl(videoId: string): string {
  return `${YT}/watch?v=${enc(videoId)}`
}

export function channelUrl(channelId: string): string {
  return `${YT}/channel/${enc(channelId)}`
}

export function hashtagUrl(tag: string): string {
  return `${YT}/hashtag/${enc(tag)}`
}

/**
 * Deep link to the comment itself (SPEC.md §4). Playlist pages do not support `lc`,
 * so playlist comments link to the playlist only.
 */
export function commentUrl(comment: Comment): string | undefined {
  if (comment.postId) return `${YT}/post/${enc(comment.postId)}?lc=${enc(comment.id)}`
  if (comment.videoId) return `${videoUrl(comment.videoId)}&lc=${enc(comment.id)}`
  if (comment.playlistId) return `${YT}/playlist?list=${enc(comment.playlistId)}`
  return undefined
}

/** Link to what the comment was written on (video, post or playlist), without highlighting it. */
export function contextUrl(comment: Comment): string | undefined {
  if (comment.postId) return `${YT}/post/${enc(comment.postId)}`
  if (comment.videoId) return videoUrl(comment.videoId)
  if (comment.playlistId) return `${YT}/playlist?list=${enc(comment.playlistId)}`
  return undefined
}

/** Only http(s) URLs from comment text may become links (no `javascript:` etc.). */
export function safeExternalUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : undefined
  } catch {
    return undefined
  }
}
