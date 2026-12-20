// Only a terminal result is usable as an answer. Activity and draft text are
// transient, and must be discarded if a revision check fails or the stream ends.
export type Tool = { name: string; label: string; status: 'running' | 'done' | 'error' }
export type AssistantView = {
  kind: 'impact' | 'budget' | 'seat' | 'trip' | 'pending' | 'schedule'
  impactId?: string
  eventId?: string
}
export type Progress = { text: string; tools: Tool[]; view?: AssistantView }
export const emptyProgress: Progress = { text: '', tools: [] }

export class AssistantError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
  }
}
const interrupted = 'The reply was interrupted. Please try again.'

export async function readReply<T extends object>(
  response: Response,
  update: (progress: Progress) => void,
): Promise<{ data: T; tools: Tool[] }> {
  if (!response.ok || !response.headers.get('content-type')?.includes('application/x-ndjson')) {
    const value = (await response.json().catch(() => null)) as (T & { error?: string }) | null
    if (!response.ok || !value || value.error)
      throw new AssistantError(value?.error || interrupted, response.status)
    return { data: value, tools: [] }
  }
  if (!response.body) throw new AssistantError(interrupted)
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let progress = emptyProgress
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = done ? '' : lines.pop()!
      if (buffer.length > 400000) throw new AssistantError(interrupted)
      for (const line of lines) {
        if (!line.trim()) continue
        const event = JSON.parse(line)
        if (event?.type === 'error')
          throw new AssistantError(typeof event.error === 'string' ? event.error : interrupted)
        if (event?.type === 'result' && event.data && typeof event.data === 'object') {
          return { data: event.data as T, tools: progress.tools.filter((tool) => tool.status !== 'running') }
        }
        if (
          event?.type === 'view' &&
          ['impact', 'budget', 'seat', 'trip', 'pending', 'schedule'].includes(event.view?.kind)
        ) {
          const { impactId, eventId } = event.view
          if (
            (impactId != null && typeof impactId !== 'string') ||
            (eventId != null && typeof eventId !== 'string')
          )
            throw new AssistantError(interrupted)
          progress = { ...progress, view: event.view }
        } else if (event?.type === 'delta' && typeof event.text === 'string') {
          progress = { ...progress, text: progress.text + event.text }
        } else if (
          event?.type === 'tool' &&
          typeof event.name === 'string' &&
          typeof event.label === 'string' &&
          ['running', 'done', 'error'].includes(event.status)
        ) {
          const tool: Tool = { name: event.name, label: event.label, status: event.status }
          const tools = [...progress.tools]
          const index = tools.findIndex((entry) => entry.name === tool.name && entry.status === 'running')
          if (index === -1) tools.push(tool)
          else tools[index] = tool
          progress = { ...progress, tools }
        } else throw new AssistantError(interrupted)
        update(progress)
      }
      if (done) throw new AssistantError(interrupted)
    }
  } catch (e) {
    update(emptyProgress)
    throw e instanceof AssistantError ? e : new AssistantError(interrupted)
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export async function streamReply<T extends object>(
  url: '/api/guest' | '/api/studio',
  body: object,
  controller: AbortController,
  update: (progress: Progress) => void,
) {
  const timeout = setTimeout(() => controller.abort(), 45000)
  try {
    const response = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'x-baraat': '1', Accept: 'application/x-ndjson' },
      body: JSON.stringify(body),
    })
    return await readReply<T>(response, update)
  } catch (e) {
    if (e instanceof AssistantError) throw e
    throw new AssistantError(
      controller.signal.aborted ? interrupted : 'Couldn’t connect. Check your connection and try again.',
    )
  } finally {
    clearTimeout(timeout)
  }
}
