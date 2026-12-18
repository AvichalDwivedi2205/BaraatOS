// All writes use these readers, including writes initiated by the demo controls.
// Never spread a request over a persisted record. Each field is opt-in.
export function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

export function textField(value: unknown, label: string, max = 100, optional = false) {
  if (optional && value == null) return ''
  requireThat(typeof value === 'string' && (optional || value.trim()), `Enter ${label}.`)
  const text = value.trim()
  requireThat(text.length <= max, `Keep ${label} under ${max + 1} characters.`)
  requireThat(!/[\u0000-\u001f\u007f]/.test(text), `Remove special characters from ${label}.`)
  return text
}

export function integer(value: unknown, label: string, low = 0, high = 10 ** 12) {
  requireThat(typeof value === 'number' && Number.isSafeInteger(value) && value >= low && value <= high,
    `Enter ${label} between ${low} and ${high}.`)
  return value
}

export function flag(value: unknown, label: string) {
  requireThat(typeof value === 'boolean', `Choose ${label}.`)
  return value
}

export function recordById<T extends { id: string }>(all: T[], id: unknown, label: string) {
  const item = all.find(record => record.id === id)
  requireThat(item, `Choose a valid ${label} for this wedding.`)
  return item
}

export function dateOnly(value: unknown, label: string) {
  const date = textField(value, label, 10)
  requireThat(/^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().startsWith(date), `Enter a valid ${label}.`)
  return date
}

// Input without an offset is a wall-clock time in Asia/Kolkata.
export function timestamp(value: unknown, label: string) {
  const time = textField(value, label, 32)
  requireThat(/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,3})?)?(Z|[+-]\d\d:\d\d)?$/.test(time),
    `Enter a valid date and time for ${label}.`)
  dateOnly(time.slice(0, 10), label)
  const instant = /(Z|[+-]\d\d:\d\d)$/.test(time) ? time : time + '+05:30'
  requireThat(Number.isFinite(Date.parse(instant)), `Enter a valid time for ${label}.`)
  return new Date(instant).toISOString()
}

export function shift(time: string, minutes: number) {
  return new Date(Date.parse(time) + minutes * 60_000).toISOString()
}

const numberFormat = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2,
})
export const money = (paise: number) => numberFormat.format(paise / 100)
export const newId = (prefix: string) => prefix + '-' + crypto.randomUUID()

export function intersects(start: string, end: string, otherStart: string, otherEnd: string) {
  return Date.parse(start) < Date.parse(otherEnd) && Date.parse(otherStart) < Date.parse(end)
}
