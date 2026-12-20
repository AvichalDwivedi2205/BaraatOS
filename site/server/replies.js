import { money, day } from '../lib/format'
import { stayName, checkInText, hallName } from '../lib/locations'
import { by, attending, during, waitingForHost, isHandled, clockText, displayTimes } from '../lib/studioQueue'
import { parseCommand } from './engine'
const examples = {
  Wedding: 'What needs my attention?',
  Guests: 'How many people are coming?',
  Travel: 'When is Riya’s pickup?',
  Seating: 'Where is Riya seated?',
  Schedule: 'What’s next?',
  Budget: 'How much do we have left?',
}
const rsvpText = {
  attending: 'Attending',
  declining: 'Declined',
  pending: 'Awaiting reply',
  unsure: 'Not sure yet',
}
export function replyTo(ask, { w, topic, messages, t, tickets, doIt }) {
  const words = (s) =>
    ' ' +
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim() +
    ' '
  const q = words(ask),
    last = messages.at(-1)
  const findNames = (part) => w.guests.filter((g) => q.includes(words(part(g.name))))
  const full = findNames((x) => x),
    matches = full.length ? full : findNames((x) => x.split(' ')[0])
  const event = w.events.find(
    (e) => q.includes(words(e.name)) || e.name.split(' ').some((x) => x.length > 3 && q.includes(words(x))),
  )
  const cash = w.budget - w.committed
  const linkCase = (ticket, text = ticket.text) => ({
    text,
    key: ticket.key,
    link: 'pending',
    action: 'Review ' + ticket.label,
  })
  const trip =
    /\b(ride|car|driver|arrival|arrive|train|pickup|pick up|cab|taxi|hotel|stay|staying|room|floor|travel|lift|station|plate)\b/.test(
      q,
    )
  const cost =
    /\b(budget|costs?|cash|money|left|remaining|spend|spent|price|total|afford|limit|expensive|how much)\b/.test(
      q,
    )
  const alt = /\b(alternatives?|other|options?|why|cheaper|instead|compare)\b/.test(q)
  const follow =
    last?.pendingAsk &&
    /^(?:₹|inr|rs\.?|under|up to|below|limit|budget|cap)?\s*\d[\d, .]*(?:k|lakhs?)?\s*[.!]?$/i.test(ask)
  const seat = /\b(seating|seats?|seated|sitting|sit|table|chair)\b/.test(q)
  const prior = last?.subject && by(w.guests, last.subject)
  const g = matches[0] || (/\b(her|she|his|him|he|their|they|them)\b/.test(q) ? prior : null) || t?.g
  const events = event ? [event] : w.events
  const chosen =
    t ||
    (g && trip
      ? tickets.find((x) => x.g?.id === g.id)
      : tickets.find((x) => x.event && x.event.id === event?.id))
  if (
    /\b(approve|accept|confirm|reject|decline|go ahead|book it|do it|pay)\b/.test(q) &&
    !q.includes('how many')
  ) {
    if (!tickets.length) return { text: 'There’s nothing waiting for approval.', dependsOn: 'queue' }
    const target = chosen || tickets[0]
    return t
      ? { text: 'Use Review above to check the details and confirm your choice. Nothing has changed.' }
      : linkCase(target, 'Please confirm in Pending after checking the details. Nothing has changed.')
  }
  if (
    follow ||
    (/\b(move|shift|replan|reserve|plan|change|book)\b/.test(q) &&
      !trip &&
      (!cost || event || q.includes('move')) &&
      !q.includes('what changed') &&
      !q.includes('my plan'))
  ) {
    try {
      const input = follow ? last.pendingAsk + ' ' + (/^\d/.test(ask) ? '₹' : '') + ask : ask
      const a = parseCommand(w, input)
      if (!a.type)
        return {
          text: a.message,
          pendingAsk: a.message.includes('maximum additional cost') ? input : undefined,
        }
      doIt(a)
      const key = 'venue-' + a.eventId
      return {
        text:
          'I’ve checked the options against ' +
          money(a.limit) +
          '. The current plan stays in place until you approve a change.',
        newTicket: { key },
        plan: a,
        key,
        link: 'pending',
        action: 'Review options',
      }
    } catch (e) {
      return { text: e.message, link: 'plan' }
    }
  }
  if (alt && chosen?.p) {
    const rows =
      chosen.kind === 'trip'
        ? chosen.p.options.filter((x) => x !== chosen.options[0])
        : chosen.p.options.filter((x) => x.hallId !== chosen.to?.id)
    const text = rows
      .map(
        (x) =>
          (x.provider || by(w.halls, x.hallId).name) +
          ' · ' +
          money(x.cost) +
          ' — ' +
          (displayTimes(x.reasons.join(' ')) || displayTimes(x.title) || 'Available'),
      )
      .join('\n')
    return {
      key: chosen.key,
      text: text || 'No other options meet the current limits.',
      link: chosen.kind === 'trip' ? 'travel' : 'review',
      id: chosen.kind === 'trip' ? chosen.g.id : chosen.id,
      action: 'Compare options',
    }
  }
  if (
    /\b(needs? me|pending|attention|urgent|decisions?|unresolved|outstanding|open items?|issues?|priorit\w+|to do|need to do|problems?|handle|left to do|anything else)\b/.test(
      q,
    )
  ) {
    if (!tickets.length) return { text: 'You’re all caught up.', dependsOn: 'queue' }
    const target = tickets[0]
    return {
      ...linkCase(
        target,
        (tickets.length === 1
          ? 'One decision needs you. '
          : tickets.length + ' decisions need you. First up, ') +
          target.title +
          (target.due
            ? (target.kind === 'trip' ? ' Pickup at ' : ' Please decide by ') + clockText(target.due) + '.'
            : ''),
      ),
      dependsOn: 'queue',
    }
  }
  if (cost && !q.includes('total guests') && !q.includes('total people')) {
    const price = chosen?.to ? chosen.p.cost : chosen?.options?.[0]?.cost
    const text =
      price != null
        ? money(cash) +
          ' is available. This would cost ' +
          money(price) +
          ', leaving ' +
          money(cash - price) +
          '.'
        : money(cash) +
          ' is still available. You’ve committed ' +
          money(w.committed) +
          ' of ' +
          money(w.budget) +
          '.' +
          (chosen?.p?.suggestedLimit
            ? ' The least expensive fit costs ' + money(chosen.p.suggestedLimit) + '.'
            : '')
    return { text, dependsOn: 'budget', key: chosen?.key, link: 'settings', action: 'Budget details' }
  }
  if (
    /\b(how many|count|total guests|headcount|guest list|rsvps?|coming|attending|invited|declined)\b/.test(
      q,
    ) &&
    !g
  ) {
    const people = w.guests.filter((g) => !event || g.eventIds.includes(event.id)),
      n = (status) => people.filter((g) => g.rsvp === status).length
    return {
      text:
        n('attending') +
        ' of ' +
        people.length +
        ' guests are coming' +
        (event ? ' to the ' + event.name.toLowerCase() : '') +
        '. ' +
        [
          n('pending') && n('pending') + ' awaiting a reply',
          n('unsure') && n('unsure') + ' unsure',
          n('declining') && n('declining') + ' declined',
        ]
          .filter(Boolean)
          .join(' · '),
      link: 'people',
      action: 'Guest list',
    }
  }
  if (matches.length > 1)
    return { text: 'Which guest do you mean? Please include a surname.', link: 'people' }
  if (g && (matches.length || trip || seat || /\b(she|he|they|her|his)\b/.test(q))) {
    const about = (text, link = 'edit', action = 'Guest details') => ({
      text,
      link,
      action,
      subject: g.id,
      id: g.id,
    })
    if (!event && /\b(hotel|check in|stay|staying|room|floor)\b/.test(q)) {
      const s = g.stay
      return {
        ...about(
          s
            ? g.name + ' is staying at ' + stayName(s) + '. ' + checkInText(g) + '.'
            : 'There’s no hotel on file for ' + g.name + '.',
          'lodging',
          'Stay details',
        ),
        dependsOn: 'stays',
      }
    }
    if (!event && (trip || (topic === 'Travel' && !seat))) {
      const ride = g.ride,
        issue = tickets.find((x) => x.g?.id === g.id && x.kind === 'trip')
      if (issue && !t && !q.includes('train')) return { ...linkCase(issue), subject: g.id }
      const eta = ride?.arrival
        ? clockText(new Date(Date.parse(ride.arrival) + (ride.delay || 0) * 60000).toISOString())
        : ''
      const arrival = eta
        ? (ride.train || g.name) +
          ' arrives at ' +
          (ride.station || w.city) +
          ' at ' +
          eta +
          (ride.delay ? ' (' + ride.delay + ' minutes late)' : '') +
          '. '
        : ''
      return about(
        issue
          ? issue.text
          : arrival +
              (ride?.pickup
                ? g.name +
                  '’s pickup is at ' +
                  clockText(ride.pickup) +
                  '. ' +
                  [ride.point, ride.driver, ride.plate].filter(Boolean).join(' · ')
                : 'No pickup is scheduled for ' + g.name + '.'),
        'transport',
        'Travel details',
      )
    }
    if (seat || event || q.includes('where') || topic === 'Seating') {
      const lines = events
        .filter((e) => g.eventIds.includes(e.id))
        .map((e) => {
          const a = w.assignments.find((x) => x.guestId === g.id && x.eventId === e.id)
          return [
            e.name,
            e.venuePending ? 'Venue pending' : hallName(by(w.halls, e.hallId), true),
            a ? 'Table ' + a.table + ' · Seat ' + a.seat : e.seated ? 'Seat pending' : 'Open seating',
          ].join(' · ')
        })
      return {
        ...about(g.name + '\n' + (lines.join('\n') || 'No invitation to this event.'), 'chair', 'View seat'),
        dependsOn: 'seats',
        forEvent: event?.id,
      }
    }
    return about(
      g.name +
        ' · ' +
        rsvpText[g.rsvp] +
        '\n' +
        w.events
          .filter((e) => g.eventIds.includes(e.id))
          .map((e) => e.name + ' at ' + clockText(e.start))
          .join('\n'),
    )
  }
  if (/\b(changed|history|handled|completed|done|recent|updates?)\b/.test(q)) {
    const row = w.history.find(isHandled)
    return {
      text: row ? row.title + '. ' + displayTimes(row.detail) : 'No completed decisions yet.',
      link: 'archive',
      action: 'View history',
    }
  }
  if (
    event ||
    /\b(events?|schedule|next|when|venues?|location|address|where is the wedding|time|today|tomorrow|itinerary)\b/.test(
      q,
    )
  ) {
    const list = events.filter((e) => event || e.end > w.now).sort((a, b) => a.start.localeCompare(b.start))
    const show = q.includes('next') ? list.slice(0, 1) : list
    return {
      dependsOn: 'schedule',
      forEvent: show[0]?.id,
      text: show.length
        ? w.venue +
          ', ' +
          w.address +
          '\n' +
          show
            .map(
              (e) =>
                day(e.start) +
                ' · ' +
                clockText(e.start) +
                ' · ' +
                e.name +
                ' at ' +
                (e.venuePending ? 'Venue pending' : hallName(by(w.halls, e.hallId), true)),
            )
            .join('\n')
        : 'There are no more scheduled events.',
      link: 'schedule',
      action: 'View schedule',
    }
  }
  if (seat || trip || topic === 'Guests' || topic === 'Seating' || topic === 'Travel')
    return {
      text: !w.guests.length
        ? 'There are no guests in this wedding yet.'
        : 'Which guest? Try a full name, like “' +
          (w.guests.find((g) => g.id === 'riya') || w.guests[0])?.name +
          '”.',
      link: 'people',
      action: 'Find a guest',
    }
  return {
    text:
      'I can check this wedding’s guests, travel, seating, schedule and budget. Try “' +
      (examples[topic] || examples.Wedding) +
      '” or ask me to move an event with a spending limit.',
  }
}
export function replyAll(ask, { list, messages, topic, tickets }) {
  const q = ask.toLowerCase(),
    last = messages.at(-1)
  const named = list.filter(
    (x) =>
      (x.venue && q.includes(x.venue.toLowerCase())) ||
      x.couple
        .toLowerCase()
        .split(/\s*&\s*/)
        .some((p) => p && q.includes(p)),
  )
  const full = list.filter((x) => x.guests.some((g) => q.includes(g.name.toLowerCase())))
  const match = full.length
    ? full
    : list.filter((x) =>
        x.guests.some((g) => q.split(/[^\p{L}]+/u).includes(g.name.split(' ')[0].toLowerCase())),
      )
  const x =
    named.length === 1
      ? named[0]
      : match.length === 1
        ? match[0]
        : /\b(her|she|his|he|their|they|that wedding)\b/.test(q)
          ? by(list, last?.owner)
          : null
  const decision =
    /\b(approve|move|book|reserve|transfer|change|shift|plan|pay|confirm|cancel|reject|decline)\b/.test(q)
  if (decision)
    return {
      text: 'Choose one wedding before making a change. You’ll be able to review it before approval.',
      choose: true,
      prompt: ask,
      choices: named.length ? named.map((x) => x.id) : undefined,
    }
  if (x) {
    const reply = replyTo(ask, {
      w: x,
      topic,
      messages: last?.owner === x.id ? messages : [],
      t: null,
      tickets: waitingForHost(x),
      doIt: () => {
        throw new Error('Choose this wedding first.')
      },
    })
    return { ...reply, owner: x.id, text: x.couple + ' · ' + x.venue + '\n' + reply.text }
  }
  if (match.length > 1 || (named.length > 1 && !/all|compare|both|how many/.test(q)))
    return {
      text: 'Which wedding do you mean?',
      choose: true,
      prompt: ask,
      choices: (match.length ? match : named).map((x) => x.id),
    }
  const total = (f) => list.reduce((n, w) => n + f(w), 0)
  const lines = (f) => list.map((x) => x.couple + ' · ' + f(x)).join('\n')
  if (
    /pending|attention|needs?|urgent|decision|problem|issue|outstanding|unresolved|priorit|to do|due|wait|handle/.test(
      q,
    )
  ) {
    if (!tickets.length) return { text: 'You’re all caught up across all weddings.', dependsOn: 'queue' }
    const n = new Set(tickets.map((a) => a.owner.id)).size
    return {
      text:
        tickets.length +
        (tickets.length === 1 ? ' decision' : ' decisions') +
        ' across ' +
        n +
        (n === 1 ? ' wedding.' : ' weddings.'),
      decisions: tickets.map((t) => ({ uid: t.uid, title: t.title, couple: t.owner.couple, due: t.due })),
      dependsOn: 'queue',
    }
  }
  if (/budget|spend|spent|remaining|left|money|how much/.test(q))
    return {
      text:
        money(total((x) => x.budget - x.committed)) +
        ' uncommitted in total. Each wedding has its own budget.\n' +
        lines((x) => money(x.budget - x.committed)),
      link: 'settings',
      action: 'View budgets',
      dependsOn: 'budget',
    }
  if (/guest|rsvp|coming|attending|headcount|people|invited/.test(q))
    return {
      text:
        total(attending) +
        ' of ' +
        total((x) => x.guests.length) +
        ' invited guests are attending.\n' +
        lines((x) => attending(x) + ' attending'),
      link: 'people',
      action: 'Find a guest',
      dependsOn: 'guests',
    }
  if (/next|schedule|itinerary|events|ceremon|when/.test(q)) {
    const events = list
      .flatMap((x) => during(x).map((e) => ({ e, x })))
      .sort((a, b) => a.e.start.localeCompare(b.e.start))
    return {
      text:
        events
          .slice(0, 4)
          .map(({ x, e }) => clockText(e.start) + ' · ' + e.name + ' · ' + x.couple + ' at ' + x.venue)
          .join('\n') || 'The day’s events have finished.',
      link: 'schedule',
      action: 'Full schedule',
      dependsOn: 'schedule',
    }
  }
  if (/venue|where|location|place/.test(q) && !/seat|table/.test(q))
    return { text: lines((x) => x.venue), link: 'halls', action: 'Open venues' }
  if (/travel|trains?|pickup|cab|driver|ride|stays?|hotel/.test(q) || topic === 'Travel')
    return {
      text: lines(
        (x) =>
          x.guests.filter((g) => g.ride?.pickup).length +
          ' pickups confirmed · ' +
          waitingForHost(x).filter((t) => t.kind === 'trip').length +
          ' pending',
      ),
      link: 'travel',
      action: 'Travel & stays',
      dependsOn: 'queue',
    }
  if (/seat|table/.test(q) || topic === 'Seating')
    return {
      text: 'Whose seat do you need? Include a first and last name, or select a wedding.',
      link: 'seats',
      action: 'View seating',
    }
  if (/history|done|handled|changed|updates/.test(q))
    return {
      text: lines((x) => x.history.filter(isHandled).length + ' handled'),
      link: 'archive',
      action: 'Open history',
      dependsOn: 'queue',
    }
  if (/weddings?|list|today|overview|day/.test(q))
    return {
      text: list.length + ' weddings.\n' + lines((x) => x.venue),
      link: 'weddings',
      action: 'Open weddings',
    }
  return {
    text: 'I can check guests, schedules, venues, transport and budgets across weddings. Try “What needs my attention?”',
    link: 'weddings',
    action: 'View weddings',
  }
}
