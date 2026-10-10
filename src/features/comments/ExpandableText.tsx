import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from '../../lib/cx'

/** Clamps its content to three lines and shows a toggle only if the text actually overflows. */
export function ExpandableText({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflowing, setOverflowing] = useState(false)

  useLayoutEffect(() => {
    const el = ref.current
    // While expanded there is no clamp to measure; keep the last result so the toggle stays.
    if (!el || expanded) return
    const check = () => setOverflowing(el.scrollHeight > el.clientHeight + 1)
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => observer.disconnect()
  }, [expanded])

  return (
    <div>
      <p
        ref={ref}
        className={cx('text-[15px] leading-relaxed break-words whitespace-pre-line', !expanded && 'line-clamp-3')}
      >
        {children}
      </p>
      {(overflowing || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-1 text-sm font-medium text-muted hover:text-fg"
        >
          {expanded ? 'Weniger anzeigen' : 'Mehr anzeigen'}
        </button>
      )}
    </div>
  )
}
