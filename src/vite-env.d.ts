/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Dev only, from the gitignored `.env.local`. Never used in production builds. */
  readonly VITE_YOUTUBE_API_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
