# CommentScope

Read-only, local-first web app that analyzes your own YouTube comments from a Google Takeout ZIP, enriched via the YouTube Data API. **`SPEC.md` is the source of truth.** Read it before starting any task.

## Rules
- Code, comments, commit messages and docs in **English**. UI labels may be German.
- TypeScript strict mode, no `any` unless justified in a comment.
- Read-only: never call write/delete endpoints and never add OAuth.
- No backend. Everything runs in the browser.
- Never commit API keys or anything from `data/`.
- Parser must be robust: one malformed row must not break the import. Map CSV columns **by header name** (German + English aliases), never by position.
- Work milestone by milestone (SPEC.md §9). Finish one milestone, run tests and build, then stop and summarize before starting the next.

## API key
- In the app the key is entered by the user and stored in `localStorage` (see SPEC.md §7).
- For local development the owner keeps the key in `.env.local` as `VITE_YOUTUBE_API_KEY=...` (gitignored). In dev mode, pre-fill the key field from `import.meta.env.VITE_YOUTUBE_API_KEY` if present. Never print the key, never hardcode it, and never use it in production builds.

## Commands
- `npm run dev`: dev server
- `npm test`: Vitest
- `npm run build`: type-check + production build
- `npm run lint`: lint
- `npm run check:real`: parse the real export in `data/`, print aggregates only
- `npm run check:api`: real enrichment run with the key from `.env.local` (~25 quota units), aggregates only

## Test data
- `fixtures/sample-takeout.zip`: synthetic, same format as a real export; covers all edge cases (split CSVs with different columns, replies to replies, post/playlist comments, all text segment types, quotes and newlines). Use it in unit tests.
- `data/*.zip`: the owner's real export (gitignored). Use it for manual checks only; it contains 329 comments.
