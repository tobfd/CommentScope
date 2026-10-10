import { AlertTriangle, ArrowLeft, Check, GitMerge, Lock } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { enrichComments, estimateQuota } from '../../api/enrich'
import { testApiKey } from '../../api/testKey'
import { createYouTubeClient } from '../../api/youtubeClient'
import { Logo } from '../../components/Logo'
import { Button } from '../../components/ui'
import { clearStoredKey, initialKey, loadStoredKey, storeKey } from '../../lib/apiKey'
import { cx } from '../../lib/cx'
import { formatNumber } from '../../lib/format'
import { appendSnapshots, snapshotsForRun } from '../../lib/history'
import { API_ERROR_MESSAGE } from '../../lib/labels'
import { mergeImport, type MergeSummary } from '../../lib/merge'
import type { Dataset } from '../../model/dataset'
import type { Comment, Video } from '../../model/types'
import { EnrichStep, type RunState } from './EnrichStep'
import { KeyStep, type KeyTestState } from './KeyStep'
import { UploadStep, type ParsedUpload } from './UploadStep'

export type ImportMode = 'merge' | 'replace'

type Props = {
  /** `summary` is set when the import was merged into existing data. */
  onDone: (dataset: Dataset, summary?: MergeSummary) => void
  /** Set when data already exists: the user can go back to it without importing. */
  onCancel?: () => void
  /** Stored data a new export can be merged into. */
  existing?: Dataset
  initialMode?: ImportMode
}

export function Onboarding({ onDone, onCancel, existing, initialMode = 'merge' }: Props) {
  const [mode, setMode] = useState<ImportMode>(existing ? initialMode : 'replace')
  const [parsed, setParsed] = useState<ParsedUpload & { importedAt: string }>()
  const [parsing, setParsing] = useState(false)
  const [uploadError, setUploadError] = useState<string>()

  const [apiKey, setApiKey] = useState(initialKey)
  const [remembered, setRemembered] = useState(() => loadStoredKey() !== '')
  const [keyTest, setKeyTest] = useState<KeyTestState>({ kind: 'idle' })
  const [quotaUsed, setQuotaUsed] = useState(0)

  const [run, setRun] = useState<RunState>({ kind: 'idle' })
  const abortRef = useRef<AbortController | null>(null)
  useEffect(() => () => abortRef.current?.abort(), [])

  // A different channel ID means a different account: never mix two accounts (SPEC.md §2).
  const channelMismatch =
    mode === 'merge' &&
    !!existing?.meta.channelId &&
    !!parsed?.result.channelId &&
    existing.meta.channelId !== parsed.result.channelId
  const merge = useMemo(
    () =>
      existing && parsed && mode === 'merge' && !channelMismatch
        ? mergeImport(existing.comments, parsed.result.comments, parsed.importedAt)
        : undefined,
    [existing, parsed, mode, channelMismatch],
  )
  /** The comments this import ends up with: merged, or just the parsed export. */
  const workingComments = useMemo(() => merge?.comments ?? parsed?.result.comments ?? [], [merge, parsed])
  const estimate = useMemo(() => estimateQuota(workingComments), [workingComments])

  async function handleFile(file: File) {
    setParsing(true)
    setUploadError(undefined)
    try {
      // Loaded on demand: JSZip and Papa Parse are only needed for the import.
      const { parseTakeout } = await import('../../import/takeoutParser')
      const result = await parseTakeout(file, file.name)
      if (result.comments.length === 0) {
        setParsed(undefined)
        setUploadError(
          result.filesUsed.length === 0
            ? 'In der Datei wurde keine Kommentar-CSV gefunden. Hast du beim Export „Kommentare“ ausgewählt?'
            : 'Die Kommentar-CSV enthält keine lesbaren Kommentare.',
        )
      } else {
        setParsed({ fileName: file.name, result, importedAt: new Date().toISOString() })
        setRun({ kind: 'idle' })
      }
    } catch {
      setParsed(undefined)
      setUploadError('Die Datei konnte nicht gelesen werden. Ist es die unveränderte ZIP aus Google Takeout?')
    } finally {
      setParsing(false)
    }
  }

  async function handleTestKey() {
    const key = apiKey.trim()
    setKeyTest({ kind: 'testing' })
    const result = await testApiKey(key)
    setQuotaUsed((q) => q + result.quotaUsed)
    if (result.ok) {
      storeKey(key)
      setRemembered(true)
      setKeyTest({ kind: 'ok' })
    } else {
      setKeyTest({ kind: 'error', message: API_ERROR_MESSAGE[result.error.code] })
    }
  }

  function handleKeyChange(key: string) {
    setApiKey(key)
    if (keyTest.kind !== 'idle') setKeyTest({ kind: 'idle' })
  }

  function handleForgetKey() {
    clearStoredKey()
    setRemembered(false)
    setApiKey('')
    setKeyTest({ kind: 'idle' })
  }

  async function handleRun() {
    if (!parsed) return
    const key = apiKey.trim()
    const controller = new AbortController()
    abortRef.current = controller
    setRun({ kind: 'running', phases: {}, quotaUsed: 0 })

    const client = createYouTubeClient({ apiKey: key, signal: controller.signal })
    const result = await enrichComments(workingComments, client, {
      onProgress: ({ phase, done, total, quotaUsed: used }) =>
        setRun((prev) =>
          prev.kind === 'running'
            ? { kind: 'running', phases: { ...prev.phases, [phase]: { done, total } }, quotaUsed: used }
            : prev,
        ),
    })
    abortRef.current = null
    const totalQuota = quotaUsed + result.quotaUsed
    setQuotaUsed(totalQuota)

    if (result.error) {
      setRun({ kind: 'failed', result })
      return
    }
    storeKey(key)
    finish(result.comments, result.videos, totalQuota, true)
  }

  function handleContinuePartial() {
    if (!parsed || run.kind !== 'failed') return
    finish(run.result.comments, run.result.videos, quotaUsed, true)
  }

  function handleSkip() {
    if (!parsed) return
    finish(workingComments, new Map(), quotaUsed, false)
  }

  function finish(comments: Comment[], videos: Map<string, Video>, quota: number, enriched: boolean) {
    if (!parsed) return
    const now = new Date().toISOString()
    // Merging keeps the stored videos and like history; replacing starts from scratch.
    const base = merge && existing ? existing : undefined
    const history = base?.snapshots ?? new Map()
    onDone(
      {
        meta: {
          fileName: parsed.fileName,
          importedAt: parsed.importedAt,
          lastFetchedAt: enriched ? now : base?.meta.lastFetchedAt,
          quotaUsed: (base?.meta.quotaUsed ?? 0) + quota,
          enriched: enriched || (base?.meta.enriched ?? false),
          channelId: parsed.result.channelId ?? base?.meta.channelId,
          parseWarnings: parsed.result.warnings.length,
        },
        comments,
        videos: new Map([...(base?.videos ?? []), ...videos]),
        // Every changed (or first) like observation extends the history.
        snapshots: appendSnapshots(history, snapshotsForRun(history, comments)),
      },
      merge?.summary,
    )
  }

  const running = run.kind === 'running'

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:py-16">
      <header className="mb-10">
        <div className="flex items-center justify-between gap-3">
          <Logo />
          {onCancel && (
            <Button variant="ghost" onClick={onCancel} disabled={running}>
              <ArrowLeft className="size-4" aria-hidden />
              Zurück zu meinen Daten
            </Button>
          )}
        </div>
        <h1 className="mt-6 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          Wie kommen deine YouTube-Kommentare an?
        </h1>
        <p className="mt-3 text-pretty text-muted">
          Lade deinen Google-Takeout-Export hoch und sieh alle deine Kommentare mit aktuellen Likes, sortierbar und
          durchsuchbar. Alles läuft lokal in deinem Browser.
        </p>
      </header>

      {existing && (
        <ModePicker mode={mode} onChange={setMode} disabled={running} existingCount={existing.comments.length} />
      )}

      <ol className="space-y-4">
        <Step number={1} title="Export hochladen" state={parsed && !channelMismatch ? 'done' : 'active'}>
          <UploadStep parsed={parsed} parsing={parsing} error={uploadError} onFile={handleFile} />
          {channelMismatch && (
            <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-lg bg-warn/10 px-3 py-2.5 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
              <div>
                <p className="font-medium text-warn">Dieser Export stammt von einem anderen YouTube-Kanal.</p>
                <p className="mt-0.5 text-muted">
                  Zusammenführen würde zwei Konten mischen. Ersetze die vorhandenen Daten oder wähle den Export des
                  bisherigen Kanals.
                </p>
                <Button className="mt-2" onClick={() => setMode('replace')}>
                  Stattdessen ersetzen
                </Button>
              </div>
            </div>
          )}
          {merge && <MergePreview summary={merge.summary} />}
        </Step>

        <Step number={2} title="API-Key eintragen" state={!parsed || channelMismatch ? 'locked' : keyTest.kind === 'ok' ? 'done' : 'active'}>
          <KeyStep
            apiKey={apiKey}
            onChange={handleKeyChange}
            test={keyTest}
            onTest={handleTestKey}
            onForget={handleForgetKey}
            remembered={remembered}
          />
        </Step>

        <Step number={3} title="Likes abrufen" state={!parsed || channelMismatch ? 'locked' : 'active'}>
          <EnrichStep
            run={run}
            estimate={estimate}
            canRun={!running && apiKey.trim() !== '' && keyTest.kind !== 'testing'}
            onRun={handleRun}
            onAbort={() => abortRef.current?.abort()}
            onSkip={handleSkip}
            onContinuePartial={handleContinuePartial}
          />
        </Step>
      </ol>

      <p className="mt-10 text-center text-xs text-faint">
        Keine Anmeldung, kein Server. Deine Daten verlassen den Browser nicht, nur die Like-Abfragen gehen an die
        YouTube-API.
      </p>
    </div>
  )
}

type StepState = 'locked' | 'active' | 'done'

function Step({ number, title, state, children }: { number: number; title: string; state: StepState; children: ReactNode }) {
  return (
    <li
      className={cx(
        'rounded-2xl border bg-surface p-5 transition-opacity sm:p-6',
        state === 'locked' ? 'border-line opacity-50' : 'border-line',
      )}
      aria-disabled={state === 'locked'}
    >
      <h2 className="mb-4 flex items-center gap-3 font-semibold">
        <span
          className={cx(
            'grid size-7 place-items-center rounded-full text-sm',
            state === 'done' ? 'bg-ok/15 text-ok' : state === 'active' ? 'bg-accent text-canvas' : 'bg-raised text-faint',
          )}
          aria-hidden
        >
          {state === 'done' ? <Check className="size-4" /> : state === 'locked' ? <Lock className="size-3.5" /> : number}
        </span>
        {title}
      </h2>
      {state === 'locked' ? null : children}
    </li>
  )
}

function ModePicker({
  mode,
  onChange,
  disabled,
  existingCount,
}: {
  mode: ImportMode
  onChange: (mode: ImportMode) => void
  disabled: boolean
  existingCount: number
}) {
  const options: { value: ImportMode; title: string; text: string }[] = [
    {
      value: 'merge',
      title: 'Zusammenführen',
      text: 'Neue Kommentare kommen dazu, vorhandene behalten Likes und Verlauf. Fehlende werden markiert, nicht gelöscht.',
    },
    { value: 'replace', title: 'Ersetzen', text: 'Alle vorhandenen Daten samt Like-Verlauf werden durch den neuen Export ersetzt.' },
  ]
  return (
    <fieldset className="mb-4 rounded-2xl border border-line bg-surface p-4 sm:p-5" disabled={disabled}>
      <legend className="sr-only">Art des Imports</legend>
      <p className="mb-3 flex items-center gap-2 text-sm text-muted">
        <GitMerge className="size-4 text-faint" aria-hidden />
        Du hast bereits {formatNumber(existingCount)} Kommentare gespeichert.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.value}
            className={cx(
              'cursor-pointer rounded-xl border p-3 transition-colors',
              mode === option.value ? 'border-accent/60 bg-accent-soft' : 'border-line hover:border-line-strong',
            )}
          >
            <span className="flex items-center gap-2 font-medium">
              <input
                type="radio"
                name="import-mode"
                value={option.value}
                checked={mode === option.value}
                onChange={() => onChange(option.value)}
              />
              {option.title}
              {option.value === 'merge' && <span className="text-xs font-normal text-faint">(empfohlen)</span>}
            </span>
            <span className="mt-1 block text-xs text-muted">{option.text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function MergePreview({ summary }: { summary: MergeSummary }) {
  const known = summary.unchanged + summary.textChanged
  return (
    <p className="mt-3 rounded-xl bg-accent-soft px-4 py-2.5 text-sm text-fg">
      Zusammenführen: <strong className="tabular">{formatNumber(summary.added)}</strong> neu ·{' '}
      <span className="tabular">{formatNumber(known)}</span> bekannt
      {summary.textChanged > 0 && ` (davon ${formatNumber(summary.textChanged)} bearbeitet)`} ·{' '}
      <span className="tabular">{formatNumber(summary.missing)}</span> nicht mehr im Export
    </p>
  )
}
