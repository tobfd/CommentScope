import { describe, expect, it } from 'vitest'
import { parseCommentText } from './commentText'

describe('parseCommentText', () => {
  it('parses a single plain text segment', () => {
    expect(parseCommentText('{"text":"hello 🎉"}')).toEqual({
      text: 'hello 🎉',
      segments: [{ type: 'text', text: 'hello 🎉' }],
      parsed: true,
    })
  })

  it('maps every known segment type', () => {
    const raw = [
      '{"text":"@handle","mention":{"externalChannelId":"UC1"}}',
      '{"text":" see "}',
      '{"text":"127.0.0.1","link":{"linkUrl":"http://127.0.0.1/"}}',
      '{"text":"a title","videoLink":{"externalVideoId":"vid1"}}',
      '{"text":"#tag","hashtag":{"hashtag":"tag"}}',
      '{"text":"","emoji":{"customEmojiUrl":"https://example.invalid/e.png"}}',
    ].join(',')

    const result = parseCommentText(raw)

    expect(result.parsed).toBe(true)
    expect(result.segments).toEqual([
      { type: 'mention', text: '@handle', channelId: 'UC1' },
      { type: 'text', text: ' see ' },
      { type: 'link', text: '127.0.0.1', url: 'http://127.0.0.1/' },
      { type: 'videoLink', text: 'a title', videoId: 'vid1' },
      { type: 'hashtag', text: '#tag', tag: 'tag' },
      { type: 'emoji', url: 'https://example.invalid/e.png' },
    ])
    expect(result.text).toBe('@handle see 127.0.0.1a title#tag')
  })

  it('strips zero-width spaces and drops segments that become empty', () => {
    const result = parseCommentText('{"text":"\u200B"},{"text":"a\u200Bb"}')
    expect(result.segments).toEqual([{ type: 'text', text: 'ab' }])
    expect(result.text).toBe('ab')
  })

  it('keeps quotes, commas and newlines from JSON escapes', () => {
    const result = parseCommentText('{"text":"say \\"hi\\", then\\nbye"}')
    expect(result.text).toBe('say "hi", then\nbye')
  })

  it('degrades unknown segment types to plain text', () => {
    const result = parseCommentText('{"text":"new thing","somethingNew":{"x":1}}')
    expect(result.segments).toEqual([{ type: 'text', text: 'new thing' }])
  })

  it('returns empty text for an empty value', () => {
    expect(parseCommentText('')).toEqual({ text: '', segments: [], parsed: true })
  })

  it.each([
    ['invalid JSON', 'not json at all'],
    ['truncated JSON', '{"text":"cut off'],
    ['JSON that is not a segment list', '"just a string"'],
    ['a number', '42'],
  ])('falls back to the raw string for %s', (_, raw) => {
    const result = parseCommentText(raw)
    expect(result.parsed).toBe(false)
    expect(result.text).toBe(raw)
    expect(result.segments).toEqual([{ type: 'text', text: raw }])
  })
})
