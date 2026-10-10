import { Braces, Download, FileSpreadsheet, LoaderCircle } from 'lucide-react'
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { useDismiss } from '../../components/useDismiss'
import type { Filters } from '../../lib/filters'
import { formatNumber } from '../../lib/format'
import type { CommentView } from '../../lib/sortSearch'
import type { ImportMeta } from '../../model/dataset'

type Props = {
  views: CommentView[]
  filters: Filters
  query: string
  meta: ImportMeta
  narrowed: boolean
}

function download(content: string, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Give the browser a moment to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function ExportMenu({ views, filters, query, meta, narrowed }: Props) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(ref, open, close)

  async function run(format: 'csv' | 'json') {
    setBusy(true)
    try {
      // Loaded on demand: the export module pulls in Papa Parse.
      const { exportFileName, toCsv, toJson } = await import('../../lib/export')
      if (format === 'csv') download(toCsv(views), exportFileName('csv'), 'text/csv;charset=utf-8')
      else download(toJson(views, filters, query, meta), exportFileName('json'), 'application/json')
    } finally {
      setBusy(false)
      setOpen(false)
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={views.length === 0}
        className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-raised hover:text-fg disabled:opacity-40"
      >
        {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
        <span className="hidden sm:inline">Exportieren</span>
        <span className="sr-only sm:hidden">Exportieren</span>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 z-30 mt-2 w-64 overflow-hidden rounded-xl border border-line bg-surface shadow-2xl shadow-black/50"
        >
          <p className="border-b border-line px-4 py-2.5 text-xs text-faint">
            {formatNumber(views.length)} {views.length === 1 ? 'Kommentar' : 'Kommentare'}
            {narrowed ? ' (aktuelle Auswahl)' : ''}
          </p>
          <MenuButton icon={<FileSpreadsheet className="size-4" aria-hidden />} onClick={() => run('csv')} hint="für Excel">
            CSV
          </MenuButton>
          <MenuButton icon={<Braces className="size-4" aria-hidden />} onClick={() => run('json')} hint="vollständig">
            JSON
          </MenuButton>
        </div>
      )}
    </div>
  )
}

function MenuButton({
  icon,
  hint,
  children,
  onClick,
}: {
  icon: ReactNode
  hint: string
  children: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm hover:bg-raised"
    >
      {icon}
      <span className="flex-1">{children}</span>
      <span className="text-xs text-faint">{hint}</span>
    </button>
  )
}
