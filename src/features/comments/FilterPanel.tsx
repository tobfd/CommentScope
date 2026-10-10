import type { ReactNode } from 'react'
import { cx } from '../../lib/cx'
import { activeFilterCount, parseBound, type ChannelOption, type Filters } from '../../lib/filters'
import { KIND_LABEL, STATUS_LABEL } from '../../lib/labels'
import type { CommentKind, CommentStatus } from '../../model/types'
import { ChannelPicker } from './ChannelPicker'

const KINDS: CommentKind[] = ['video', 'reply', 'post', 'playlist']
const STATUSES: CommentStatus[] = ['ok', 'unavailable', 'unsupported', 'error', 'pending']

type Props = {
  filters: Filters
  onChange: (filters: Filters) => void
  onReset: () => void
  channels: ChannelOption[]
  /** Counts over all comments, to label the toggles and hide empty statuses. */
  kindCounts: Record<CommentKind, number>
  statusCounts: Record<CommentStatus, number>
  /** Earliest and latest local date in the data, for the date inputs. */
  dateRange?: { min: string; max: string }
  /** Comments no longer in the latest export; the toggle is hidden when 0. */
  missingCount: number
}

const INPUT =
  'w-full min-w-0 rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-sm tabular placeholder:text-faint focus:border-accent focus:outline-none'

export function FilterPanel({ filters, onChange, onReset, channels, kindCounts, statusCounts, dateRange, missingCount }: Props) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch })
  const toggle = <T,>(list: T[], value: T): T[] =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value]

  return (
    <div className="space-y-5">
      <Section title="Zeitraum">
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs text-faint">Von</span>
            <input
              type="date"
              value={filters.from ?? ''}
              min={dateRange?.min}
              max={filters.to ?? dateRange?.max}
              onChange={(event) => set({ from: event.target.value || undefined })}
              className={INPUT}
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-faint">Bis</span>
            <input
              type="date"
              value={filters.to ?? ''}
              min={filters.from ?? dateRange?.min}
              max={dateRange?.max}
              onChange={(event) => set({ to: event.target.value || undefined })}
              className={INPUT}
            />
          </label>
        </div>
      </Section>

      <Section title="Likes">
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs text-faint">Mindestens</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={filters.minLikes ?? ''}
              placeholder="0"
              onChange={(event) => set({ minLikes: parseBound(event.target.value) })}
              className={INPUT}
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-faint">Höchstens</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={filters.maxLikes ?? ''}
              placeholder="∞"
              onChange={(event) => set({ maxLikes: parseBound(event.target.value) })}
              className={INPUT}
            />
          </label>
        </div>
      </Section>

      <Section title="Typ">
        <div className="flex flex-wrap gap-1.5">
          {KINDS.filter((k) => kindCounts[k] > 0).map((kind) => (
            <Toggle
              key={kind}
              pressed={filters.kinds.includes(kind)}
              onClick={() => set({ kinds: toggle(filters.kinds, kind) })}
              count={kindCounts[kind]}
            >
              {KIND_LABEL[kind]}
            </Toggle>
          ))}
        </div>
      </Section>

      <Section title="Status">
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.filter((s) => statusCounts[s] > 0).map((status) => (
            <Toggle
              key={status}
              pressed={filters.statuses.includes(status)}
              onClick={() => set({ statuses: toggle(filters.statuses, status) })}
              count={statusCounts[status]}
            >
              {status === 'ok' ? 'Mit Likes' : STATUS_LABEL[status]}
            </Toggle>
          ))}
          {missingCount > 0 && (
            <Toggle
              pressed={filters.missingOnly === true}
              onClick={() => set({ missingOnly: filters.missingOnly ? undefined : true })}
              count={missingCount}
            >
              Nicht mehr im Export
            </Toggle>
          )}
        </div>
      </Section>

      <Section title="Kanal">
        <ChannelPicker options={channels} selected={filters.channelIds} onChange={(channelIds) => set({ channelIds })} />
      </Section>

      <button
        type="button"
        onClick={onReset}
        disabled={activeFilterCount(filters) === 0}
        className="text-sm text-muted underline-offset-2 hover:text-fg hover:underline disabled:pointer-events-none disabled:opacity-40"
      >
        Filter zurücksetzen
      </button>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{title}</legend>
      {children}
    </fieldset>
  )
}

function Toggle({
  pressed,
  onClick,
  count,
  children,
}: {
  pressed: boolean
  onClick: () => void
  count: number
  children: string
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm transition-colors',
        pressed ? 'border-accent/50 bg-accent-soft text-accent' : 'border-line text-muted hover:border-line-strong hover:text-fg',
      )}
    >
      {children}
      <span className={cx('tabular text-xs', pressed ? 'text-accent/80' : 'text-faint')}>{count}</span>
    </button>
  )
}
