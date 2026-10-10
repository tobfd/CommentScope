import { createYouTubeClient, YouTubeApiError, type FetchFn } from './youtubeClient'

/** Any video ID works: a valid key gets a 200 even if the video does not exist. */
const PROBE_VIDEO_ID = 'dQw4w9WgXcQ'

export type KeyTestResult = { ok: true; quotaUsed: number } | { ok: false; error: YouTubeApiError; quotaUsed: number }

/** Checks a key with one cheap `videos.list` call (1 quota unit). */
export async function testApiKey(apiKey: string, options: { fetch?: FetchFn } = {}): Promise<KeyTestResult> {
  const client = createYouTubeClient({ apiKey, fetch: options.fetch, maxRetries: 1 })
  try {
    const { failed } = await client.listVideos([PROBE_VIDEO_ID])
    const error = failed.values().next().value
    if (error) return { ok: false, error, quotaUsed: client.quotaUsed }
    return { ok: true, quotaUsed: client.quotaUsed }
  } catch (e) {
    if (e instanceof YouTubeApiError) return { ok: false, error: e, quotaUsed: client.quotaUsed }
    throw e
  }
}
