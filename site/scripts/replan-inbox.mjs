// Read one Lambda queue message on stdin, authenticated only to the local
// Studio launcher. An operator or SQS consumer acknowledges after success.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const port = Number(process.env.STUDIO_PORT || 5249)
assert(Number.isInteger(port) && port > 1024 && port <= 65535)
const base = 'http://127.0.0.1:' + port
import { get } from 'node:http'
const cookie = await new Promise((resolve, reject) => {
  get(base + '/organizer', { headers: { 'sec-fetch-mode': 'navigate' } }, (res) => {
    res.resume()
    resolve(res.headers['set-cookie']?.find((v) => v.startsWith('studio_local='))?.split(';')[0])
  }).on('error', reject)
})
if (!cookie) throw Error('Start an isolated Studio rehearsal first.')
async function host(body) {
  const res = await fetch(base + '/api/host?portfolio=1', {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    headers: { cookie, 'content-type': 'application/json', 'x-baraat': '1' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) throw Error('Studio rejected this delivery (' + res.status + '). Do not acknowledge it.')
  return res.json()
}
const snapshot = await host()
const w = snapshot.list.find((w) => w.demo && w.code === 'mira' && snapshot.owners.includes(w.id))
assert(w, 'Select a rehearsal owned by the local organizer.')
if (process.argv[2] === 'scope') {
  console.log(JSON.stringify({ weddingId: w.id, revision: w.revision }))
} else {
  const detail = JSON.parse(readFileSync(0, 'utf8'))
  assert(detail.weddingId === w.id, 'Queue and rehearsal do not match.')
  const { result } = await host({
    wedding: w.id,
    version: snapshot.versions[w.id],
    action: { type: 'disruption', detail },
  })
  console.log(
    JSON.stringify({
      incidentId: detail.incidentId,
      kind: detail.kind,
      outcome: result.outcome,
      proposalId: result.proposalId,
    }),
  )
}
