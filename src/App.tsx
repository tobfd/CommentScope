import { LoaderCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { clearAll, loadDataset, openDb, saveDataset } from './db/repository'
import type { CommentScopeDb } from './db/schema'
import { CommentsView } from './features/comments/CommentsView'
import { Onboarding } from './features/onboarding/Onboarding'
import type { Dataset } from './model/dataset'

type View =
  | { kind: 'loading' }
  /** `previous` is the stored dataset the user can return to while importing a new one. */
  | { kind: 'onboarding'; previous: Dataset | null }
  | { kind: 'list'; dataset: Dataset }

const NO_STORAGE =
  'Dieser Browser erlaubt hier keine lokale Speicherung (z. B. privates Fenster). Die Daten gehen beim Neuladen verloren.'
const SAVE_FAILED = 'Die Daten konnten nicht gespeichert werden. Sie bleiben bis zum Neuladen verfügbar.'

function App() {
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [storageWarning, setStorageWarning] = useState<string>()
  const dbRef = useRef<CommentScopeDb | null>(null)

  // Boot: open IndexedDB and go straight to the list if data exists.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const db = await openDb()
      const dataset = db ? await loadDataset(db).catch(() => null) : null
      if (cancelled) {
        db?.close()
        return
      }
      dbRef.current = db
      if (!db) setStorageWarning(NO_STORAGE)
      setView(dataset ? { kind: 'list', dataset } : { kind: 'onboarding', previous: null })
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

  async function handleImported(dataset: Dataset) {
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

  async function handleDeleteAll() {
    const db = dbRef.current
    if (db) await clearAll(db).catch(() => undefined)
    setView({ kind: 'onboarding', previous: null })
  }

  return (
    <main className="min-h-dvh">
      {view.kind === 'loading' && (
        <div className="grid min-h-dvh place-items-center" aria-busy>
          <LoaderCircle className="size-6 animate-spin text-faint" aria-label="Lädt" />
        </div>
      )}
      {view.kind === 'onboarding' && (
        <Onboarding
          onDone={handleImported}
          onCancel={view.previous ? () => setView({ kind: 'list', dataset: view.previous as Dataset }) : undefined}
        />
      )}
      {view.kind === 'list' && (
        <CommentsView
          // A new import starts with fresh filters, search and sort.
          key={view.dataset.meta.importedAt}
          dataset={view.dataset}
          storageWarning={storageWarning}
          onNewImport={() => setView({ kind: 'onboarding', previous: view.dataset })}
          onDeleteAll={handleDeleteAll}
        />
      )}
    </main>
  )
}

export default App
