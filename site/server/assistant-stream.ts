import { provider, type Intent } from './intent'

const labels = {
  pending: 'Check pending decisions',
  impact: 'Compare cab and venue costs',
  pickup: 'Check pickup',
  hotel: 'Check hotel stay',
  train: 'Check train arrival',
  seat: 'Find assigned seat',
  schedule: 'Read the schedule',
  venue: 'Check the venue',
  rsvp: 'Check RSVP',
  delay: 'Check delay reporting',
  contact: 'Find host contact',
  history: 'Read latest updates',
  budget: 'Check remaining budget',
  guests: 'Check guest list',
  options: 'Compare alternatives',
  other: 'Check available information',
} satisfies Record<Intent, string>

type Progress = { type: 'tool'; name: Intent; label: string; status: 'running' | 'done' | 'error' }
type Phrase = { forms: string[]; values: Record<string, string> }
type ScheduleCard = { kind: 'schedule'; eventId?: string }
export type GuestCard = ScheduleCard | { kind: 'seat'; eventId: string } | { kind: 'trip' }
type HostCard = ScheduleCard | { kind: 'impact'; impactId: string } | { kind: 'budget' } | { kind: 'pending' }
type Answer = { text: string; mode?: string; view?: GuestCard | HostCard }
type Data = Answer | { answer: Answer }

export class AssistantRun {
  phrase?: Phrase
  constructor(private publish: (message: Progress) => void = () => {}) {}
  async read<T>(name: Intent, work: () => T | Promise<T>): Promise<T> {
    const event = { type: 'tool' as const, name, label: labels[name] }
    this.publish({ ...event, status: 'running' })
    try {
      const result = await work()
      this.publish({ ...event, status: 'done' })
      return result
    } catch (e) {
      this.publish({ ...event, status: 'error' })
      throw e
    }
  }

  // Forms contain only static wording. Values never leave the Worker.
  phraseFor(forms: string[], values: Record<string, string>) {
    this.phrase = { forms, values }
    return fill(forms[0], values)
  }
}

function fill(template: string, values: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (_, key) => values[key])
}

async function* textDeltas(response: Response) {
  if (!response.ok || !response.body) return
  const reader = response.body.getReader(),
    decoder = new TextDecoder()
  let pending = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) return
      pending += decoder.decode(value, { stream: true })
      if (pending.length > 8192) return
      const lines = pending.split('\n')
      pending = lines.pop()!
      for (const line of lines) {
        const event = JSON.parse(line)
        if (event.done || event.error) return
        if (typeof event.text === 'string') yield event.text
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

// Validate each streamed prefix against the allowed grammar before releasing
// any text, including when a slot or Unicode character spans network chunks.
// After a provider failure complete the last valid form locally.
async function* verified(phrase: Phrase, config: unknown) {
  const { forms, values } = phrase
  let template = forms[0],
    prefix = '',
    sent = ''
  try {
    const response = await provider(config, '/wording', { forms })
    if (response)
      for await (const text of textDeltas(response)) {
        const match = forms.find((form) => form.startsWith(prefix + text))
        if (!match) break
        template = match
        prefix += text
        const result = fill(prefix.replace(/\{[^}]*$/, ''), values)
        if (result.length > sent.length) yield result.slice(sent.length)
        sent = result
      }
  } catch {
    // The verified local answer remains usable if the model is unavailable.
  }
  const suffix = fill(template, values).slice(sent.length)
  if (suffix) yield suffix
}

const headers = { 'Cache-Control': 'private, no-store, no-transform', 'Referrer-Policy': 'no-referrer' }
type Recheck = () => Promise<Response | undefined>

export async function assistantResponse(
  request: Request,
  config: unknown,
  run: (context: AssistantRun) => Promise<Data>,
  recheck: Recheck,
): Promise<Response> {
  if (!request.headers.get('accept')?.includes('application/x-ndjson')) {
    const data = await run(new AssistantRun())
    return (await recheck()) || Response.json(data, { headers })
  }
  const encoder = new TextEncoder()
  let closed = false
  const stream = new ReadableStream({
    async start(controller) {
      const send = (message: object) => {
        if (!closed) controller.enqueue(encoder.encode(JSON.stringify(message) + '\n'))
      }
      const valid = async () => {
        if (closed) return false
        const denied = await recheck()
        if (!denied) return true
        send({ type: 'error', error: ((await denied.json()) as { error: string }).error })
        return false
      }
      try {
        const context = new AssistantRun(send)
        const data = await run(context)
        const answer = 'answer' in data ? data.answer : data
        if (!(await valid())) return
        // Cards resolve against the client's scoped, versioned plan. No records
        // or model-provided markup cross this channel.
        if (answer.view) send({ type: 'view', view: answer.view })
        if (context.phrase && answer.mode === 'vertex') {
          let complete = ''
          for await (const text of verified(context.phrase, config)) {
            if (!(await valid())) return
            complete += text
            send({ type: 'delta', text })
          }
          answer.text = complete
        } else send({ type: 'delta', text: answer.text })
        if (await valid()) send({ type: 'result', data })
      } catch {
        send({ type: 'error', error: 'Unable to verify the latest plan. Please try again.' })
      } finally {
        if (!closed) controller.close()
      }
    },
    cancel() {
      closed = true
    },
  })
  return new Response(stream, {
    headers: { ...headers, 'Content-Type': 'application/x-ndjson; charset=utf-8' },
  })
}
