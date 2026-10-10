import { Check, LoaderCircle } from 'lucide-react'
import type { EnrichPhase } from '../api/enrich'
import { cx } from '../lib/cx'
import { formatNumber } from '../lib/format'
import { Button, ProgressBar } from './ui'

export type PhaseProgress = Partial<Record<EnrichPhase, { done: number; total: number }>>

const PHASES: { phase: EnrichPhase; label: string }[] = [
  { phase: 'comments', label: 'Likes' },
  { phase: 'threads', label: 'Antworten' },
  { phase: 'videos', label: 'Videos' },
]

/** Per-phase progress of an enrichment run with live quota and an abort button. */
export function EnrichProgress({
  phases,
  quotaUsed,
  onAbort,
}: {
  phases: PhaseProgress
  quotaUsed: number
  onAbort: () => void
}) {
  return (
    <div className="space-y-4" aria-live="polite">
      <ol className="space-y-3">
        {PHASES.map(({ phase, label }, index) => {
          const progress = phases[phase]
          const activeIndex = PHASES.findIndex((p) => !isComplete(phases[p.phase]))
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
          <span className="tabular text-muted">{formatNumber(quotaUsed)}</span> Quota-Einheiten verbraucht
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
