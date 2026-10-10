import { Check, Gauge, LoaderCircle } from 'lucide-react'
import type { EnrichPhase, EnrichResult } from '../../api/enrich'
import { Button, ProgressBar } from '../../components/ui'
import { cx } from '../../lib/cx'
import { formatNumber } from '../../lib/format'
import { API_ERROR_MESSAGE } from '../../lib/labels'
import { ErrorBox } from './ErrorBox'

export type PhaseProgress = Partial<Record<EnrichPhase, { done: number; total: number }>>

export type RunState =
  | { kind: 'idle' }
  | { kind: 'running'; phases: PhaseProgress; quotaUsed: number }
  | { kind: 'failed'; result: EnrichResult }

const PHASES: { phase: EnrichPhase; label: string }[] = [
  { phase: 'comments', label: 'Likes' },
  { phase: 'threads', label: 'Antworten' },
  { phase: 'videos', label: 'Videos' },
]

type Props = {
  run: RunState
  estimate: number
  canRun: boolean
  onRun: () => void
  onAbort: () => void
  onSkip: () => void
  onContinuePartial: () => void
}

export function EnrichStep({ run, estimate, canRun, onRun, onAbort, onSkip, onContinuePartial }: Props) {
  if (run.kind === 'running') return <Running run={run} onAbort={onAbort} />

  return (
    <div className="space-y-4">
      {run.kind === 'failed' && run.result.error && (
        <>
          <ErrorBox message={API_ERROR_MESSAGE[run.result.error.code]} />
          <p className="text-xs text-faint">Bisher verbraucht: {formatNumber(run.result.quotaUsed)} Quota-Einheiten</p>
        </>
      )}

      <p className="flex items-center gap-2 text-sm text-muted">
        <Gauge className="size-4 text-faint" aria-hidden />
        Etwa <span className="tabular text-fg">{formatNumber(estimate)}</span> von 10.000 Quota-Einheiten pro Tag
      </p>

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={onRun} disabled={!canRun}>
          {run.kind === 'failed' ? 'Erneut versuchen' : 'Analysieren'}
        </Button>
        {run.kind === 'failed' && run.result.comments.some((c) => c.lastFetchedAt !== undefined) && (
          <Button onClick={onContinuePartial}>Mit Teilergebnis fortfahren</Button>
        )}
        <Button variant="ghost" onClick={onSkip}>
          Ohne API fortfahren
        </Button>
      </div>
    </div>
  )
}

function Running({ run, onAbort }: { run: Extract<RunState, { kind: 'running' }>; onAbort: () => void }) {
  return (
    <div className="space-y-4" aria-live="polite">
      <ol className="space-y-3">
        {PHASES.map(({ phase, label }, index) => {
          const progress = run.phases[phase]
          const activeIndex = PHASES.findIndex((p) => !isComplete(run.phases[p.phase]))
          const state = isComplete(progress) ? 'done' : index === activeIndex ? 'active' : 'waiting'
          return (
            <li key={phase} className="grid grid-cols-[1.25rem_5.5rem_1fr_auto] items-center gap-3 text-sm">
              {state === 'done' ? (
                <Check className="size-4 text-ok" aria-hidden />
              ) : state === 'active' ? (
                <LoaderCircle className="size-4 animate-spin text-accent" aria-hidden />
              ) : (
                <span className="mx-auto size-1.5 rounded-full bg-line-strong" aria-hidden />
              )}
              <span className={cx(state === 'waiting' ? 'text-faint' : 'text-fg')}>{label}</span>
              <ProgressBar
                label={`Fortschritt ${label}`}
                value={progress && progress.total > 0 ? progress.done / progress.total : state === 'done' ? 1 : 0}
              />
              <span className="tabular w-16 text-right text-xs text-muted">
                {progress ? `${progress.done}/${progress.total}` : '–'}
              </span>
            </li>
          )
        })}
      </ol>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-faint">
          <span className="tabular text-muted">{formatNumber(run.quotaUsed)}</span> Quota-Einheiten verbraucht
        </p>
        <Button variant="ghost" onClick={onAbort}>
          Abbrechen
        </Button>
      </div>
    </div>
  )
}

function isComplete(progress: { done: number; total: number } | undefined): boolean {
  return progress !== undefined && progress.done >= progress.total
}
