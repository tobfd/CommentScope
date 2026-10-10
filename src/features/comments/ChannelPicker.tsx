import { Check, ChevronDown, Search } from 'lucide-react'
import { useCallback, useId, useMemo, useRef, useState } from 'react'
import { useDismiss } from '../../components/useDismiss'
import { cx } from '../../lib/cx'
import type { ChannelOption } from '../../lib/filters'
import { normalizeForSearch } from '../../lib/sortSearch'

type Props = {
  options: ChannelOption[]
  selected: string[]
  onChange: (channelIds: string[]) => void
}

/** Multi-select dropdown with a search field. */
export function ChannelPicker({ options, selected, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const listId = useId()
  const close = useCallback(() => setOpen(false), [])
  useDismiss(ref, open, close)

  const selectedSet = useMemo(() => new Set(selected), [selected])
  const visible = useMemo(() => {
    const q = normalizeForSearch(query.trim())
    return q ? options.filter((o) => normalizeForSearch(o.title).includes(q)) : options
  }, [options, query])

  const toggle = (channelId: string) =>
    onChange(selectedSet.has(channelId) ? selected.filter((id) => id !== channelId) : [...selected, channelId])

  const label =
    selected.length === 0
      ? 'Alle Kanäle'
      : selected.length === 1
        ? (options.find((o) => o.channelId === selected[0])?.title ?? '1 Kanal')
        : `${selected.length} Kanäle`

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={listId}
        className={cx(
          'flex w-full items-center justify-between gap-2 rounded-lg border bg-canvas px-3 py-2 text-left text-sm',
          open ? 'border-accent' : 'border-line hover:border-line-strong',
        )}
      >
        <span className={cx('truncate', selected.length === 0 && 'text-muted')}>{label}</span>
        <ChevronDown className={cx('size-4 shrink-0 text-faint transition-transform', open && 'rotate-180')} aria-hidden />
      </button>

      {open && (
        <div
          id={listId}
          className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-line bg-surface shadow-2xl shadow-black/50"
        >
          <div className="relative border-b border-line">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Kanal suchen …"
              aria-label="Kanal suchen"
              className="w-full bg-transparent py-2.5 pr-3 pl-9 text-sm placeholder:text-faint focus:outline-none"
            />
          </div>
          <ul role="listbox" aria-multiselectable className="max-h-64 overflow-y-auto overscroll-contain py-1">
            {visible.length === 0 && <li className="px-3 py-2 text-sm text-faint">Kein Kanal gefunden</li>}
            {visible.map((option) => {
              const checked = selectedSet.has(option.channelId)
              return (
                <li key={option.channelId} role="option" aria-selected={checked}>
                  <button
                    type="button"
                    onClick={() => toggle(option.channelId)}
                    className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm hover:bg-raised"
                  >
                    <span
                      className={cx(
                        'grid size-4 shrink-0 place-items-center rounded border',
                        checked ? 'border-accent bg-accent text-canvas' : 'border-line-strong',
                      )}
                      aria-hidden
                    >
                      {checked && <Check className="size-3" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{option.title}</span>
                    <span className="tabular text-xs text-faint">{option.count}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="w-full border-t border-line px-3 py-2 text-left text-xs text-muted hover:text-fg"
            >
              Auswahl aufheben
            </button>
          )}
        </div>
      )}
    </div>
  )
}
