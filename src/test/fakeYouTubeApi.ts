// In-memory stand-in for the YouTube Data API, for unit tests only. No real key or network.
import type {
  CommentResource,
  CommentThreadResource,
  Endpoint,
  FetchFn,
  VideoResource,
} from '../api/youtubeClient'

export const TEST_KEY = 'TEST-KEY-not-a-real-key'

export type FakeData = {
  comments?: CommentResource[]
  commentThreads?: CommentThreadResource[]
  videos?: VideoResource[]
}

export type FakeCall = {
  endpoint: Endpoint
  ids: string[]
  params: URLSearchParams
  url: string
}

/** Return a Response to override the default behaviour, throw to simulate a network error. */
export type FakeHandler = (call: FakeCall, callIndex: number) => Response | undefined

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

/** Builds a Google-style error response. */
export function googleError(
  status: number,
  reason: string,
  options: { message?: string; detailReason?: string } = {},
): Response {
  return jsonResponse(status, {
    error: {
      code: status,
      message: options.message ?? reason,
      errors: [{ reason, domain: 'youtube' }],
      ...(options.detailReason
        ? { details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: options.detailReason }] }
        : {}),
    },
  })
}

export function fakeYouTubeApi(data: FakeData = {}, handler?: FakeHandler) {
  const calls: FakeCall[] = []

  const fetch: FetchFn = async (url) => {
    const parsed = new URL(url)
    const endpoint = parsed.pathname.split('/').pop() as Endpoint
    const ids = (parsed.searchParams.get('id') ?? '').split(',').filter(Boolean)
    const call: FakeCall = { endpoint, ids, params: parsed.searchParams, url }
    calls.push(call)

    const override = handler?.(call, calls.length - 1)
    if (override) return override

    const table: { id: string }[] = data[endpoint] ?? []
    const items = ids.flatMap((id) => table.filter((item) => item.id === id))
    return jsonResponse(200, { kind: `youtube#${endpoint}ListResponse`, items })
  }

  return { fetch, calls }
}
