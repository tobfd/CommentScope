import { Fragment } from 'react'
import { channelUrl, hashtagUrl, safeExternalUrl, videoUrl } from '../../lib/links'
import type { TextSegment } from '../../model/types'

const LINK = 'text-accent underline-offset-2 hover:underline'

function ExternalLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>
      {children}
    </a>
  )
}

function Segment({ segment }: { segment: TextSegment }) {
  switch (segment.type) {
    case 'text':
      return segment.text
    case 'mention':
      return <ExternalLink href={channelUrl(segment.channelId)}>{segment.text}</ExternalLink>
    case 'hashtag':
      return <ExternalLink href={hashtagUrl(segment.tag)}>{segment.text}</ExternalLink>
    case 'videoLink':
      return <ExternalLink href={videoUrl(segment.videoId)}>{segment.text}</ExternalLink>
    case 'link': {
      const href = safeExternalUrl(segment.url)
      return href ? <ExternalLink href={href}>{segment.text || href}</ExternalLink> : segment.text
    }
    case 'emoji':
      return (
        <img
          src={segment.url}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="inline-block size-[1.25em] align-[-0.25em]"
        />
      )
  }
}

/** Renders comment segments as rich text; falls back to the flattened text. */
export function RichText({ segments, fallback }: { segments: TextSegment[]; fallback: string }) {
  if (segments.length === 0) return fallback
  return segments.map((segment, i) => (
    <Fragment key={i}>
      <Segment segment={segment} />
    </Fragment>
  ))
}
