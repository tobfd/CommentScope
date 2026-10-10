// Chart colors. Mirrors the tokens in index.css: SVG presentation attributes (fill/stroke)
// cannot reliably resolve CSS custom properties, so the values are duplicated here.
export const CHART = {
  bar: 'oklch(0.72 0.17 42)', // --color-accent
  barHover: 'oklch(0.78 0.15 45)',
  grid: 'oklch(0.29 0.009 265)', // --color-line
  axis: 'oklch(0.58 0.012 265)', // --color-faint
  label: 'oklch(0.74 0.012 265)', // --color-muted
  cursor: 'oklch(0.235 0.008 265 / 0.6)', // --color-raised
} as const

export const TICK = { fill: CHART.axis, fontSize: 11 } as const
