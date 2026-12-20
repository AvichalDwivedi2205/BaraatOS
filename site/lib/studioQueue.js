import { money, time } from './format'
const by = (list, key) => list.find((i) => i.id === key)
const liveRequest = (p) => ['pending', 'failed', 'blocked'].includes(p.status)
const clockText = (stamp) => {
  if (!stamp) return ''
  const [h, m] = time(stamp).split(':')
  return (+h % 12 || 12) + ':' + m + (+h < 12 ? ' am' : ' pm')
}
const displayTimes = (value) =>
  value?.replace(/\b(\d\d):(\d\d)\b/g, (_, h, m) => (+h % 12 || 12) + ':' + m + (+h < 12 ? ' am' : ' pm'))
const isHandled = (a) =>
  Boolean(a.reference) || /^(Plan rejected|Decision resolved|Travel options declined)/.test(a.title)
function waitingForHost(w) {
  const tickets = []
  for (const p of w.proposals.filter(liveRequest)) {
    const event = by(w.events, p.eventId),
      from = by(w.halls, event.hallId),
      to = by(w.halls, p.hallId)
    const moved = to && to.id !== from.id,
      price = money(p.cost)
    const title = !to
      ? p.suggestedLimit
        ? 'Raise the ' + event.name.toLowerCase() + ' limit?'
        : 'Review the ' + event.name.toLowerCase() + ' plan'
      : moved
        ? 'Move the ' + event.name.toLowerCase() + ' indoors?'
        : 'Review seating for ' + event.name.toLowerCase()
    const expl = p.reason === 'Rain forecast' ? 'Rain is forecast for the outdoor reception. ' :
      p.reason === 'Cold wave forecast' ? 'A cold wave is expected. ' : ''
    const text = !to
      ? p.suggestedLimit
        ? 'The least expensive available hall is ' +
          money(p.suggestedLimit) +
          '. Your limit is ' +
          money(p.limit) +
          '.'
        : p.warnings.join(' ')
      : moved
        ? expl +
          to.name +
          ' can seat all ' +
          p.affected +
          ' guests for ' +
          price +
          ' extra. The start time stays at ' +
          clockText(event.start) +
          '.'
        : to.name +
          ' has space for ' +
          p.affected +
          ' guests. The new seating plan costs ' +
          price +
          ' extra.'
    tickets.push({
      key: 'venue-' + event.id,
      id: p.id,
      kind: 'venue',
      label: event.name + ' · ' + (moved || !to ? 'Venue' : 'Seating'),
      title: moved && !to.indoor ? 'Move the ' + event.name.toLowerCase() + ' to ' + to.name + '?' : title,
      text,
      event,
      from,
      to,
      p,
      due: p.deadline,
    })
  }
  for (const p of (w.travelPlans || []).filter(liveRequest)) {
    const g = by(w.guests, p.guestId),
      options = p.options.filter((o) => !o.reasons.length),
      a = options[0]
    const alert = w.demo && w.code === 'mira' && p.kind === 'cab' && g.id === 'riya' && w.arrivalAlert
    const delay = (alert && alert.minutes) || g.ride?.delay || 0
    const cancel = alert?.cancelled || g.travel?.find((t) => t.kind === p.kind && t.status === 'cancelled')
    const eta = g.ride?.arrival
      ? new Date(Date.parse(g.ride.arrival) + delay * 60000).toISOString()
      : null
    const first = g.name.split(' ')[0]
    const title = cancel
      ? g.name + '’s ' + p.kind + ' was cancelled.'
      : 'Review ' + first + '’s ' + p.kind + '.'
    const text =
      a && p.kind === 'cab' && a.ride?.pickup
        ? (eta
            ? first +
              ' arrives at ' +
              clockText(eta) +
              (delay ? ', ' + delay + ' minutes late' : '') +
              '. '
            : '') +
          a.provider +
          ' can pick up from ' +
          a.ride.point +
          ' at ' +
          clockText(a.ride.pickup) +
          ' for ' +
          money(a.cost) +
          ', reaching ' +
          w.venue +
          ' by ' +
          clockText(a.arrivalAtVenue) +
          '.'
        : displayTimes(p.reason)
    tickets.push({
      key: 'trip-' + g.id + p.kind,
      label: g.name + ' · ' + { cab: 'Pickup', hotel: 'Hotel', train: 'Train' }[p.kind],
      id: p.id,
      kind: 'trip',
      title,
      text,
      p,
      g,
      options,
      due: a?.departure || a?.ride?.pickup || a?.stay?.checkIn || by(w.events, p.eventId)?.start,
    })
  }
  for (const d of w.decisions) {
    const covered = tickets.some(
      (t) =>
        t.g?.id &&
        t.g.id === d.guestId &&
        (d.id === 'travel-' + t.p.kind + '-' + d.guestId ||
          (d.id === 'delay-' + d.guestId && t.p.kind === 'cab')),
    )
    if (!covered)
      tickets.push({
        key: d.id,
        id: d.id,
        title: d.title,
        kind: 'update',
        label: d.id.startsWith('access-') ? 'Guest access' : d.title,
        text: d.detail,
        due: d.due,
        d,
      })
  }
  return tickets.sort((a, b) => (a.due || 'z').localeCompare(b.due || 'z'))
}
const during = (x) =>
  [...x.events].sort((a, b) => a.start.localeCompare(b.start)).filter((e) => e.end > x.now)
const attending = (x) => x.guests.filter((g) => g.rsvp === 'attending').length
const openCases = (xs) =>
  xs
    .flatMap((x) => waitingForHost(x).map((t) => ({ ...t, owner: x, uid: x.id + '@' + t.key })))
    .sort((a, b) => (a.due || 'z').localeCompare(b.due || 'z'))
export { waitingForHost, openCases, clockText, displayTimes, isHandled, attending, during, by }
