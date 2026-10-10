import { ArrowLeft, Check, Lock } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { enrichComments, isApiSupported } from '../../api/enrich'
import { testApiKey } from '../../api/testKey'
import { BATCH_SIZE, createYouTubeClient } from '../../api/youtubeClient'
import { Logo } from '../../components/Logo'
import { Button } from '../../components/ui'
import { cx } from '../../lib/cx'
import { groupSnapshots, snapshotsForRun } from '../../lib/history'
import { clearStoredKey, initialKey, loadStoredKey, storeKey } from '../../lib/apiKey'
import { API_ERROR_MESSAGE } from '../../lib/labels'
import type { Dataset } from '../../model/dataset'
import type { Comment, Video } from '../../model/types'
import { EnrichStep, type RunState } from './EnrichStep'
import { KeyStep, type KeyTestState } from './KeyStep'
import { UploadStep, type ParsedUpload } from './UploadStep'

/** Requests needed for a full enrichment run, see SPEC.md §3.2. */
function estimateQuota(comments: readonly Comment[]): number {
  const supported = comments.filter(isApiSupported)
  const topLevel = supported.filter((c) => !c.parentId)
  const videos = new Set(supported.flatMap((c) => (c.videoId ? [c.videoId] : [])))
  return [supported.length, topLevel.length, videos.size].reduce((sum, n) => sum + Math.ceil(n / BATCH_SIZE), 0)
}

type Props = {
  onDone: (dataset: Dataset) => void
  /** Set when data already exists: the user can go back to it without importing. */
  onCancel?: () => void
}

export function Onboarding({ onDone, onCancel }: Props) {
  const [parsed, setParsed] = useState<ParsedUpload>()
  const [parsing, setParsing] = useState(false)
  const [uploadError, setUploadError] = useState<string>()

  const [apiKey, setApiKey] = useState(initialKey)
  const [remembered, setRemembered] = useState(() => loadStoredKey() !== '')
  const [keyTest, setKeyTest] = useState<KeyTestState>({ kind: 'idle' })
  const [quotaUsed, setQuotaUsed] = useState(0)

  const [run, setRun] = useState<RunState>({ kind: 'idle' })
  const abortRef = useRef<AbortController | null>(null)
  useEffect(() => () => abortRef.current?.abort(), [])

  const estimate = useMemo(() => (parsed ? estimateQuota(parsed.result.comments) : 0), [parsed])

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
        setParsed({ fileName: file.name, result })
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
    const result = await enrichComments(parsed.result.comments, client, {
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
    finish(parsed.result.comments, new Map(), quotaUsed, false)
  }

  function finish(comments: Comment[], videos: Map<string, Video>, quota: number, enriched: boolean) {
    if (!parsed) return
    const now = new Date().toISOString()
    onDone({
      meta: {
        fileName: parsed.fileName,
        importedAt: now,
        lastFetchedAt: enriched ? now : undefined,
        quotaUsed: quota,
        enriched,
        channelId: parsed.result.channelId,
        parseWarnings: parsed.result.warnings.length,
      },
      comments,
      videos,
      // First like observation of every fetched comment starts its history.
      snapshots: groupSnapshots(snapshotsForRun(new Map(), comments)),
    })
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

      <ol className="space-y-4">
        <Step number={1} title="Export hochladen" state={parsed ? 'done' : 'active'}>
          <UploadStep parsed={parsed} parsing={parsing} error={uploadError} onFile={handleFile} />
        </Step>

        <Step number={2} title="API-Key eintragen" state={!parsed ? 'locked' : keyTest.kind === 'ok' ? 'done' : 'active'}>
          <KeyStep
            apiKey={apiKey}
            onChange={handleKeyChange}
            test={keyTest}
            onTest={handleTestKey}
            onForget={handleForgetKey}
            remembered={remembered}
          />
        </Step>

        <Step number={3} title="Likes abrufen" state={!parsed ? 'locked' : 'active'}>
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
