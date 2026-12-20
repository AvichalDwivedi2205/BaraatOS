import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readReply, type Progress } from '../components/Assistant/stream'

function stream(text: string) {
  const bytes = new TextEncoder().encode(text)
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
        controller.close()
      },
    }),
    { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' } },
  )
}
const lines = (...messages: object[]) => messages.map((message) => JSON.stringify(message)).join('\r\n')
const running = { type: 'tool', name: 'pickup', label: 'Check pickup', status: 'running' }
const done = { ...running, status: 'done' }

test('an invitation stream handles UTF-8 fragments, tool transitions and no trailing newline', async () => {
  const data = { view: { kind: 'trip' }, text: 'गेट 2 पर मिलें।', link: 'today', mode: 'lookup' }
  const seen: Progress[] = []
  const result = await readReply(
    stream(
      lines(
        running,
        done,
        { type: 'view', view: data.view },
        { type: 'delta', text: 'गेट 2 ' },
        { type: 'delta', text: 'पर मिलें।' },
        { type: 'result', data },
      ),
    ),
    (progress) => seen.push(progress),
  )
  assert.deepEqual(
    seen.map((entry) => entry.tools[0].status),
    ['running', 'done', 'done', 'done', 'done'],
  )
  assert.deepEqual(seen[2].view, data.view)
  assert.equal(seen[2].text, '')
  assert.equal(seen.at(-1)?.text, data.text)
  assert.deepEqual(result, { data, tools: [{ name: 'pickup', label: 'Check pickup', status: 'done' }] })
})

test('terminal organizer response controls actions, history and impact card identity', async () => {
  const data = {
    answer: { text: 'Choose Pink City Rides.', link: 'pending', key: 'trip-riyacab', impactId: 'impact-a' },
  }
  const received = await readReply(
    stream(lines({ type: 'delta', text: 'Partial answer', link: 'approve' }, { type: 'result', data })),
    (progress) => assert.equal('link' in progress, false),
  )
  assert.deepEqual(received, { data, tools: [] })
  const fallback = await readReply(Response.json(data), () => assert.fail('No synthetic activity for legacy JSON'))
  assert.deepEqual(fallback, received)
})

test('revoked, truncated and malformed streams erase transient text and never return actions', async () => {
  const partial = { type: 'delta', text: 'Old invitation' }
  for (const raw of [
    lines(
      done,
      { type: 'view', view: { kind: 'seat', eventId: 'ceremony' } },
      partial,
      { type: 'error', error: 'This invitation was revoked.' },
      { type: 'result', data: { link: 'today' } },
    ),
    lines(done, partial),
    lines(done, partial) + '\n{',
    lines(partial, { type: 'result' }),
  ]) {
    const seen: Progress[] = []
    await assert.rejects(
      readReply(stream(raw), (progress) => seen.push(progress)),
      /revoked|interrupted/,
    )
    assert.ok(seen.some((event) => event.text))
    assert.deepEqual(seen.at(-1), { tools: [], text: '' })
  }
  await assert.rejects(
    readReply(Response.json({ error: 'Expired' }, { status: 401 }), () => {}),
    /Expired/,
  )
})
