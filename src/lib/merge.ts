// Merging a newer Takeout export into the stored data (SPEC.md §4 v0.3). Matching is by comment ID.
import type { Comment } from '../model/types'

export type MergeSummary = {
  /** In the new export only. */
  added: number
  /** In both, same text. */
  unchanged: number
  /** In both, but the text differs (you edited the comment). */
  textChanged: number
  /** In the stored data only: kept and marked `missingFromExportSince`. */
  missing: number
  /** Previously marked missing, now back in the export. */
  returned: number
}

export type MergeResult = { comments: Comment[]; summary: MergeSummary }

/** Fields that come from the export; everything else (likes, status, history) is kept. */
function fromExport(stored: Comment, incoming: Comment): Comment {
  const { missingFromExportSince: _missing, ...rest } = stored
  const merged: Comment = { ...rest, text: incoming.text, segments: incoming.segments }
  // Structural IDs never change for a comment, but a newer parser may fill in more of them.
  for (const key of ['videoId', 'postId', 'playlistId', 'parentId', 'topLevelId'] as const) {
    if (incoming[key] && !merged[key]) merged[key] = incoming[key]
  }
  return merged
}

/**
 * Merges `incoming` (freshly parsed export) into `stored`:
 * - new IDs are added as they are (status `pending`),
 * - known IDs keep likes, status and history, but take text/segments from the export,
 * - IDs missing from the export are kept and marked with `missingFromExportSince = importedAt`
 *   (an earlier mark is kept; a mark is cleared when the comment shows up again).
 */
export function mergeImport(stored: readonly Comment[], incoming: readonly Comment[], importedAt: string): MergeResult {
  const incomingById = new Map(incoming.map((c) => [c.id, c]))
  const summary: MergeSummary = { added: 0, unchanged: 0, textChanged: 0, missing: 0, returned: 0 }
  const comments: Comment[] = []

  for (const comment of stored) {
    const match = incomingById.get(comment.id)
    if (match) {
      incomingById.delete(comment.id)
      if (comment.missingFromExportSince) summary.returned++
      if (comment.text === match.text) summary.unchanged++
      else summary.textChanged++
      comments.push(fromExport(comment, match))
    } else {
      summary.missing++
      comments.push({ ...comment, missingFromExportSince: comment.missingFromExportSince ?? importedAt })
    }
  }

  for (const comment of incomingById.values()) {
    summary.added++
    comments.push(comment)
  }

  comments.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
  return { comments, summary }
}
