export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-8 place-items-center rounded-lg bg-accent text-canvas" aria-hidden>
        <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M4 6h16M4 12h10M4 18h6" />
        </svg>
      </span>
      <span className="font-semibold tracking-tight">CommentScope</span>
    </div>
  )
}
