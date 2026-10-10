import { AlertTriangle } from 'lucide-react'
import type { ErrorMessage } from '../../lib/labels'

export function ErrorBox({ message }: { message: ErrorMessage }) {
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-lg bg-danger/10 px-3 py-2.5 text-sm">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
      <div>
        <p className="font-medium text-danger">{message.title}</p>
        <p className="mt-0.5 text-muted">{message.hint}</p>
      </div>
    </div>
  )
}
