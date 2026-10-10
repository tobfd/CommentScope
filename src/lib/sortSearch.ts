import type { Comment, Video } from '../model/types'

export type SortKey = 'likes' | 'date' | 'replies' | 'length'
export type SortDir = 'asc' | 'desc'

/** A comment together with the video it belongs to (if known). */
export type CommentView = {
  comment: Comment
  video?: Video
}

export function textLength(text: string): number {
  // Count code points, so an emoji counts as one character.
  return [...text].length
}

/** Sort value; `undefined` means "no data" and always sorts last, regardless of direction. */
function sortValue(view: CommentView, key: SortKey): number | undefined {
  const { comment } = view
  switch (key) {
    case 'likes':
      return comment.status === 'ok' ? (comment.likeCount ?? 0) : undefined
    case 'replies':
      return comment.replyCount
    case 'date':
      return Date.parse(comment.createdAt)
    case 'length':
      return textLength(comment.text)
  }
}

export function sortComments(views: readonly CommentView[], key: SortKey, dir: SortDir): CommentView[] {
  const sign = dir === 'asc' ? 1 : -1
  return views
    .map((view) => ({ view, value: sortValue(view, key) }))
    .sort((a, b) => {
      if (a.value === undefined || b.value === undefined) {
        if (a.value !== b.value) return a.value === undefined ? 1 : -1
      } else if (a.value !== b.value) {
        return (a.value - b.value) * sign
      }
      // Stable, deterministic tie-break: newest first, then by ID.
      const byDate = b.view.comment.createdAt.localeCompare(a.view.comment.createdAt)
      return byDate || a.view.comment.id.localeCompare(b.view.comment.id)
    })
    .map(({ view }) => view)
}

/** Lowercases and strips diacritics, so "Muller" finds "Müller" and "cafe" finds "Café". */
export function normalizeForSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function haystack(view: CommentView): string {
  return normalizeForSearch(
    [view.comment.text, view.video?.title ?? '', view.video?.channelTitle ?? ''].join('\n'),
  )
}

/** Every whitespace-separated term must appear in the comment text, video title or channel name. */
export function searchComments(views: readonly CommentView[], query: string): CommentView[] {
  const terms = normalizeForSearch(query).split(/\s+/).filter(Boolean)
  if (terms.length === 0) return [...views]
  return views.filter((view) => {
    const text = haystack(view)
    return terms.every((term) => text.includes(term))
  })
}
