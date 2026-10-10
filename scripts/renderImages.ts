// Renders the static images in public/ from public/favicon.svg with a local headless Chrome:
// favicon.ico, apple-touch-icon.png, icon-192/512.png, icon-maskable-512.png and og-image.png.
// The PNGs are committed; run `npm run render:images` after changing the logo or the design.
// Set CHROME_PATH if Chrome is not installed in its default location.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = resolve(import.meta.dirname, '..')
const PUBLIC = join(ROOT, 'public')
const FONT = join(ROOT, 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')

// Hex equivalents of the theme tokens in src/index.css.
const CANVAS = '#0b0c0f'
const SURFACE = '#131518'
const RAISED = '#1c1e22'
const LINE = '#292b30'
const FG = '#f2f3f5'
const MUTED = '#a7abb3'
const FAINT = '#777a82'
const ACCENT = '#fa7a45'

type IconSpec = {
  name: string
  size: number
  /** Fill the whole square with the accent color (no transparent corners). */
  fullBleed: boolean
  /** Share of the canvas the logo covers; maskable icons keep a safe zone. */
  scale: number
}

const ICONS: IconSpec[] = [
  { name: 'ico-16', size: 16, fullBleed: false, scale: 1 },
  { name: 'ico-32', size: 32, fullBleed: false, scale: 1 },
  { name: 'ico-48', size: 48, fullBleed: false, scale: 1 },
  { name: 'icon-192.png', size: 192, fullBleed: false, scale: 1 },
  { name: 'icon-512.png', size: 512, fullBleed: false, scale: 1 },
  // iOS rounds the corners itself and shows transparency as black.
  { name: 'apple-touch-icon.png', size: 180, fullBleed: true, scale: 1 },
  { name: 'icon-maskable-512.png', size: 512, fullBleed: true, scale: 0.8 },
]

function findChrome(): string {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ]
  const found = candidates.find((path) => path !== undefined && existsSync(path))
  if (found === undefined) throw new Error('Chrome not found, set CHROME_PATH')
  return found
}

function chrome(args: string[]): string {
  return execFileSync(findChrome(), ['--headless', '--disable-gpu', '--no-first-run', '--hide-scrollbars', ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
}

function dataUrl(mime: string, data: Buffer | string): string {
  return `data:${mime};base64,${Buffer.from(data).toString('base64')}`
}

/** Draws every icon onto a canvas in the page and reads the PNGs back from the dumped DOM. */
function renderIcons(dir: string, logo: string): Map<string, Buffer> {
  const page = `<!doctype html><meta charset="utf-8"><body><script>
    const icons = ${JSON.stringify(ICONS)};
    const img = new Image();
    img.onload = () => {
      const out = {};
      for (const icon of icons) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = icon.size;
        const ctx = canvas.getContext('2d');
        if (icon.fullBleed) { ctx.fillStyle = '${ACCENT}'; ctx.fillRect(0, 0, icon.size, icon.size); }
        const s = icon.size * icon.scale, o = (icon.size - s) / 2;
        ctx.drawImage(img, o, o, s, s);
        out[icon.name] = canvas.toDataURL('image/png').split(',')[1];
      }
      const pre = document.createElement('pre');
      pre.id = 'out';
      pre.textContent = '@@' + JSON.stringify(out) + '@@';
      document.body.append(pre);
    };
    img.src = ${JSON.stringify(logo)};
  </script>`
  const file = join(dir, 'icons.html')
  writeFileSync(file, page)
  const dom = chrome(['--virtual-time-budget=5000', '--dump-dom', pathToFileURL(file).href])
  const json = /<pre id="out">@@(.*)@@<\/pre>/s.exec(dom)?.[1]
  if (json === undefined) throw new Error('Icon page produced no output')
  const encoded = JSON.parse(json) as Record<string, string>
  return new Map(Object.entries(encoded).map(([name, b64]) => [name, Buffer.from(b64, 'base64')]))
}

/** ICO container with embedded PNGs (supported by every current browser). */
function buildIco(pngs: { size: number; data: Buffer }[]): Buffer {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(pngs.length, 4)
  let offset = 6 + 16 * pngs.length
  const entries = pngs.map(({ size, data }) => {
    const entry = Buffer.alloc(16)
    entry.writeUInt8(size >= 256 ? 0 : size, 0)
    entry.writeUInt8(size >= 256 ? 0 : size, 1)
    entry.writeUInt16LE(1, 4) // color planes
    entry.writeUInt16LE(32, 6) // bits per pixel
    entry.writeUInt32LE(data.length, 8)
    entry.writeUInt32LE(offset, 12)
    offset += data.length
    return entry
  })
  return Buffer.concat([header, ...entries, ...pngs.map((p) => p.data)])
}

const THUMBS_UP =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>'

function card(likes: string, bars: [number, number], highlight: boolean): string {
  return `<div class="card${highlight ? ' top' : ''}">
    <div class="avatar"></div>
    <div class="lines"><div style="width:${bars[0]}%"></div><div style="width:${bars[1]}%"></div></div>
    <div class="likes">${THUMBS_UP}<span>${likes}</span></div>
  </div>`
}

function ogPage(logo: string, font: string): string {
  return `<!doctype html><html lang="de"><meta charset="utf-8"><style>
    @font-face { font-family: Inter; src: url(${font}) format('woff2'); font-weight: 100 900; }
    * { box-sizing: border-box; margin: 0; }
    html, body { width: 1200px; height: 630px; overflow: hidden; }
    body {
      font-family: Inter, sans-serif; color: ${FG}; background: ${CANVAS};
      background-image:
        radial-gradient(circle at 92% 8%, rgb(250 122 69 / 0.22), transparent 42%),
        radial-gradient(circle at 0% 100%, rgb(250 122 69 / 0.08), transparent 40%);
      display: flex; align-items: center; gap: 56px; padding: 0 72px 0 80px;
    }
    .copy { flex: 1; display: flex; flex-direction: column; }
    .brand { display: flex; align-items: center; gap: 16px; font-size: 34px; font-weight: 650; letter-spacing: -0.02em; }
    .brand img { width: 60px; height: 60px; }
    h1 { margin-top: 44px; font-size: 62px; line-height: 1.08; font-weight: 700; letter-spacing: -0.035em; }
    h1 em { font-style: normal; color: ${ACCENT}; }
    p { margin-top: 28px; font-size: 25px; line-height: 1.45; color: ${MUTED}; max-width: 560px; }
    .url { margin-top: 40px; font-size: 22px; color: ${FAINT}; letter-spacing: 0.01em; }
    .cards { width: 400px; display: flex; flex-direction: column; gap: 18px; }
    .card {
      display: flex; align-items: center; gap: 18px; padding: 22px 24px;
      background: ${SURFACE}; border: 1.5px solid ${LINE}; border-radius: 18px;
    }
    .card.top { border-color: rgb(250 122 69 / 0.6); box-shadow: 0 0 0 6px rgb(250 122 69 / 0.08); }
    .avatar { width: 44px; height: 44px; border-radius: 50%; background: ${RAISED}; flex: none; }
    .lines { flex: 1; display: flex; flex-direction: column; gap: 10px; }
    .lines div { height: 11px; border-radius: 6px; background: ${RAISED}; }
    .likes { display: flex; align-items: center; gap: 8px; font-size: 24px; font-weight: 650; color: ${MUTED}; font-variant-numeric: tabular-nums; }
    .top .likes { color: ${ACCENT}; }
    .likes svg { width: 24px; height: 24px; }
  </style><body>
    <div class="copy">
      <div class="brand"><img src="${logo}" alt="">CommentScope</div>
      <h1>Deine YouTube-Kommentare, <em>sortiert nach Likes</em></h1>
      <p>Google-Takeout-Export rein, Likes und Antworten live von YouTube. Alles lokal im Browser.</p>
      <div class="url">comments.tobfd.de</div>
    </div>
    <div class="cards">
      ${card('1.284', [92, 64], true)}
      ${card('312', [78, 88], false)}
      ${card('47', [86, 52], false)}
      ${card('9', [70, 80], false)}
    </div>
  </body></html>`
}

function pngSize(png: Buffer): string {
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`
}

const dir = mkdtempSync(join(tmpdir(), 'commentscope-images-'))
try {
  const logo = dataUrl('image/svg+xml', readFileSync(join(PUBLIC, 'favicon.svg')))

  const icons = renderIcons(dir, logo)
  for (const icon of ICONS.filter((i) => i.name.endsWith('.png'))) {
    writeFileSync(join(PUBLIC, icon.name), icons.get(icon.name)!)
  }
  const ico = buildIco([16, 32, 48].map((size) => ({ size, data: icons.get(`ico-${size}`)! })))
  writeFileSync(join(PUBLIC, 'favicon.ico'), ico)

  const ogFile = join(dir, 'og.html')
  writeFileSync(ogFile, ogPage(logo, dataUrl('font/woff2', readFileSync(FONT))))
  const ogOut = join(dir, 'og-image.png')
  chrome([
    '--window-size=1200,630',
    '--force-device-scale-factor=1',
    '--virtual-time-budget=5000',
    `--screenshot=${ogOut}`,
    pathToFileURL(ogFile).href,
  ])
  const og = readFileSync(ogOut)
  writeFileSync(join(PUBLIC, 'og-image.png'), og)

  for (const icon of ICONS) console.log(`${icon.name.padEnd(22)} ${pngSize(icons.get(icon.name)!)}`)
  console.log(`${'favicon.ico'.padEnd(22)} ${ico.length} bytes`)
  console.log(`${'og-image.png'.padEnd(22)} ${pngSize(og)}, ${og.length} bytes`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
