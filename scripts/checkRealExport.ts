/**
 * Manual sanity check of the parser against the owner's real Takeout export in `data/`.
 * Prints aggregates only (counts, date range, warnings without comment text), never content.
 *
 * Usage: npm run check:real [-- path/to/takeout.zip]
 */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseTakeout } from '../src/import/takeoutParser'

/** Reference numbers from SPEC.md §3.1. */
const EXPECTED = {
  total: 329,
  replies: 55,
  repliesToReplies: 12,
  distinctVideos: 290,
  postComments: 8,
  playlistComments: 1,
  firstMonth: '2023-05',
  lastMonth: '2026-10',
}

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

const zipPath = findZip()
const result = await parseTakeout(readFileSync(zipPath))
const { comments } = result

const count = (predicate: (c: (typeof comments)[number]) => boolean): number =>
  comments.filter(predicate).length

const actual = {
  total: comments.length,
  replies: count((c) => c.kind === 'reply'),
  repliesToReplies: count((c) => c.kind === 'reply' && (c.parentId?.includes('.') ?? false)),
  distinctVideos: new Set(comments.flatMap((c) => (c.videoId ? [c.videoId] : []))).size,
  postComments: count((c) => c.postId !== undefined),
  playlistComments: count((c) => c.playlistId !== undefined),
  firstMonth: comments[0]?.createdAt.slice(0, 7) ?? '-',
  lastMonth: comments.at(-1)?.createdAt.slice(0, 7) ?? '-',
}

const kinds = Object.fromEntries(
  (['video', 'reply', 'post', 'playlist'] as const).map((k) => [k, count((c) => c.kind === k)]),
)

console.log(`Files used:     ${result.filesUsed.length}`)
console.log(`Files skipped:  ${result.filesSkipped.length}`)
console.log(`Warnings:       ${result.warnings.length}`)
for (const w of result.warnings) {
  console.log(`  - ${w.file}${w.record ? ` #${w.record}` : ''}: ${w.message}`)
}
console.log(`Text fallbacks: ${result.textFallbacks}`)
console.log(`Kinds:          ${JSON.stringify(kinds)}`)
console.log()

let failed = false
for (const key of Object.keys(EXPECTED) as (keyof typeof EXPECTED)[]) {
  const ok = actual[key] === EXPECTED[key]
  if (!ok) failed = true
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${key.padEnd(18)} expected ${EXPECTED[key]}, got ${actual[key]}`)
}

process.exitCode = failed || result.warnings.length > 0 ? 1 : 0
