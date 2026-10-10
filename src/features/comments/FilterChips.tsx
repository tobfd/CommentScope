import { X } from 'lucide-react'
import type { FilterChip, Filters } from '../../lib/filters'

type Props = {
  chips: FilterChip[]
  filters: Filters
  onChange: (filters: Filters) => void
  onReset: () => void
}

export function FilterChips({ chips, filters, onChange, onReset }: Props) {
  if (chips.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Aktive Filter">
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          onClick={() => onChange(chip.remove(filters))}
          aria-label={`Filter „${chip.label}“ entfernen`}
          className="group inline-flex max-w-full items-center gap-1 rounded-full border border-accent/30 bg-accent-soft py-1 pr-1.5 pl-3 text-xs font-medium text-accent transition-colors hover:border-accent/60"
        >
          <span className="truncate">{chip.label}</span>
          <X className="size-3.5 shrink-0 opacity-70 group-hover:opacity-100" aria-hidden />
        </button>
      ))}
      {chips.length > 1 && (
        <button type="button" onClick={onReset} className="px-2 text-xs text-muted hover:text-fg">
          Alle entfernen
        </button>
      )}
    </div>
  )
}
