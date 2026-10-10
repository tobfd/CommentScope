/**
 * Manual end-to-end check: parses the real Takeout export in `data/` and runs a real
 * enrichment against the YouTube Data API with the key from `.env.local`.
 * Prints aggregates only. Never prints the key or any comment content.
 *
 * Usage: npm run check:api [-- path/to/takeout.zip]
 * Cost: roughly 20 quota units for the reference export (incl. a small probe).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { loadEnv } from 'vite'
import { enrichComments } from '../src/api/enrich'
import { createYouTubeClient } from '../src/api/youtubeClient'
import { parseTakeout } from '../src/import/takeoutParser'
import type { Comment, CommentKind, CommentStatus } from '../src/model/types'

function findZip(): string {
  const arg = process.argv[2]
  if (arg) return resolve(arg)
  const dataDir = resolve(process.cwd(), 'data')
  const zips = readdirSync(dataDir).filter((f) => f.toLowerCase().endsWith('.zip'))
  if (zips.length !== 1) {
    throw new Error(`expected exactly one ZIP in data/, found ${zips.length}; pass a path instead`)
  }
  return resolve(dataDir, zips[0] as string)
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2
}

const apiKey = loadEnv('development', process.cwd(), 'VITE_').VITE_YOUTUBE_API_KEY?.trim()
if (!apiKey) {
  console.error('VITE_YOUTUBE_API_KEY is missing in .env.local')
  process.exit(1)
}

const parsed = await parseTakeout(readFileSync(findZip()))
console.log(`Parsed comments: ${parsed.comments.length} (warnings: ${parsed.warnings.length})`)

const client = createYouTubeClient({ apiKey })
let lastPhase = ''
const result = await enrichComments(parsed.comments, client, {
  onProgress: ({ phase, done, total }) => {
    if (done === total && phase !== lastPhase) {
      lastPhase = phase
      console.log(`  ${phase.padEnd(8)} ${done}/${total}`)
    }
  },
})
const { comments } = result

console.log()
console.log(`Quota used:     ${result.quotaUsed}`)
if (result.error) {
  // The client redacts the key from all error messages.
  console.log(`Run stopped:    ${result.error.code}: ${result.error.message}`)
}

const STATUSES: CommentStatus[] = ['ok', 'unavailable', 'unsupported', 'error', 'pending']
const KINDS: CommentKind[] = ['video', 'reply', 'post', 'playlist']
const countBy = (list: Comment[], status: CommentStatus) => list.filter((c) => c.status === status).length

console.log()
console.log(`Status          ${STATUSES.map((s) => s.padStart(12)).join('')}`)
for (const kind of KINDS) {
  const list = comments.filter((c) => c.kind === kind)
  console.log(`  ${kind.padEnd(14)}${STATUSES.map((s) => String(countBy(list, s)).padStart(12)).join('')}`)
}
console.log(`  ${'total'.padEnd(14)}${STATUSES.map((s) => String(countBy(comments, s)).padStart(12)).join('')}`)

const likes = comments.filter((c) => c.status === 'ok').map((c) => c.likeCount ?? 0)
console.log()
console.log(
  `Likes (ok):     sum ${likes.reduce((a, b) => a + b, 0)}, max ${Math.max(0, ...likes)}, median ${median(likes)}, ` +
    `with ≥1 like ${likes.filter((l) => l > 0).length}/${likes.length}`,
)

const replyCounts = comments.flatMap((c) => (c.replyCount === undefined ? [] : [c.replyCount]))
console.log(`Reply counts:   ${replyCounts.length} top-level comments, sum ${replyCounts.reduce((a, b) => a + b, 0)}`)

const videoIds = new Set(comments.flatMap((c) => (c.videoId ? [c.videoId] : [])))
console.log(`Videos:         ${result.videos.size}/${videoIds.size} returned`)

// enrichComments skips post/playlist comments (SPEC.md §3.3). Probe both endpoints directly
// so a future API change is noticed. Costs up to 4 extra quota units.
console.log()
console.log('Unsupported probe (requested directly, should return nothing):')
const probeClient = createYouTubeClient({ apiKey })
for (const [label, predicate] of [
  ['post', (c: Comment) => c.postId !== undefined],
  ['playlist', (c: Comment) => c.postId === undefined && c.playlistId !== undefined],
] as const) {
  const group = parsed.comments.filter(predicate)
  const topLevel = group.filter((c) => !c.parentId)
  try {
    const viaComments = await probeClient.listComments(group.map((c) => c.id))
    const viaThreads = await probeClient.listCommentThreads(topLevel.map((c) => c.id))
    console.log(
      `  ${label.padEnd(9)} comments.list ${viaComments.items.size}/${group.length}, ` +
        `commentThreads.list ${viaThreads.items.size}/${topLevel.length}`,
    )
  } catch (e) {
    console.log(`  ${label.padEnd(9)} probe failed: ${e instanceof Error ? e.message : String(e)}`)
  }
}
console.log(`Probe quota:    ${probeClient.quotaUsed}`)

process.exitCode = result.error ? 1 : 0
