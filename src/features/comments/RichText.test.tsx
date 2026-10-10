import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TextSegment } from '../../model/types'
import { RichText } from './RichText'

function render(segments: TextSegment[]): string {
  return renderToStaticMarkup(<RichText segments={segments} fallback="" />)
}

describe('RichText', () => {
  it('renders a valid emoji as an image', () => {
    const html = render([{ type: 'emoji', url: 'https://yt3.googleusercontent.com/e.png' }])
    expect(html).toContain('<img src="https://yt3.googleusercontent.com/e.png"')
  })

  it('renders an emoji without URL as a placeholder', () => {
    const html = render([{ type: 'emoji' }])
    expect(html).not.toContain('<img')
    expect(html).toContain('aria-label="Emoji nicht verfügbar"')
  })

  it('never uses an invalid stored emoji URL as image source', () => {
    // Comments imported before the parser fix may still hold the raw Takeout value.
    const html = render([{ type: 'emoji', url: 'Failed to get emoji URL' }])
    expect(html).not.toContain('<img')
    expect(html).not.toContain('Failed to get emoji URL')
  })

  it('renders a link with an invalid stored URL as plain text', () => {
    const html = render([{ type: 'link', text: 'click', url: 'javascript:alert(1)' }])
    expect(html).toBe('click')
  })
})
