import { Rectangle, type BarShapeProps, type TooltipContentProps } from 'recharts'
import { CHART } from './chartTheme'

/** Typed helper: pulls the hovered data row out of Recharts' tooltip props. */
export function hoveredRow<T>(props: TooltipContentProps): T | undefined {
  if (!props.active) return undefined
  return props.payload?.[0]?.payload as T | undefined
}

/** Bar with rounded data-end; hatched and outlined when its row has `lowSample: true`. */
export function sampleAwareBar(hatchId: string) {
  return function SampleAwareBar(props: BarShapeProps) {
    const low = (props.payload as { lowSample?: boolean } | undefined)?.lowSample === true
    return (
      <Rectangle
        {...props}
        radius={[4, 4, 0, 0]}
        fill={low ? `url(#${hatchId})` : CHART.bar}
        stroke={low ? CHART.bar : 'none'}
        strokeOpacity={low ? 0.6 : 0}
        strokeDasharray={low ? '3 2' : undefined}
      />
    )
  }
}

/** Removes characters React's useId may produce that are awkward inside `url(#…)`. */
export function svgId(id: string): string {
  return `p${id.replace(/[^a-zA-Z0-9_-]/g, '')}`
}
