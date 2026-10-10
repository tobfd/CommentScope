import { LoaderCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { RefreshResult } from './api/refresh'
import { applyRefresh, clearAll, loadDataset, openDb, saveDataset } from './db/repository'
import { DB_NAME, type CommentScopeDb } from './db/schema'
import { LegalFooter } from './components/LegalFooter'
import { Dashboard } from './features/dashboard/Dashboard'
import { Onboarding, type ImportMode } from './features/onboarding/Onboarding'
import type { MergeSummary } from './lib/merge'
import type { Dataset } from './model/dataset'

type View =
  | { kind: 'loading' }
  /** `previous` is the stored dataset the user can return to while importing a new one. */
  | { kind: 'onboarding'; previous: Dataset | null; mode: ImportMode }
  | { kind: 'list'; dataset: Dataset }

const NO_STORAGE =
  'Dieser Browser erlaubt hier keine lokale Speicherung (z. B. privates Fenster). Die Daten gehen beim Neuladen verloren.'

/**
 * Dev only: `?db=test` uses a separate database (e.g. for fixture data), so manual tests never
 * touch the real one. `import.meta.env.DEV` is false in production builds, so this is removed there.
 */
function databaseName(): string | undefined {
  if (!import.meta.env.DEV) return undefined
  const name = new URLSearchParams(window.location.search).get('db')
  return name && /^[a-z0-9-]{1,32}$/.test(name) ? `${DB_NAME}-${name}` : undefined
}

const SAVE_FAILED = 'Die Daten konnten nicht gespeichert werden. Sie bleiben bis zum Neuladen verfügbar.'

function App() {
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [storageWarning, setStorageWarning] = useState<string>()
  const [mergeNotice, setMergeNotice] = useState<MergeSummary>()
  const dbRef = useRef<CommentScopeDb | null>(null)

  // Boot: open IndexedDB and go straight to the list if data exists.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const db = await openDb(databaseName())
      const dataset = db ? await loadDataset(db).catch(() => null) : null
      if (cancelled) {
        db?.close()
        return
      }
      dbRef.current = db
      if (!db) setStorageWarning(NO_STORAGE)
      setView(dataset ? { kind: 'list', dataset } : { kind: 'onboarding', previous: null, mode: 'replace' })
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Block body on purpose: newer browsers return a Promise from scrollTo, which must not
  // become the effect's cleanup.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [view.kind])

  async function handleImported(dataset: Dataset, summary?: MergeSummary) {
    setMergeNotice(summary)
    setView({ kind: 'list', dataset })
    const db = dbRef.current
    if (!db) return
    try {
      await saveDataset(db, dataset)
      setStorageWarning(undefined)
    } catch {
      setStorageWarning(SAVE_FAILED)
    }
  }

  async function handleRefreshed({ dataset, update }: RefreshResult) {
    setView({ kind: 'list', dataset })
    const db = dbRef.current
    if (!db) return
    try {
      await applyRefresh(db, update)
    } catch {
      setStorageWarning(SAVE_FAILED)
    }
  }

  async function handleDeleteAll() {
    const db = dbRef.current
    if (db) await clearAll(db).catch(() => undefined)
    setMergeNotice(undefined)
    setView({ kind: 'onboarding', previous: null, mode: 'replace' })
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="flex-1">
        {view.kind === 'loading' && (
          <div className="grid min-h-dvh place-items-center" aria-busy>
            <LoaderCircle className="size-6 animate-spin text-faint" aria-label="Lädt" />
          </div>
        )}
        {view.kind === 'onboarding' && (
          <Onboarding
            onDone={handleImported}
            existing={view.previous ?? undefined}
            initialMode={view.mode}
            onCancel={view.previous ? () => setView({ kind: 'list', dataset: view.previous as Dataset }) : undefined}
          />
        )}
        {view.kind === 'list' && (
          <Dashboard
            // A new import starts with fresh filters, search and sort.
            key={view.dataset.meta.importedAt}
            dataset={view.dataset}
            storageWarning={storageWarning}
            onNewImport={(mode) => setView({ kind: 'onboarding', previous: view.dataset, mode })}
            mergeNotice={mergeNotice}
            onDismissNotice={() => setMergeNotice(undefined)}
            onDeleteAll={handleDeleteAll}
            onRefreshed={handleRefreshed}
          />
        )}
      </main>
      {view.kind !== 'loading' && <LegalFooter />}
    </div>
  )
}

export default App
