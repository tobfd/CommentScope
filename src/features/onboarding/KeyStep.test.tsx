import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { KeyStep } from './KeyStep'

describe('KeyStep', () => {
  it('links the YouTube terms and the Google privacy policy (YouTube API Services policies)', () => {
    const html = renderToStaticMarkup(
      <KeyStep apiKey="" onChange={() => {}} test={{ kind: 'idle' }} onTest={() => {}} onForget={() => {}} remembered={false} />,
    )
    expect(html).toContain('href="https://www.youtube.com/t/terms"')
    expect(html).toContain('href="https://policies.google.com/privacy"')
  })
})
