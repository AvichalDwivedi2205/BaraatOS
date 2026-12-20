import type { Action, ActionResult, Portfolio, Wedding } from '@/lib/types'

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function request<T>(url: string, body?: object, keepalive = false): Promise<T> {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json', 'x-baraat': '1' } : undefined,
    body: body && JSON.stringify(body),
    cache: 'no-store',
    keepalive,
  })
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null
  if (!response.ok || !data) {
    throw new RequestError(response.status, data?.error || 'Could not load the latest plan. Try again.')
  }
  return data
}

export function readPortfolio(previous?: Portfolio) {
  const since = previous
    ? '&since=' +
      encodeURIComponent(JSON.stringify(previous.versions)) +
      '&as=' +
      encodeURIComponent(previous.user.id)
    : ''
  return request<Portfolio | { unchanged: true }>('/api/host?portfolio=1' + since)
}

export function writeWedding(snapshot: Portfolio, id: string, action: Action) {
  return request<{ wedding: Wedding; version: number; result?: ActionResult }>('/api/host', {
    wedding: id,
    version: snapshot.versions[id],
    action,
  })
}

// A changed set of accessible weddings also changes which conversations may be displayed.
export function accessKey(portfolio: Portfolio) {
  return JSON.stringify([portfolio.user.id, Object.keys(portfolio.versions).sort()])
}
