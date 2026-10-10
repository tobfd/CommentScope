// API key handling (SPEC.md §7): entered by the user, kept in localStorage only.

const STORAGE_KEY = 'commentscope.apiKey'

export function loadStoredKey(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function storeKey(key: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, key)
  } catch {
    // Storage unavailable (private mode, blocked site data): the key just isn't remembered.
  }
}

export function clearStoredKey(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // See storeKey.
  }
}

/**
 * Dev-only pre-fill from `.env.local`. `import.meta.env.DEV` is statically `false` in
 * production builds, so the minifier drops the branch and the key never reaches `dist/`.
 */
export function devDefaultKey(): string {
  if (import.meta.env.DEV) return import.meta.env.VITE_YOUTUBE_API_KEY?.trim() ?? ''
  return ''
}

export function initialKey(): string {
  return loadStoredKey() || devDefaultKey()
}
