import { CheckCircle2, Eye, EyeOff, KeyRound, LoaderCircle } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '../../components/ui'
import type { ErrorMessage } from '../../lib/labels'
import { ErrorBox } from './ErrorBox'

export type KeyTestState =
  | { kind: 'idle' }
  | { kind: 'testing' }
  | { kind: 'ok' }
  | { kind: 'error'; message: ErrorMessage }

type Props = {
  apiKey: string
  onChange: (key: string) => void
  test: KeyTestState
  onTest: () => void
  onForget: () => void
  remembered: boolean
}

export function KeyStep({ apiKey, onChange, test, onTest, onForget, remembered }: Props) {
  const [visible, setVisible] = useState(false)
  const inputId = useId()

  return (
    <div className="space-y-3">
      <label htmlFor={inputId} className="block text-sm text-muted">
        YouTube Data API v3 · API-Key
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <KeyRound className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <input
            id={inputId}
            type={visible ? 'text' : 'password'}
            value={apiKey}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && apiKey.trim()) onTest()
            }}
            placeholder="AIza…"
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-lg border border-line bg-canvas py-2 pr-10 pl-9 font-mono text-sm placeholder:text-faint focus:border-accent focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? 'Key verbergen' : 'Key anzeigen'}
            className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-md p-1.5 text-faint hover:text-fg"
          >
            {visible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
        <Button onClick={onTest} disabled={!apiKey.trim() || test.kind === 'testing'}>
          {test.kind === 'testing' && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Key testen
        </Button>
      </div>

      <div aria-live="polite">
        {test.kind === 'ok' && (
          <p className="flex items-center gap-2 text-sm text-ok">
            <CheckCircle2 className="size-4" aria-hidden />
            Key funktioniert und ist in diesem Browser gespeichert.
          </p>
        )}
        {test.kind === 'error' && <ErrorBox message={test.message} />}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-faint">
        <span>Der Key bleibt in deinem Browser und wird nur an googleapis.com gesendet.</span>
        {remembered && (
          <button type="button" onClick={onForget} className="underline-offset-2 hover:text-fg hover:underline">
            Gespeicherten Key löschen
          </button>
        )}
      </div>

      {/* Required by the YouTube API Services policies: link the YouTube ToS and Google's privacy policy. */}
      <p className="text-xs text-faint">
        CommentScope nutzt die YouTube API Services. Mit der Nutzung stimmst du den{' '}
        <ExternalTextLink href="https://www.youtube.com/t/terms">YouTube-Nutzungsbedingungen</ExternalTextLink> zu, es
        gilt die <ExternalTextLink href="https://policies.google.com/privacy">Datenschutzerklärung von Google</ExternalTextLink>.
      </p>

      <details className="rounded-xl bg-raised/40 px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium text-muted transition-colors hover:text-fg">
          Wie bekomme ich einen Key?
        </summary>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-muted marker:text-faint">
          {/* Cloud Console labels are quoted in English, as the console shows them. */}
          <li>
            <a
              href="https://console.cloud.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline-offset-2 hover:underline"
            >
              console.cloud.google.com
            </a>{' '}
            öffnen und ein Projekt anlegen oder auswählen.
          </li>
          <li>„APIs & Services“ → „Library“ → „YouTube Data API v3“ → „Enable“.</li>
          <li>„APIs & Services“ → „Credentials“.</li>
          <li>Oben auf „Create credentials“ → „API key“.</li>
          <li>Bei „API restrictions“: „Restrict key“ → „YouTube Data API v3“ auswählen.</li>
          <li>
            „Application restrictions“ auf „None“ lassen (lokal). Für eine gehostete Version optional „Websites“ mit der
            eigenen Domain.
          </li>
        </ol>
        <p className="mt-2 text-xs text-faint">Kostenlos, keine Anmeldung bei YouTube nötig.</p>
      </details>
    </div>
  )
}

function ExternalTextLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-fg">
      {children}
    </a>
  )
}
