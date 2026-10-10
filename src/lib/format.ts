const LOCALE = 'de-DE'

const numberFormat = new Intl.NumberFormat(LOCALE)
const decimalFormat = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const compactDecimalFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 })
const percentFormat = new Intl.NumberFormat(LOCALE, { style: 'percent', maximumFractionDigits: 0 })

export function formatNumber(value: number): string {
  return numberFormat.format(value)
}

/** Up to one decimal, e.g. "8,9" or "1". */
export function formatCompactDecimal(value: number): string {
  return compactDecimalFormat.format(value)
}

export function formatDecimal(value: number): string {
  return decimalFormat.format(value)
}

/** `ratio` is 0..1. */
export function formatPercent(ratio: number): string {
  return percentFormat.format(ratio)
}

/** Full date and time in the viewer's local time zone, e.g. "09.10.2026, 15:13". */
export function formatDateTime(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso))
}

/** Month and year, e.g. "Mai 2023". */
export function formatMonth(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(LOCALE, { month: 'short', year: 'numeric', timeZone }).format(new Date(iso))
}

const relativeFormat = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' })

const RELATIVE_STEPS: [limitSeconds: number, unit: Intl.RelativeTimeFormatUnit, seconds: number][] = [
  [45 * 60, 'minute', 60],
  [22 * 3600, 'hour', 3600],
  [26 * 86400, 'day', 86400],
  [320 * 86400, 'month', 30 * 86400],
  [Infinity, 'year', 365 * 86400],
]

/** "gerade eben", "vor 5 Minuten", "gestern", "vor 3 Tagen", … relative to `now`. */
export function formatRelative(iso: string, now: Date = new Date()): string {
  const seconds = (Date.parse(iso) - now.getTime()) / 1000
  if (Math.abs(seconds) < 45) return 'gerade eben'
  for (const [limit, unit, size] of RELATIVE_STEPS) {
    if (Math.abs(seconds) < limit) return relativeFormat.format(Math.round(seconds / size), unit)
  }
  return relativeFormat.format(Math.round(seconds / (365 * 86400)), 'year')
}
