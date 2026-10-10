import { Database, Gauge, RefreshCw, RotateCcw, Settings, Trash2 } from 'lucide-react'
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Logo } from '../../components/Logo'
import { useDismiss } from '../../components/useDismiss'
import { useNow } from '../../components/useNow'
import type { RefreshResult } from '../../api/refresh'
import { formatDateTime, formatNumber, formatRelative } from '../../lib/format'
import type { Dataset } from '../../model/dataset'
import { RefreshDialog } from './RefreshDialog'

type Props = {
  dataset: Dataset
  onNewImport: () => void
  onDeleteAll: () => void
  onRefreshed: (result: RefreshResult) => void
}

export function AppHeader({ dataset, onNewImport, onDeleteAll, onRefreshed }: Props) {
  const { meta } = dataset
  const now = useNow()
  const [refreshOpen, setRefreshOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirm, setConfirm] = useState<'import' | 'delete' | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const closeMenu = useCallback(() => setMenuOpen(false), [])
  useDismiss(menuRef, menuOpen, closeMenu)

  const count = formatNumber(dataset.comments.length)

  return (
    <header className="flex items-center justify-between gap-3 py-5">
      <div className="min-w-0">
        <Logo />
        <p className="mt-1.5 truncate text-xs text-faint">
          {meta.lastFetchedAt ? (
            <span title={`Likes abgerufen am ${formatDateTime(meta.lastFetchedAt)}`}>
              Likes abgerufen {formatRelative(meta.lastFetchedAt, now)}
            </span>
          ) : (
            'Likes noch nicht abgerufen'
          )}
          <span className="hidden sm:inline">
            {' '}
            · {meta.fileName}, importiert {formatDateTime(meta.importedAt)}
          </span>
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => setRefreshOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-muted transition-colors hover:border-line-strong hover:text-fg"
          aria-label="Likes aktualisieren"
        >
          <RefreshCw className="size-4" aria-hidden />
          <span className="hidden sm:inline">Likes aktualisieren</span>
        </button>
  
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label="Einstellungen"
            className="rounded-xl border border-line bg-surface p-2.5 text-muted transition-colors hover:text-fg"
          >
            <Settings className="size-4" aria-hidden />
          </button>
  
          {menuOpen && (
            <div
              role="menu"
              className="absolute top-full right-0 z-30 mt-2 w-72 overflow-hidden rounded-xl border border-line bg-surface shadow-2xl shadow-black/50"
            >
              <dl className="space-y-1 border-b border-line px-4 py-3 text-xs text-faint">
                <div className="flex items-center gap-2">
                  <Database className="size-3.5" aria-hidden />
                  <dt className="sr-only">Gespeichert</dt>
                  <dd>{count} Kommentare lokal gespeichert</dd>
                </div>
                <div className="flex items-center gap-2">
                  <Gauge className="size-3.5" aria-hidden />
                  <dt className="sr-only">Quota</dt>
                  <dd>
                    {formatNumber(meta.quotaUsed)} Quota-Einheiten für diesen Import
                  </dd>
                </div>
              </dl>
              <MenuItem
                icon={<RotateCcw className="size-4" aria-hidden />}
                onClick={() => {
                  setMenuOpen(false)
                  setConfirm('import')
                }}
              >
                Neuer Import
              </MenuItem>
              <MenuItem
                danger
                icon={<Trash2 className="size-4" aria-hidden />}
                onClick={() => {
                  setMenuOpen(false)
                  setConfirm('delete')
                }}
              >
                Alle Daten löschen
              </MenuItem>
            </div>
          )}
        </div>
      </div>

      <RefreshDialog
        open={refreshOpen}
        dataset={dataset}
        onClose={() => setRefreshOpen(false)}
        onRefreshed={onRefreshed}
      />

      <ConfirmDialog
        open={confirm === 'import'}
        title="Neuen Export importieren?"
        confirmLabel="Weiter zum Import"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null)
          onNewImport()
        }}
      >
        Deine aktuellen Daten ({count} Kommentare) werden ersetzt, sobald der neue Import abgeschlossen ist. Bis dahin
        kannst du jederzeit zurück.
      </ConfirmDialog>

      <ConfirmDialog
        open={confirm === 'delete'}
        title="Alle Daten löschen?"
        confirmLabel="Endgültig löschen"
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null)
          onDeleteAll()
        }}
      >
        Alle {count} Kommentare, Videodaten und Import-Infos werden aus diesem Browser gelöscht. Dein API-Key bleibt
        gespeichert. Das lässt sich nicht rückgängig machen.
      </ConfirmDialog>
    </header>
  )
}

function MenuItem({
  icon,
  children,
  onClick,
  danger = false,
}: {
  icon: ReactNode
  children: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm transition-colors hover:bg-raised ${danger ? 'text-danger' : 'text-fg'}`}
    >
      {icon}
      {children}
    </button>
  )
}
