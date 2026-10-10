// Read-only YouTube Data API v3 client (API key only, no OAuth). See SPEC.md §3.2.

const BASE_URL = 'https://www.googleapis.com/youtube/v3'

/** Max IDs per request for all list endpoints used here. */
export const BATCH_SIZE = 50

export type Endpoint = 'comments' | 'commentThreads' | 'videos'

export type YouTubeErrorCode =
  | 'keyInvalid'
  | 'keyRestricted'
  | 'apiNotEnabled'
  | 'quotaExceeded'
  | 'rateLimited'
  | 'badRequest'
  | 'server'
  | 'network'
  | 'aborted'

/** Errors that make every further request pointless; the caller should stop the run. */
const FATAL_CODES: ReadonlySet<YouTubeErrorCode> = new Set([
  'keyInvalid',
  'keyRestricted',
  'apiNotEnabled',
  'quotaExceeded',
  'rateLimited',
  'network',
  'aborted',
])

export class YouTubeApiError extends Error {
  readonly code: YouTubeErrorCode
  readonly endpoint: Endpoint
  readonly status?: number
  readonly reason?: string

  constructor(
    code: YouTubeErrorCode,
    endpoint: Endpoint,
    message: string,
    details: { status?: number; reason?: string } = {},
  ) {
    super(message)
    this.name = 'YouTubeApiError'
    this.code = code
    this.endpoint = endpoint
    this.status = details.status
    this.reason = details.reason
  }

  get fatal(): boolean {
    return FATAL_CODES.has(this.code)
  }
}

// Response shapes, reduced to the fields requested via `fields=`.

export type CommentResource = {
  id: string
  snippet?: { likeCount?: number; publishedAt?: string; updatedAt?: string }
}

export type CommentThreadResource = {
  id: string
  snippet?: { totalReplyCount?: number }
}

type Thumbnail = { url?: string }

export type VideoResource = {
  id: string
  snippet?: {
    title?: string
    channelId?: string
    channelTitle?: string
    thumbnails?: Partial<Record<'default' | 'medium' | 'high' | 'standard' | 'maxres', Thumbnail>>
  }
  statistics?: { viewCount?: string }
}

type ListResponse<T> = { items?: T[] }

type EndpointConfig = { part: string; fields: string }

const ENDPOINTS: Record<Endpoint, EndpointConfig> = {
  comments: {
    part: 'snippet',
    fields: 'items(id,snippet(likeCount,publishedAt,updatedAt))',
  },
  commentThreads: {
    part: 'snippet',
    fields: 'items(id,snippet(totalReplyCount))',
  },
  videos: {
    part: 'snippet,statistics',
    fields: 'items(id,snippet(title,channelId,channelTitle,thumbnails),statistics(viewCount))',
  },
}

export type BatchUpdate<T> = {
  /** IDs requested in this batch. */
  ids: string[]
  /** Items returned for this batch, keyed by ID. IDs missing here were not returned. */
  items: Map<string, T>
  /** IDs of this batch that could not be fetched (non-fatal error). */
  failed: Map<string, YouTubeApiError>
  /** IDs processed so far, including this batch. */
  done: number
  total: number
}

export type ListOptions<T> = {
  /** Called after every batch, so partial results survive a later fatal error. */
  onBatch?: (update: BatchUpdate<T>) => void
}

export type ListResult<T> = {
  items: Map<string, T>
  failed: Map<string, YouTubeApiError>
}

export type FetchFn = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>

export type YouTubeClientOptions = {
  apiKey: string
  /** Injectable for tests. Defaults to the global `fetch`. */
  fetch?: FetchFn
  /** Injectable for tests. Defaults to `setTimeout`. */
  sleep?: (ms: number) => Promise<void>
  /** Retries per request on 5xx and network errors. */
  maxRetries?: number
  /** First backoff delay; doubles per retry. */
  retryBaseMs?: number
  signal?: AbortSignal
}

export type YouTubeClient = {
  /** Number of requests sent so far; every list call costs 1 unit. */
  readonly quotaUsed: number
  listComments(ids: readonly string[], options?: ListOptions<CommentResource>): Promise<ListResult<CommentResource>>
  listCommentThreads(
    ids: readonly string[],
    options?: ListOptions<CommentThreadResource>,
  ): Promise<ListResult<CommentThreadResource>>
  listVideos(ids: readonly string[], options?: ListOptions<VideoResource>): Promise<ListResult<VideoResource>>
}

export function chunk<T>(values: readonly T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < values.length; i += size) chunks.push(values.slice(i, i + size))
  return chunks
}

type GoogleErrorBody = {
  error?: {
    message?: string
    errors?: { reason?: string }[]
    details?: { reason?: string }[]
  }
}

/** Maps a non-2xx Google API response to an error code. */
export function classifyError(status: number, body: unknown): { code: YouTubeErrorCode; reason?: string; message?: string } {
  const error = (body as GoogleErrorBody | null)?.error
  const reasons = [
    ...(error?.errors ?? []).map((e) => e.reason),
    ...(error?.details ?? []).map((d) => d.reason),
  ].filter((r): r is string => typeof r === 'string')
  const has = (...candidates: string[]) => candidates.find((c) => reasons.includes(c))
  const message = error?.message

  const keyInvalid = has('keyInvalid', 'API_KEY_INVALID', 'keyExpired', 'API_KEY_EXPIRED')
  if (keyInvalid) return { code: 'keyInvalid', reason: keyInvalid, message }

  const restricted = has(
    'ipRefererBlocked',
    'API_KEY_SERVICE_BLOCKED',
    'API_KEY_HTTP_REFERRER_BLOCKED',
    'API_KEY_IP_ADDRESS_BLOCKED',
    'API_KEY_ANDROID_APP_BLOCKED',
    'API_KEY_IOS_APP_BLOCKED',
  )
  if (restricted) return { code: 'keyRestricted', reason: restricted, message }

  const notEnabled = has('accessNotConfigured', 'SERVICE_DISABLED')
  if (notEnabled) return { code: 'apiNotEnabled', reason: notEnabled, message }

  const quota = has('quotaExceeded', 'dailyLimitExceeded')
  if (quota) return { code: 'quotaExceeded', reason: quota, message }

  const rate = has('rateLimitExceeded', 'userRateLimitExceeded', 'RATE_LIMIT_EXCEEDED')
  if (rate) return { code: 'rateLimited', reason: rate, message }

  if (status >= 500) return { code: 'server', reason: reasons[0], message }
  return { code: 'badRequest', reason: reasons[0], message }
}

const ERROR_TEXT: Record<YouTubeErrorCode, string> = {
  keyInvalid: 'API key is invalid',
  keyRestricted: 'API key is restricted and may not call this API',
  apiNotEnabled: 'YouTube Data API v3 is not enabled for this key',
  quotaExceeded: 'daily API quota exceeded',
  rateLimited: 'API rate limit exceeded',
  badRequest: 'request rejected',
  server: 'YouTube API server error',
  network: 'network error',
  aborted: 'request aborted',
}

function isAbortError(e: unknown): boolean {
  return e instanceof Error && e.name === 'AbortError'
}

export function createYouTubeClient(options: YouTubeClientOptions): YouTubeClient {
  const {
    apiKey,
    fetch: fetchFn = (url, init) => globalThis.fetch(url, init),
    sleep = (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    maxRetries = 3,
    retryBaseMs = 500,
    signal,
  } = options
  let quotaUsed = 0

  /** Removes the key from any text that might end up in logs or the UI. */
  const redact = (text: string): string => (apiKey ? text.split(apiKey).join('***') : text)

  const fail = (
    code: YouTubeErrorCode,
    endpoint: Endpoint,
    detail?: string,
    extra: { status?: number; reason?: string } = {},
  ): YouTubeApiError => {
    const text = `${endpoint}.list: ${ERROR_TEXT[code]}${detail ? ` (${detail})` : ''}`
    return new YouTubeApiError(code, endpoint, redact(text), extra)
  }

  async function request<T>(endpoint: Endpoint, ids: readonly string[]): Promise<T[]> {
    const { part, fields } = ENDPOINTS[endpoint]
    const params = new URLSearchParams({ part, id: ids.join(','), fields, key: apiKey })
    const url = `${BASE_URL}/${endpoint}?${params.toString()}`

    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw fail('aborted', endpoint)
      const retry = attempt < maxRetries
      let response: Response
      quotaUsed++
      try {
        response = await fetchFn(url, { signal })
      } catch (e) {
        if (isAbortError(e) || signal?.aborted) throw fail('aborted', endpoint)
        if (retry) {
          await sleep(backoff(attempt))
          continue
        }
        // Deliberately no `cause`: the original error may contain the request URL with the key.
        throw fail('network', endpoint, e instanceof Error ? e.message : String(e))
      }

      if (response.ok) {
        try {
          const body = (await response.json()) as ListResponse<T>
          return body.items ?? []
        } catch {
          // Truncated or non-JSON success body: treat like a server error.
          if (retry) {
            await sleep(backoff(attempt))
            continue
          }
          throw fail('server', endpoint, 'invalid JSON response', { status: response.status })
        }
      }

      let body: unknown = null
      try {
        body = await response.json()
      } catch {
        // Non-JSON error body; classify by status only.
      }
      const { code, reason, message } = classifyError(response.status, body)
      if (code === 'server' && retry) {
        await sleep(backoff(attempt))
        continue
      }
      throw fail(code, endpoint, message ?? `HTTP ${response.status}`, { status: response.status, reason })
    }
  }

  function backoff(attempt: number): number {
    const delay = retryBaseMs * 2 ** attempt
    return delay + Math.random() * retryBaseMs * 0.5
  }

  /**
   * Fetches one batch. A non-fatal 4xx on a multi-ID batch is usually caused by a single
   * bad ID, so the batch is split until the culprit is isolated.
   */
  async function fetchBatch<T extends { id: string }>(
    endpoint: Endpoint,
    ids: readonly string[],
  ): Promise<ListResult<T>> {
    try {
      const items = await request<T>(endpoint, ids)
      return { items: new Map(items.map((item) => [item.id, item])), failed: new Map() }
    } catch (e) {
      if (!(e instanceof YouTubeApiError) || e.fatal) throw e
      if (e.code === 'badRequest' && ids.length > 1) {
        const middle = Math.ceil(ids.length / 2)
        const [left, right] = [
          await fetchBatch<T>(endpoint, ids.slice(0, middle)),
          await fetchBatch<T>(endpoint, ids.slice(middle)),
        ]
        return {
          items: new Map([...left.items, ...right.items]),
          failed: new Map([...left.failed, ...right.failed]),
        }
      }
      return { items: new Map(), failed: new Map(ids.map((id) => [id, e])) }
    }
  }

  async function list<T extends { id: string }>(
    endpoint: Endpoint,
    ids: readonly string[],
    options: ListOptions<T> = {},
  ): Promise<ListResult<T>> {
    const unique = [...new Set(ids)]
    const result: ListResult<T> = { items: new Map(), failed: new Map() }
    let done = 0
    for (const batch of chunk(unique, BATCH_SIZE)) {
      const { items, failed } = await fetchBatch<T>(endpoint, batch)
      for (const [id, item] of items) result.items.set(id, item)
      for (const [id, error] of failed) result.failed.set(id, error)
      done += batch.length
      options.onBatch?.({ ids: batch, items, failed, done, total: unique.length })
    }
    return result
  }

  return {
    get quotaUsed() {
      return quotaUsed
    },
    listComments: (ids, opts) => list('comments', ids, opts),
    listCommentThreads: (ids, opts) => list('commentThreads', ids, opts),
    listVideos: (ids, opts) => list('videos', ids, opts),
  }
}
