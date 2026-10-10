const LINK = 'transition-colors hover:text-fg'

/** Links to the static legal pages (served by nginx, see vite.config.ts). Same tab: all data is stored. */
export function LegalFooter() {
  return (
    <footer className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-6 text-xs text-faint">
      <a href="/impressum" className={LINK}>
        Impressum
      </a>
      <span aria-hidden>·</span>
      <a href="/datenschutz" className={LINK}>
        Datenschutz
      </a>
    </footer>
  )
}
