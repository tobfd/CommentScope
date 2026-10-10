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
