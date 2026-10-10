import { useCallback, useEffect, useState } from 'react'

export const TABS = [
  { id: 'kommentare', label: 'Kommentare' },
  { id: 'statistik', label: 'Statistik' },
  { id: 'videos', label: 'Nach Video' },
] as const

export type TabId = (typeof TABS)[number]['id']

function readHash(): TabId {
  const hash = window.location.hash.slice(1)
  return TABS.find((t) => t.id === hash)?.id ?? 'kommentare'
}

/** Active tab, mirrored in the URL hash so reloads and back/forward keep it. */
export function useHashTab(): [TabId, (tab: TabId) => void] {
  const [tab, setTab] = useState<TabId>(readHash)

  useEffect(() => {
    const onHashChange = () => setTab(readHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const select = useCallback((next: TabId) => {
    // replaceState: switching tabs should not flood the history.
    // Keep path and query (e.g. the dev-only ?db=test), only swap the hash.
    const base = window.location.pathname + window.location.search
    history.replaceState(null, '', next === 'kommentare' ? base : `${base}#${next}`)
    setTab(next)
  }, [])

  return [tab, select]
}
