import { AlertTriangle, FileArchive, LoaderCircle, Upload } from 'lucide-react'
import { useState, type DragEvent } from 'react'
import { cx } from '../../lib/cx'
import type { ParseResult } from '../../import/takeoutParser'
import { formatMonth, formatNumber } from '../../lib/format'

export type ParsedUpload = { fileName: string; result: ParseResult }

type Props = {
  parsed?: ParsedUpload
  parsing: boolean
  error?: string
  onFile: (file: File) => void
}

export function UploadStep({ parsed, parsing, error, onFile }: Props) {
  const [dragOver, setDragOver] = useState(false)

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    setDragOver(false)
    const file = event.dataTransfer.files[0]
    if (file) onFile(file)
  }

  return (
    <div className="space-y-4">
      <TakeoutHelp />

      <label
        onDragOver={(event) => {
          event.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={cx(
          'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center transition-colors',
          'focus-within:border-accent focus-within:bg-accent-soft',
          dragOver ? 'border-accent bg-accent-soft' : 'border-line-strong hover:border-accent/60 hover:bg-raised/50',
        )}
      >
        <input
          type="file"
          accept=".zip,.csv,application/zip,text/csv"
          className="sr-only"
          disabled={parsing}
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) onFile(file)
            event.target.value = ''
          }}
        />
        {parsing ? (
          <LoaderCircle className="size-7 animate-spin text-accent" aria-hidden />
        ) : (
          <Upload className="size-7 text-accent" aria-hidden />
        )}
        <span className="font-medium">
          {parsing ? 'Wird gelesen …' : parsed ? 'Andere Datei wählen' : 'Takeout-ZIP hierher ziehen'}
        </span>
        <span className="text-sm text-muted">oder klicken zum Auswählen · ZIP oder einzelne CSV</span>
      </label>

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      {parsed && <ParseSummary parsed={parsed} />}
    </div>
  )
}

function ParseSummary({ parsed }: { parsed: ParsedUpload }) {
  const { comments, warnings, filesUsed } = parsed.result
  const replies = comments.filter((c) => c.kind === 'reply').length
  const first = comments[0]
  const last = comments.at(-1)

  return (
    <div className="rounded-xl bg-raised/60 px-4 py-3 text-sm">
      <div className="flex items-center gap-2 font-medium">
        <FileArchive className="size-4 text-ok" aria-hidden />
        <span className="truncate">{parsed.fileName}</span>
      </div>
      <p className="mt-1 text-muted">
        <span className="tabular text-fg">{formatNumber(comments.length)}</span> Kommentare, davon{' '}
        <span className="tabular text-fg">{formatNumber(replies)}</span> Antworten
        {first && last && (
          <>
            {' '}
            · {formatMonth(first.createdAt)} – {formatMonth(last.createdAt)}
          </>
        )}{' '}
        · {filesUsed.length} {filesUsed.length === 1 ? 'Datei' : 'Dateien'}
      </p>
      {warnings.length > 0 && (
        <details className="mt-2 text-warn">
          <summary className="cursor-pointer">
            {warnings.length} {warnings.length === 1 ? 'Zeile' : 'Zeilen'} übersprungen
          </summary>
          <ul className="mt-1 max-h-40 space-y-0.5 overflow-auto text-xs text-muted">
            {warnings.map((w, i) => (
              <li key={i}>
                {w.file.split('/').pop()}
                {w.record ? ` #${w.record}` : ''}: {w.message}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function TakeoutHelp() {
  return (
    <details className="group rounded-xl bg-raised/40 px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium text-muted transition-colors hover:text-fg">
        So bekommst du deinen Export
      </summary>
      <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-muted marker:text-faint">
        <li>
          <a
            href="https://takeout.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent underline-offset-2 hover:underline"
          >
            takeout.google.com
          </a>{' '}
          öffnen und „Auswahl aufheben“ klicken.
        </li>
        <li>„YouTube und YouTube Music“ auswählen.</li>
        <li>„Alle YouTube-Daten enthalten“ → nur „Kommentare“ anhaken.</li>
        <li>„Mehrere Formate“ → bei Kommentaren „CSV“ wählen.</li>
        <li>Export als ZIP erstellen, herunterladen und hier ablegen. Entpacken ist nicht nötig.</li>
      </ol>
    </details>
  )
}
