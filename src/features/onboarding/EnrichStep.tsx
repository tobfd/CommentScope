import { Gauge } from 'lucide-react'
import type { EnrichResult } from '../../api/enrich'
import { EnrichProgress, type PhaseProgress } from '../../components/EnrichProgress'
import { Button } from '../../components/ui'
import { formatNumber } from '../../lib/format'
import { API_ERROR_MESSAGE } from '../../lib/labels'
import { ErrorBox } from './ErrorBox'

export type RunState =
  | { kind: 'idle' }
  | { kind: 'running'; phases: PhaseProgress; quotaUsed: number }
  | { kind: 'failed'; result: EnrichResult }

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
  if (run.kind === 'running') return <EnrichProgress phases={run.phases} quotaUsed={run.quotaUsed} onAbort={onAbort} />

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
