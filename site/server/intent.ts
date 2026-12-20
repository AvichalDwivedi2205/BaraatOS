// Model calls may request one of these zero-argument reads. The authenticated
// Worker supplies the scope, subjects and all values after validating the name.
const common = [
  'pickup',
  'train',
  'hotel',
  'seat',
  'schedule',
  'venue',
  'rsvp',
  'history',
  'other',
] as const
const tools = {
  guest: [...common, 'delay', 'contact'],
  organizer: [...common, 'budget', 'pending', 'options', 'guests', 'impact'],
} as const
export type Intent = (typeof tools)[keyof typeof tools][number]
export type Language = 'en' | 'hi' | 'hinglish'
export function language(s: string): Language {
  if (/\p{Script=Devanagari}/u.test(s)) return 'hi'
  if (
    /\b(kya|kahan|kahaan|kidhar|kaun|kaunsi|kab|kitne|kitna|kitni|meri|mera|mere|mujhe|aayegi|ayegi|pehle|pahle|hai|hain|abhi|batao|bacha|kaise|chahiye|aaj|jaana|baithna|milna)\b/i.test(
      s,
    )
  )
    return 'hinglish'
  return 'en'
}

export function provider(config: unknown, path: '/intent' | '/wording', body: object) {
  const { ASSISTANT_URL: url, ASSISTANT_TOKEN: token } = (config || {}) as Record<string, string>
  if (!url || !token || !/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) return
  return fetch(url + path, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(7800),
  })
}

export function redact(values: (string | undefined)[]) {
  const words = new Set(values.flatMap((x) => x?.toLowerCase().match(/[\p{L}\p{M}]+/gu) || []))
  return (s: string) =>
    s
      .slice(0, 400)
      .replace(/\S+@\S+|https?:\/\/\S+|[\d+][\d ().-]*/gi, '[value]')
      .replace(/[\p{L}\p{M}]+/gu, (x) => (words.has(x.toLowerCase()) ? '[name]' : x))
}

export async function classify(
  role: 'guest' | 'organizer',
  question: string,
  previous = '',
  config?: unknown,
): Promise<Intent | undefined> {
  try {
    const response = await provider(config, '/intent', { role, question, previous })
    if (!response?.ok) return
    const { intent } = (await response.json()) as { intent: Intent }
    return (tools[role] as readonly string[]).includes(intent) ? intent : undefined
  } catch {
    return
  }
}
