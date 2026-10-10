// German UI labels for model values.
import type { YouTubeErrorCode } from '../api/youtubeClient'
import type { CommentKind, CommentStatus } from '../model/types'

export const KIND_LABEL: Record<CommentKind, string> = {
  video: 'Kommentar',
  reply: 'Antwort',
  post: 'Community-Post',
  playlist: 'Playlist',
}

export const STATUS_LABEL: Record<CommentStatus, string> = {
  ok: 'OK',
  pending: 'Nicht abgerufen',
  unavailable: 'Nicht verfügbar',
  unsupported: 'Keine Likes verfügbar',
  error: 'Fehler beim Abruf',
}

export const STATUS_HINT: Record<CommentStatus, string> = {
  ok: '',
  pending: 'Likes wurden nicht über die API abgerufen.',
  unavailable: 'Die API kennt den Kommentar nicht (mehr): gelöscht, privat oder zur Überprüfung zurückgehalten.',
  unsupported: 'Die YouTube-API liefert für Kommentare unter Community-Posts und Playlists keine Daten.',
  error: 'Der Abruf ist fehlgeschlagen. Ein neuer Durchlauf kann helfen.',
}

export type ErrorMessage = { title: string; hint: string }

export const API_ERROR_MESSAGE: Record<YouTubeErrorCode, ErrorMessage> = {
  keyInvalid: {
    title: 'Der API-Key ist ungültig.',
    hint: 'Prüfe, ob du den Key vollständig kopiert hast, oder erstelle in der Google Cloud Console einen neuen.',
  },
  keyRestricted: {
    title: 'Der API-Key darf diese API nicht verwenden.',
    hint: 'In der Cloud Console unter „APIs & Services“ → „Credentials“ beim Key unter „API restrictions“ die YouTube Data API v3 erlauben. Bei „Application restrictions: Websites“ muss diese Adresse freigegeben sein.',
  },
  apiNotEnabled: {
    title: 'Die YouTube Data API v3 ist für dieses Projekt nicht aktiviert.',
    hint: 'In der Google Cloud Console unter „APIs & Services“ → „Library“ die YouTube Data API v3 mit „Enable“ aktivieren und ein paar Minuten warten.',
  },
  quotaExceeded: {
    title: 'Das Tageskontingent der API ist aufgebraucht.',
    hint: 'Das Kontingent wird um Mitternacht pazifischer Zeit zurückgesetzt (meist 9 Uhr deutscher Zeit). Bis dahin kannst du mit dem Teilergebnis weitermachen.',
  },
  rateLimited: {
    title: 'Zu viele Anfragen in kurzer Zeit.',
    hint: 'Warte einen Moment und versuche es dann erneut.',
  },
  badRequest: {
    title: 'YouTube hat die Anfrage abgelehnt.',
    hint: 'Versuche es erneut. Wenn der Fehler bleibt, ist vermutlich eine Kommentar-ID ungültig.',
  },
  server: {
    title: 'Die YouTube-API antwortet gerade mit Fehlern.',
    hint: 'Das liegt bei Google. Versuche es in ein paar Minuten erneut.',
  },
  network: {
    title: 'Keine Verbindung zur YouTube-API.',
    hint: 'Prüfe deine Internetverbindung und ob ein Adblocker googleapis.com blockiert.',
  },
  aborted: {
    title: 'Abgebrochen.',
    hint: 'Du kannst mit dem bisherigen Teilergebnis weitermachen oder neu starten.',
  },
}
