import { CheckCircle2, Gauge, KeyRound } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { estimateQuota } from '../../api/enrich'
import { refreshDataset, type RefreshResult } from '../../api/refresh'
import { createYouTubeClient } from '../../api/youtubeClient'
import { EnrichProgress, type PhaseProgress } from '../../components/EnrichProgress'
import { Button } from '../../components/ui'
import { initialKey, storeKey } from '../../lib/apiKey'
import { formatNumber } from '../../lib/format'
import { API_ERROR_MESSAGE } from '../../lib/labels'
import type { Dataset } from '../../model/dataset'
import { ErrorBox } from '../onboarding/ErrorBox'

type Step =
  | { kind: 'ready' }
  | { kind: 'running'; phases: PhaseProgress; quotaUsed: number }
  | { kind: 'done'; result: RefreshResult }

type Props = {
  open: boolean
  dataset: Dataset
  onClose: () => void
  /** Called with every result that changed something, including partial ones. */
  onRefreshed: (result: RefreshResult) => void
}

export function RefreshDialog({ open, dataset, onClose, onRefreshed }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [step, setStep] = useState<Step>({ kind: 'ready' })
  const [apiKey, setApiKey] = useState(initialKey)
  const [keyFromStorage] = useState(() => initialKey() !== '')
  const estimate = useMemo(() => estimateQuota(dataset.comments), [dataset.comments])
  const running = step.kind === 'running'

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      setStep({ kind: 'ready' })
      dialog.showModal()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  // Abort a running refresh if the component goes away.
  useEffect(() => () => abortRef.current?.abort(), [])

  async function start() {
    const key = apiKey.trim()
    const controller = new AbortController()
    abortRef.current = controller
    setStep({ kind: 'running', phases: {}, quotaUsed: 0 })
    const client = createYouTubeClient({ apiKey: key, signal: controller.signal })
    const result = await refreshDataset(dataset, client, {
      onProgress: ({ phase, done, total, quotaUsed }) =>
        setStep((prev) =>
          prev.kind === 'running' ? { kind: 'running', phases: { ...prev.phases, [phase]: { done, total } }, quotaUsed } : prev,
        ),
    })
    abortRef.current = null
    if (result.summary.fetched > 0 || result.summary.quotaUsed > 0) onRefreshed(result)
    if (!result.error) storeKey(key)
    setStep({ kind: 'done', result })
  }

  const close = () => {
    if (running) return
    onClose()
  }

  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-0 text-fg backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="space-y-4 p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Likes aktualisieren</h2>

        {step.kind === 'ready' && (
          <>
            <p className="text-sm text-muted">
              Fragt Likes und Antworten aller bekannten Kommentare neu ab und aktualisiert die Videodaten. Geänderte
              Werte landen im Verlauf. Community-Post- und Playlist-Kommentare liefert die API nicht.
            </p>
            <p className="flex items-center gap-2 text-sm text-muted">
              <Gauge className="size-4 text-faint" aria-hidden />
              Etwa <span className="tabular text-fg">{formatNumber(estimate)}</span> von 10.000 Quota-Einheiten pro Tag
            </p>
            {keyFromStorage ? (
              <p className="flex items-center gap-2 text-xs text-faint">
                <KeyRound className="size-3.5" aria-hidden />
                Gespeicherter API-Key wird verwendet.
              </p>
            ) : (
              <label className="block space-y-1.5">
                <span className="text-sm text-muted">API-Key</span>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder="AIza…"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-sm placeholder:text-faint focus:border-accent focus:outline-none"
                />
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={close}>
                Abbrechen
              </Button>
              <Button variant="primary" onClick={start} disabled={!apiKey.trim()}>
                Aktualisieren
              </Button>
            </div>
          </>
        )}

        {step.kind === 'running' && (
          <EnrichProgress phases={step.phases} quotaUsed={step.quotaUsed} onAbort={() => abortRef.current?.abort()} />
        )}

        {step.kind === 'done' && <Done result={step.result} onClose={close} onRetry={start} />}
      </div>
    </dialog>
  )
}

function Done({ result, onClose, onRetry }: { result: RefreshResult; onClose: () => void; onRetry: () => void }) {
  const { summary, error } = result
  const delta = summary.likeDelta
  return (
    <>
      {error ? (
        <>
          <ErrorBox message={API_ERROR_MESSAGE[error.code]} />
          {summary.fetched > 0 && (
            <p className="text-sm text-muted">
              Teilergebnis gespeichert: {formatNumber(summary.fetched)} Kommentare wurden bereits aktualisiert.
            </p>
          )}
        </>
      ) : (
        <p className="flex items-center gap-2 text-sm text-ok">
          <CheckCircle2 className="size-4" aria-hidden />
          Aktualisiert
        </p>
      )}
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <SummaryItem label="Kommentare abgefragt" value={formatNumber(summary.fetched)} />
        <SummaryItem label="mit geänderten Werten" value={formatNumber(summary.changed)} />
        <SummaryItem
          label="Likes seit letztem Abruf"
          value={delta === 0 ? '±0' : `${delta > 0 ? '+' : '−'}${formatNumber(Math.abs(delta))}`}
        />
        <SummaryItem label="Quota verbraucht" value={formatNumber(summary.quotaUsed)} />
      </dl>
      <div className="flex justify-end gap-2">
        {error && error.code !== 'aborted' && (
          <Button variant="ghost" onClick={onRetry}>
            Erneut versuchen
          </Button>
        )}
        <Button variant="primary" onClick={onClose}>
          Schließen
        </Button>
      </div>
    </>
  )
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-raised/60 px-3 py-2">
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="tabular mt-0.5 text-lg font-semibold">{value}</dd>
    </div>
  )
}
