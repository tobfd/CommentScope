# CommentScope

A read-only, local-first web app for your **own YouTube comments**. Upload the Google Takeout export of your account and get a searchable, sortable dashboard of every comment you wrote, enriched with live like and reply counts from the YouTube Data API.

YouTube's own "My Activity → Comments" page shows no likes, no full dates and has no sorting or search. CommentScope fills that gap.

- Sort by likes, date, replies, length or like growth; full-text search; filters for date, likes, type, status and channel
- Statistics: totals, median, hit rate, top 10, per month, top channels, likes by weekday and hour (with sample sizes)
- "By video" view, CSV/JSON export, like history with sparklines, merging of newer exports
- German UI, dark theme, works on phones

## Privacy

There is no backend. Your export is parsed in the browser and stored in the browser's IndexedDB. The only requests leaving your machine go to the YouTube Data API (`www.googleapis.com`) and to the YouTube image CDN for thumbnails. The API key is kept in your browser's `localStorage`. No analytics, no OAuth, no write access to your YouTube account.

## Limitations

- Creator hearts and pinned status are not exposed by the official API.
- The API returns nothing for comments on community posts and playlists; they show text and date only.
- Takeout is a snapshot: new comments need a new export (which can be merged). Likes can be refreshed at any time.

## 1. Get your Takeout export

1. Open [takeout.google.com](https://takeout.google.com/) and click "Auswahl aufheben" / "Deselect all".
2. Select "YouTube und YouTube Music" / "YouTube and YouTube Music".
3. Click "Alle YouTube-Daten eingeschlossen" / "All YouTube data included", then "Alle abwählen" / "Deselect all", and tick only "Kommentare" / "Comments".
4. Create the export as a ZIP, download it and drop it into the app. No need to unzip. Comments are always exported as CSV.

German and English exports are supported (columns are matched by header name).

## 2. Create a YouTube Data API key

The key is free and needs no YouTube login. Labels as shown in the Google Cloud Console:

1. Open [console.cloud.google.com](https://console.cloud.google.com/) and create or select a project.
2. APIs & Services → Library → "YouTube Data API v3" → Enable.
3. APIs & Services → Credentials.
4. Click "Create credentials" → "API key".
5. Under "API restrictions": "Restrict key" → select "YouTube Data API v3".
6. Leave "Application restrictions" at "None" for local use. For a hosted instance you can choose "Websites" and add your own domain (e.g. `https://comments.example.com/*`).

A full refresh of ~330 comments costs about 20 of the 10,000 daily quota units.

## Local development

Requirements: Node.js 24 (LTS) and npm.

```bash
npm install
npm run dev
```

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server on http://localhost:5173 |
| `npm test` | Unit tests (Vitest), incl. parser tests against `fixtures/sample-takeout.zip` |
| `npm run build` | Type-check and production build into `dist/` |
| `npm run lint` | Lint (oxlint) |
| `npm run check:real` | Parse your real export in `data/` and print aggregates only |
| `npm run check:api` | Real enrichment run with your key, aggregates only (~25 quota units) |

Optional, for development only:

- Put your key in `.env.local` as `VITE_YOUTUBE_API_KEY=...` to pre-fill the key field in dev mode. It is never used in production builds.
- Put your real Takeout ZIP into `data/` for `check:real` / `check:api`.
- Add `?db=test` to the dev URL to use a separate IndexedDB, so experiments never touch your real data.

`data/` and `.env*` are gitignored and excluded from Docker builds.

## Deployment with Docker

The `Dockerfile` builds the app with Node (running the unit tests first) and serves `dist/` with nginx as a non-root user on port **8080**.

```bash
docker build -t commentscope .
docker run -d --name commentscope -p 8080:8080 commentscope
```

Then open http://localhost:8080. A health check is available at `/healthz`.

What the nginx config (`nginx/`) does:

- SPA fallback to `index.html`; `index.html` is sent with `Cache-Control: no-cache`, hashed files in `/assets/` are cached for a year (`immutable`)
- Security headers: a strict Content-Security-Policy (own origin, `www.googleapis.com`, `i.ytimg.com` for thumbnails, `yt3.googleusercontent.com` for custom emojis), `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin` (needed if the key is restricted to your website), `Permissions-Policy`, `X-Frame-Options`, HSTS
- TLS is expected to be terminated in front of the container (e.g. by Traefik in Dokploy)

### Dokploy

Create an Application from this Git repository, set the build type to **Dockerfile**, add a domain with HTTPS pointing to container port **8080**, and deploy. No environment variables are needed.

## Tech stack

Vite, React, TypeScript (strict), Tailwind CSS, Dexie (IndexedDB), Recharts, JSZip, Papa Parse, Vitest. See `SPEC.md` for the full specification.
