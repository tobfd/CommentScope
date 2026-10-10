# CommentScope — Spec

> Working title. A read-only, local-first web app: upload the Google Takeout ZIP of **one** YouTube account and get a searchable, sortable dashboard of your own comments, enriched with live like counts from the YouTube Data API.

## 1. Problem

Google's "My Activity → YouTube comments" page is the only built-in overview of your own comments, and it is close to useless:

- no like counts, no creator hearts
- only the time of day in the list; the full date and full text are hidden behind "Details"
- no sorting, no filtering, no search
- unusable beyond a handful of comments

## 2. Goals / Non-goals

**Goals**
- Import all own comments from **one Takeout ZIP** (one account per import)
- Enrich them with current like count, reply count, video title, channel, thumbnail
- Sort by likes (primary use case), date, length, etc.
- Filter, search, and see aggregate stats
- Everything runs locally in the browser; no data leaves the machine except API calls to Google

**Non-goals**
- No multi-account support (one ZIP = one dataset; a new upload replaces or merges into it)
- No writing, editing or deleting comments
- No OAuth / Google login
- No scraping of myactivity.google.com or youtube.com
- No server-side backend

## 3. Data sources

### 3.1 Google Takeout (base data) — VERIFIED against a real export (Oct 2026)

**How to export:** takeout.google.com → deselect all → select "YouTube und YouTube Music" → click "Alle YouTube-Daten eingeschlossen" → "Alle abwählen" → tick only "Kommentare" → export as ZIP. Comments are always exported as CSV; the format cannot be changed there.

**ZIP layout (German export):**
```
Takeout/YouTube und YouTube Music/Kommentare/Kommentare.csv
Takeout/YouTube und YouTube Music/Kommentare/Kommentare(1).csv
```
- Comments are **split across multiple CSV files** (`Kommentare.csv`, `Kommentare(1).csv`, …), chunked by time (older comments in one file, newer in another). Read **every** `*.csv` inside the comments folder.
- Folder and file names are **localized** (German here). Don't hardcode them: find CSVs by their header row instead.
- Large exports can be split into several ZIPs (`takeout-…-1-001.zip`, `-002.zip`). v1: one ZIP is enough; later accept multiple files in one upload.
- Encoding: UTF-8, **no BOM**, standard CSV quoting (`""` escapes), text may contain newlines.

**Columns (German header names, real):**

| German header | Meaning | Notes |
|---|---|---|
| `Kommentar-ID` | comment ID | replies are `<topLevelId>.<replyId>` |
| `Kanal-ID` | your own channel ID | same in every row |
| `Zeitstempel der Erstellung des Kommentars` | created at | ISO 8601 UTC with microseconds, e.g. `2026-10-09T13:13:16.407418+00:00` (fraction length varies) |
| `Preis` | Super Thanks price | always `0` in practice |
| `Übergeordnete Kommentar-ID` | parent comment ID | empty for top-level; **can itself be a reply ID** (reply to a reply) |
| `Playlist-ID` | playlist ID | **only present in some files**; set for comments on YouTube Music albums/playlists |
| `Beitrags-ID` | community post ID | set for comments on community posts |
| `Video-ID` | video ID | empty for post/playlist comments |
| `Kommentartext` | comment text | see below |
| `Kommentar-ID der obersten Ebene` | top-level comment ID | only set for replies; equals the part before the `.` in the reply ID |

**Column sets differ between files** (one file had no `Playlist-ID` column). Always map by header name, never by position.

English exports presumably use English headers (`Comment ID`, `Channel ID`, `Comment create timestamp`, `Price`, `Parent comment ID`, `Playlist ID`, `Post ID`, `Video ID`, `Comment text`, `Top-level comment ID`). **Unverified**: support them through an alias map so adding a language means one more entry.

**`Kommentartext` format:** a comma-separated list of JSON objects **without** surrounding brackets, so it is not valid JSON on its own. Parse with `JSON.parse('[' + raw + ']')`.

Segment types seen in real data:
```jsonc
{"text":"plain text"}
{"text":"@handle","mention":{"externalChannelId":"UC…"}}
{"text":"127.0.0.1","link":{"linkUrl":"http://127.0.0.1/"}}
{"text":"some title","videoLink":{"externalVideoId":"…"}}
{"text":"#tag","hashtag":{"hashtag":"tag"}}
{"text":"","emoji":{"customEmojiUrl":"https://yt3.googleusercontent.com/…"}}
{"text":"​"}   // zero-width space, strip it
```
Flatten to plain text by concatenating `text` (strip `​`). Optionally keep segments to render mentions/links/hashtags as rich text. If parsing fails, fall back to the raw string. Never crash the import over one row.

**Reference numbers from the real export:** 329 comments, 55 replies (12 of them replies to replies), 290 distinct videos, 8 community-post comments, 1 playlist comment, May 2023 → Oct 2026.

### 3.2 YouTube Data API v3 (enrichment, API key only)

| Call | Purpose | Batch | Quota |
|---|---|---|---|
| `comments.list?part=snippet&id=…` | `likeCount`, `publishedAt`, `updatedAt`, `textDisplay` for top-level comments **and** replies (use the full reply ID) | 50 IDs | 1 / call |
| `commentThreads.list?part=snippet&id=…` | `totalReplyCount` for top-level comments | 50 IDs | 1 / call |
| `videos.list?part=snippet,statistics&id=…` | video title, channel name, thumbnail, views | 50 IDs | 1 / call |

Real export: 329 comments + 290 videos ≈ 7 + 6 + 6 = **~20 quota units** per full refresh, against a 10,000/day default quota.
**Measured (Oct 2026): 19 units** (7 × comments.list for 320 supported comments, 6 × commentThreads.list for 256 top-level comments, 6 × videos.list for 290 videos).

Implementation notes:
- IDs missing from a response mean the comment or video is deleted, private or held for review → status `unavailable`. That's not an error.
- Handle `403 quotaExceeded`, `400 keyInvalid` and network errors with clear messages; retry with backoff only on 5xx and network errors.
- Requests go directly from the browser to `https://www.googleapis.com/youtube/v3/…?key=…` (CORS is supported).
- Requests use `fields=` to shrink responses (no quota effect). Every request sent counts 1 unit, retries included.
- A non-fatal 4xx on a batch (e.g. one malformed ID) splits the batch until the bad ID is isolated; only that ID gets status `error`.
- `commentThreads.list` is only called for top-level comments that `comments.list` returned.
- Implementation: `src/api/youtubeClient.ts`, `src/api/enrich.ts`. Real-data check: `npm run check:api` (aggregates only).

**Reference results from the real export (Oct 2026):** 305 ok, 15 unavailable (9 comments, 6 replies), 9 unsupported (8 post, 1 playlist), 0 errors. 282 of 290 videos returned. Likes: sum 2705, max 463, median 1; 230 of 305 comments have ≥1 like.

### 3.3 Known limitations (show these honestly in the UI)
- **Creator hearts and pinned status are not exposed by the official API.** Out of scope.
- **Community-post and playlist comments are not supported by the API** (verified Oct 2026: `comments.list?id=` returned 0/8 post and 0/1 playlist comments, `commentThreads.list?id=` likewise 0/8 and 0/1). They are no longer requested and get status `unsupported` (text and date only, no likes). This applies to every comment with a `postId` or `playlistId`, replies included. `npm run check:api` still probes them directly, so a future API change shows up.
- Takeout is a snapshot: new comments need a new export. Likes can be refreshed anytime via the API.

## 4. Features

### MVP (v0.1)
- Onboarding: short Takeout how-to, drop zone for the **ZIP** (also accept a single CSV), API key field with a "Test key" button (one cheap `videos.list` call)
- Parser per 3.1, fully unit-tested against `fixtures/sample-takeout.zip`
- Enrichment run with progress bar, batching (50), quota counter
- Comment list: thumbnail, text (truncated, expandable), likes, reply count, video title, channel, date (local time, full date), type badge (comment / reply / post / playlist), status
- Sort by likes (default, desc), date, replies, text length
- Full-text search
- Open on YouTube via a per-row button (the row itself is not clickable, so text selection, "show more" and scrolling on phones stay undisturbed): video comment `https://www.youtube.com/watch?v={videoId}&lc={commentId}`, post comment `https://www.youtube.com/post/{postId}?lc={commentId}`, playlist comment `https://www.youtube.com/playlist?list={playlistId}` (playlist pages do not support `lc`). Thumbnail and video title link to the video/post/playlist without `lc`.

### v0.2
- Persist everything in IndexedDB → no re-import or re-fetch on reload; "Reset data" button
- Filters: date range, min/max likes, type, status, channel
- Stats tab:
  - total comments, total likes, avg and median likes
  - hit rate (share of comments with ≥1 like)
  - top 10 comments
  - comments and likes per month (charts)
  - top channels by comment count and by likes received
  - avg likes by weekday and hour of day (local time). Every bar shows its sample size n; buckets with n < 5 are hatched and labeled as not meaningful, and a Ø/median toggle keeps a single viral comment from dominating
- "By video" view (grouped)
- Export enriched data as CSV/JSON, always the current selection (filters + search). CSV targets German Excel: UTF-8 BOM, semicolon delimiter, CRLF, and cells starting with = + - @ get a leading `'` (formula guard). JSON keeps raw comments incl. segments, the joined video, filters and import metadata
- Filters and search apply to all tabs; stat cards reflect the selection. The active tab lives in the URL hash
- Bundle: Recharts (stats tab), JSZip/Papa Parse (import) and the export module are loaded on demand

### v0.3
- "Refresh likes" re-fetches existing IDs only (all supported comments incl. currently unavailable ones, plus their videos), with progress, abort and a summary; the header shows "Likes abgerufen vor X"
- Like history: a snapshot `(commentId, at, likeCount, replyCount)` is stored **only when a value changed** since the comment's last snapshot (the first fetch always stores one). Value at time t = newest snapshot at or before t
  - "+N" badge and "Zuwachs" sort with a selectable window: since the last fetch (difference written by the latest fetch, else 0), 7 days or 30 days (since the value at now − window, or the first observation if the history is shorter). Two quick refreshes therefore do not hide growth
  - sparkline per comment from 2 snapshots; stats tab: total likes over time for the selection, drawn linearly between fetches
- Re-upload of a newer Takeout: "Neuer Import" asks merge (default) or replace
  - merge by comment ID: new comments are added (pending), known ones keep likes/status/history and take text/segments from the export, comments missing from the export are kept and get `missingFromExportSince` (badge, filter, CSV column; cleared if they reappear)
  - a summary banner after the merge (new / unchanged / edited / missing); merging an export with a different channel ID is blocked (one account per dataset)
  - merge → "Analysieren" fetches likes for all merged comments; "Ohne API fortfahren" only merges
- Schema v2 adds the `snapshots` table; the v1 → v2 upgrade seeds one snapshot per comment with like data and never modifies existing rows (tested against a frozen v1 schema)
- Dev only: `?db=<name>` opens a separate IndexedDB for manual tests (not in production builds)

### Ideas (later)
- Word stats (most used words), comment length vs likes
- Self-host as a static container on the home server (Dockge)

## 5. UI layout

```
┌──────────────────────────────────────────────────────────────────┐
│ CommentScope                         [↻ Refresh likes]  [⚙]     │
├──────────────────────────────────────────────────────────────────┤
│ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐                      │
│ │  329   │ │ 1,234  │ │  3.8   │ │ 41 %   │   stat cards          │
│ │comments│ │ likes  │ │avg like│ │hit rate│                      │
│ └────────┘ └────────┘ └────────┘ └────────┘                      │
├───────────────┬──────────────────────────────────────────────────┤
│ Filters       │ search…                        Sort: Likes ▼      │
│ type ▾        │ ┌──────────────────────────────────────────────┐ │
│ date range    │ │ [thumb] "Best decision ever made…"   👍 120   │ │
│ min likes     │ │         Video title · Channel · 09.10.2026   │ │
│ channel ▾     │ ├──────────────────────────────────────────────┤ │
│ status ▾      │ │ [thumb] "Coole News aber hattet…"    👍 87    │ │
│               │ └──────────────────────────────────────────────┘ │
├───────────────┴──────────────────────────────────────────────────┤
│ Tabs: [Comments] [Stats] [By video]                               │
└──────────────────────────────────────────────────────────────────┘
```
Dark mode by default, responsive (usable on a phone), German UI labels are fine. Keep code and docs in English.

## 6. Architecture

- **Stack:** Vite + React + TypeScript (strict)
- **Table/list:** plain React list with tested sort/search functions in `src/lib/` (the list is a card layout, not a table). TanStack Table/Virtual only if filters or columns in v0.2 need it.
- **Charts:** Recharts
- **Parsing:** Papa Parse (CSV), JSZip (ZIP)
- **Storage:** IndexedDB via Dexie (v0.2)
- **Styling:** Tailwind CSS
- **Tests:** Vitest
- **Hosting:** static build served by nginx in a Docker image (`Dockerfile`, `nginx/`: non-root, port 8080, strict CSP, cache headers, real files only with a static 404 page since the app uses hash routing, access log without IP addresses), deployed on the owner's Dokploy at https://comments.tobfd.de behind Cloudflare; web-root files (icons, `og-image.png`, manifest, `robots.txt`, `sitemap.xml`, `llms.txt`, `.well-known/security.txt`) live in `public/`, images are generated by `npm run render:images`; Impressum and Datenschutzerklärung (`/impressum`, `/datenschutz`) and the 404 page are static Vite entries (`impressum.html`, `datenschutz.html`, `404.html`, styled by `src/static/page.css`), linked from a footer in the app; `npm run dev` for local development

```
Takeout ZIP ──► zipReader ──► takeoutParser ──► Comment[] ──► store (IndexedDB)
                                                    │
                              YouTube Data API ◄────┘ batched enrichment
                                                    │
                                                    ▼
                                   list / stats / by-video views
```

### Data model

```ts
type CommentKind = 'video' | 'reply' | 'post' | 'playlist';

type TextSegment =
  | { type: 'text'; text: string }
  | { type: 'mention'; text: string; channelId: string }
  | { type: 'link'; text: string; url: string }
  | { type: 'videoLink'; text: string; videoId: string }
  | { type: 'hashtag'; text: string; tag: string }
  | { type: 'emoji'; url: string };

type Comment = {
  id: string;
  kind: CommentKind;
  videoId?: string;
  postId?: string;
  playlistId?: string;
  parentId?: string;
  topLevelId?: string;
  createdAt: string;        // ISO, UTC
  text: string;             // flattened
  segments: TextSegment[];
  // enrichment
  likeCount?: number;
  replyCount?: number;      // top-level only
  updatedAt?: string;
  status: 'pending' | 'ok' | 'unavailable' | 'unsupported' | 'error';
  lastFetchedAt?: string;
  missingFromExportSince?: string; // v0.3: set when a merged export no longer contains it
};

type Video = {
  id: string;
  title: string;
  channelId: string;
  channelTitle: string;
  thumbnailUrl: string;
  viewCount?: number;
};

type LikeSnapshot = { id?: number; commentId: string; at: string; likeCount: number; replyCount?: number }; // v0.3, only written on change
```

### Project structure

```
src/
  model/       types.ts (data model above)
  import/      zipReader.ts, takeoutParser.ts, commentText.ts (+ *.test.ts)
  api/         youtubeClient.ts (batching, errors, quota counter), enrich.ts
  test/        test helpers (fake YouTube API)
  db/          schema.ts (Dexie, versioned), repository.ts (+ tests on fake-indexeddb)
  features/
    onboarding/
    dashboard/   app shell: header/menu, tabs, export
    comments/    list, filters, toolbar
    stats/
    byVideo/
  lib/         format.ts, dates.ts
fixtures/      sample-takeout.zip (synthetic, real format)
data/          your real Takeout ZIP (gitignored)
```

## 7. Security / privacy
- API key only in the browser (`localStorage`), never committed
- Restrict the key in Google Cloud Console to **YouTube Data API v3** (and to the HTTP referrer if hosted)
- Key setup as shown in the app (Cloud Console labels in English): console.cloud.google.com → create/select project → APIs & Services → Library → "YouTube Data API v3" → Enable → APIs & Services → Credentials → Create credentials → API key → API restrictions: Restrict key → YouTube Data API v3. Application restrictions: None for local use; optionally Websites with your own domain when hosted
- No analytics, no third-party requests besides Google APIs and the thumbnail CDN
- `data/` and any real export are gitignored

## 8. Setup prerequisites
1. Node.js LTS and Git installed
2. Google Cloud project → enable "YouTube Data API v3" → create API key
3. Real Takeout ZIP in `data/` (for manual testing), synthetic fixture in `fixtures/` (for automated tests)

## 9. Milestones
1. Scaffold (Vite + React + TS + Tailwind + Vitest), parser + unit tests against the fixture, quick check against the real ZIP in `data/` (expect 329 comments)
2. YouTube API client + enrichment run
3. Onboarding + comment list with sort/search → **MVP done**
4. IndexedDB persistence, filters, stats, by-video, export
5. Like refresh + history + merge on re-import
