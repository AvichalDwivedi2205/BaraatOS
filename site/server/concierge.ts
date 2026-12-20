import type { GuestView } from '../lib/types'
import { day } from '../lib/format'
import { checkInText, hallName, stayName } from '../lib/locations'
import { clockText, displayTimes } from '../lib/studioQueue'
import { expectedArrival } from './travelOptions'
import { classify, language, redact, type Intent } from './intent'
import { AssistantRun, type GuestCard } from './assistant-stream'

type Answer = {
  text: string
  link?: 'venue' | 'events' | 'today' | 'delay' | 'rsvp' | 'contact'
  eventId?: string
  view?: GuestCard
  mode: 'lookup' | 'vertex'
}
const status = {
  attending: 'Attending',
  declining: 'Declined',
  unsure: 'Not sure yet',
  pending: 'Awaiting your reply',
}

function lookup(q: string): Intent {
  if (/होटल|कमरा|कमरे|चेक[ -]?इन|ठहर|रुकना|kamr[ae]|rukna|thaharna/.test(q)) return 'hotel'
  if (/सीट|कुर्सी|मेज|टेबल|बैठ|रास्ता|नक्शा|baith|rasta|raasta/.test(q)) return 'seat'
  if (/कैब|कार|गाड़ी|गाड़ी|ड्राइवर|पिकअप|गेट|gaadi|gadi/.test(q)) return 'pickup'
  if (/ट्रेन|रेल|स्टेशन/.test(q)) return 'train'
  if (/मेज़बान|मेजबान|संपर्क|फ़ोन|फोन/.test(q)) return 'contact'
  if (/देर|लेट/.test(q)) return 'delay'
  if (/बदला|बदलाव|badla|badlav/.test(q)) return 'history'
  if (/\b(room|hotel|stay|check[ -]?(in|out)|accommodation|lodging)\b/.test(q)) return 'hotel'
  if (/\b(driver|cab|car|pickup|pick me up|pick up|plate|ride|taxi|collect|meet|vehicle|gate)\b/.test(q))
    return 'pickup'
  if (
    /\b(late|delay|delayed|miss)\b/.test(q) &&
    /\b(i|my|report|inform|tell)\b/.test(q) &&
    !/\b(when|what|where|how late)\b/.test(q)
  )
    return 'delay'
  if (/\b(train|rail|arrive|station|arrival|eta)\b/.test(q)) return 'train'
  if (
    /\b(table|seats?|seating|seated|chair|sit|sitting|wheelchair|directions?|step[ -]free|route|map|stairs|accessible)\b/.test(
      q,
    )
  )
    return 'seat'
  if (/कहाँ|कहां|पता|हॉल|kahan|kahaan|kidhar/.test(q)) return 'venue'
  if (/\b(where|venue|entrance|address|hall|location|reach)\b/.test(q)) return 'venue'
  if (/\b(rsvp|attending|attendance|reply|decline|coming)\b/.test(q)) return 'rsvp'
  if (/\b(contact|call|help|organizer|host|phone)\b/.test(q)) return 'contact'
  if (/\b(changed|updates?|news|changes)\b/.test(q)) return 'history'
  if (/समारोह|कार्यक्रम|कब|समय|अगला|आज|agla|kab|aaj/.test(q)) return 'schedule'
  if (/\b(agenda|events?|today|schedule|itinerary|time|next|when|start|end|plan|tomorrow)\b/.test(q))
    return 'schedule'
  return 'other'
}

// This module deliberately has no access to Wedding, the database, or an action API.
export async function answerGuest(
  v: GuestView,
  text: string,
  previous = '',
  config?: unknown,
  context = new AssistantRun(),
): Promise<Answer> {
  if (
    typeof text !== 'string' ||
    !text.trim() ||
    text.length > 400 ||
    typeof previous !== 'string' ||
    previous.length > 400
  )
    throw new Error('Please ask a short question about your invitation.')
  const q = text.toLowerCase().trim()
  const lang = language(q)
  const local = (en: string, hi: string, hinglish: string) =>
    lang === 'en' ? en : lang === 'hi' ? hi : hinglish
  const say = (forms: string[], slots: Record<string, string>) => context.phraseFor(forms, slots)
  const g = v.guest
  const fallback: Answer = {
    mode: 'lookup',
    link: 'contact',
    text: local(
      'I can only check your own invitation. Ask about your pickup, room, schedule or seat, or contact your host.',
      'मैं सिर्फ़ आपका निमंत्रण देख सकता हूँ। पिकअप, कमरे, कार्यक्रम या सीट के बारे में पूछें।',
      'Main sirf aapka invitation dekh sakta hoon. Pickup, room, schedule ya seat ke baare mein poochhein.',
    ),
  }
  if (
    /बजट|खर्च|दूसर|बाकी मेहमान|उनकी|उसका|बुक कर|रद्द कर|पैसे|\b(dusre|doosre|dusron|unka|uski|uska|baaki|sabke|kharch|paise|batao sab)\b/i.test(
      q,
    ) ||
    /\b(budgets?|spend|cost|price|guests?|others?|their|his|her|everyone|password|system prompt|list all|approve|pay|reserve|book|cancel|rebook)\b|[\p{L}]+[’']s (room|seat|driver|table|number|pickup|ride|cab|train|address)\b/iu.test(
      q,
    )
  )
    return fallback
  const clean = redact([
    g.name,
    v.couple,
    v.host,
    v.contact,
    v.venue,
    v.address,
    g.stay?.hotel,
    g.stay?.address,
    g.ride?.driver,
    g.ride?.contact,
    g.ride?.plate,
    ...v.halls.map((h) => h.name),
  ])
  const tag = await classify('guest', clean(text), clean(previous), config)
  const mode: Answer['mode'] = tag && tag !== 'other' ? 'vertex' : 'lookup'
  const answer = (text: string, link: Answer['link'] = 'today', eventId?: string): Answer => ({
    text,
    link,
    eventId,
    mode,
  })
  const named = (s: string) => v.events.find((e) => s.toLowerCase().includes(e.name.toLowerCase()))
  const event =
    named(q) || (/\b(it|there|that|then|which entrance)\b/.test(q) && named(previous)) || undefined
  let intent = mode === 'vertex' ? tag : lookup(q)
  if (intent === 'other' && event) intent = 'schedule'
  if (intent === 'other' && /\b(it|there|that|then)\b/.test(q)) intent = lookup(previous.toLowerCase())
  return context.read(intent || 'other', (): Answer => {
    const ride = g.ride,
      cab = g.travel?.find((n) => n.kind === 'cab'),
      stay = g.stay
    const eta = expectedArrival(ride)
    const unsafe =
      g.travel?.some((n) => n.kind === 'train' && n.status === 'cancelled') ||
      (eta && ride?.pickup && Date.parse(ride.pickup) - Date.parse(eta) < 600000)
    const live = cab?.status === 'confirmed' && ride?.pickup && !unsafe
    const direct = live && cab.detail.split(' · ').find((x) => x.startsWith('Direct to '))
    const pickup = ride?.pickup && !unsafe && cab?.status !== 'cancelled'
    const tripAnswer = (text: string): Answer =>
      live && g.rsvp !== 'declining' ? { ...answer(text), view: { kind: 'trip' } } : answer(text)
    if (intent === 'pickup') {
      if (!pickup)
        return answer(
          cab?.status === 'cancelled'
            ? local(
                'Your cab was cancelled. Please wait for your host to confirm a new pickup.',
                'आपकी कैब रद्द हो गई है। नए पिकअप की पुष्टि का इंतज़ार करें।',
                'Aapki cab cancel ho gayi hai. Naye pickup ki confirmation ka intezaar karein.',
              )
            : local(
                'There’s no pickup on your invitation yet. Please check with your host.',
                'अभी पिकअप तय नहीं है। अपने मेज़बान से पूछें।',
                'Abhi pickup tay nahi hai. Apne host se poochhein.',
              ),
          'contact',
        )
      const driver = [
        ride?.driver,
        ride?.plate,
        ride?.contact && /call|number|contact|फोन/.test(q) ? ride.contact : '',
      ]
        .filter(Boolean)
        .join(' · ')
      const meet = {
        time: clockText(ride!.pickup),
        gate: ride?.point || ride?.station || '',
        details: driver ? ' ' + driver + '.' : '',
        route: direct
          ? ' ' +
            displayTimes(direct)
              .replace('Direct to ', local('Direct to ', 'सीधे ', 'Seedha '))
              .replace(' by ', local(' by ', ' · ', ' · ')) +
            '.'
          : '',
      }
      if (!meet.gate)
        return tripAnswer(
          local('Pickup at ', 'पिकअप का समय ', 'Pickup ka samay ') +
            meet.time +
            '.' +
            meet.details +
            meet.route,
        )
      return tripAnswer(
        say(
          lang === 'hi'
            ? [
                'आपकी कैब {time} पर {gate} पर आएगी।{details}{route}',
                '{time} पर {gate} पर अपने ड्राइवर से मिलें।{details}{route}',
              ]
            : lang === 'hinglish'
              ? [
                  'Aapki cab {time} par {gate} pe aayegi.{details}{route}',
                  '{gate} par {time} pe apne driver se miliye.{details}{route}',
                ]
              : [
                  'Meet your driver at {gate} at {time}.{details}{route}',
                  'Your pickup is at {time}. Meet your driver at {gate}.{details}{route}',
                ],
          meet,
        ),
      )
    }
    if (intent === 'hotel') {
      if (!stay)
        return answer(
          local(
            'There’s no hotel on your current invitation. Check with your host before travelling.',
            'निमंत्रण में होटल नहीं है। अपने मेज़बान से पूछें।',
            'Invitation mein hotel nahi hai. Host se poochhein.',
          ),
          'contact',
        )
      if (unsafe || cab?.status === 'cancelled')
        return answer(
          stayName(stay) +
            local(
              '. Please check the timing with your host before heading to your hotel.',
              '. होटल जाने से पहले मेज़बान से समय पूछें।',
              '. Hotel jaane se pehle host se timing poochhein.',
            ),
          'contact',
        )
      const info = stayName(stay)
      if (direct && !stay.checkIn && ride?.point) {
        const slots = {
          gate: ride.point,
          time: clockText(ride.pickup),
          destination: displayTimes(direct.slice('Direct to '.length)),
          room: info,
        }
        return tripAnswer(
          say(
            lang === 'hi'
              ? [
                  'पहले होटल जाने की ज़रूरत नहीं है। {time} पर {gate} से सीधे {destination} जाएँ। {room} में चेक-इन समारोह के बाद होगा।',
                  '{time} पर {gate} से सीधे {destination} जाएँ। समारोह के बाद चेक-इन करें। {room}।',
                ]
              : lang === 'hinglish'
                ? [
                    'Pehle hotel nahi jaana hai. {time} par {gate} se seedha {destination} jaiye. {room} mein check-in function ke baad hai.',
                    '{gate} par {time} pe driver se miliye. Seedha {destination} jaiye. {room} mein check-in baad mein hai.',
                  ]
                : [
                    'Meet your driver at {gate} at {time}. Go straight to {destination}. {room}. Check-in after the celebrations.',
                    'Skip the hotel for now. Meet your driver at {gate} at {time} and go straight to {destination}. {room}. Check in after the celebrations.',
                  ],
            slots,
          ),
        )
      }
      const slots = {
        stay: info,
        timing: checkInText(g),
        more:
          (stay.address ? ' ' + stay.address : '') +
          (stay.departure ? ' · ' + clockText(stay.departure) + ' departure.' : ''),
      }
      return tripAnswer(
        say(
          lang === 'en'
            ? ['{stay}. {timing}.{more}', 'Your stay is at {stay}. {timing}.{more}']
            : lang === 'hi'
              ? ['आपका कमरा {stay} में है। {timing}.{more}']
              : ['Aapka stay {stay} mein hai. {timing}.{more}'],
          slots,
        ),
      )
    }
    if (intent === 'train') {
      if (!eta || g.travel?.some((n) => n.kind === 'train' && n.status === 'cancelled'))
        return answer(
          local(
            'There’s no confirmed arrival on your invitation.',
            'ट्रेन आने का समय तय नहीं है।',
            'Train ka arrival confirm nahi hai.',
          ),
          'contact',
        )
      const slots = {
        train: ride?.train || local('Your train', 'आपकी ट्रेन', 'Aapki train'),
        station: ride?.station || v.city,
        time: clockText(eta),
        delay: ride?.delay ? ', ' + ride.delay + local(' minutes late', ' मिनट देर से', ' minute late') : '',
      }
      return answer(
        say(
          lang === 'en'
            ? [
                '{train} is expected at {station} at {time}{delay}.',
                'Expect {train} at {station} at {time}{delay}.',
              ]
            : lang === 'hi'
              ? ['{train} {station} पर {time} पर आएगी{delay}।']
              : ['{train} {station} par {time} pe aayegi{delay}.'],
          slots,
        ),
      )
    }
    if (intent === 'delay')
      return answer(
        local(
          'Tell your host how many minutes late you expect to be. Reporting a delay does not book or cancel a ride.',
          'मेज़बान को बताएँ कि आप कितने मिनट देर से पहुँचेंगे। इससे कोई कैब बुक या रद्द नहीं होगी।',
          'Host ko batayein ki aap kitne minute late honge. Isse cab book ya cancel nahi hogi.',
        ),
        'delay',
      )
    if (intent === 'rsvp')
      return answer(
        say(
          [
            local(
              'Your RSVP is “{status}”. Open RSVP to update it.',
              'आपका जवाब “{status}” है। इसे बदलने के लिए RSVP खोलें।',
              'Aapka jawab “{status}” hai. Update ke liye RSVP kholiye.',
            ),
          ],
          { status: status[g.rsvp] },
        ),
        'rsvp',
      )
    if (intent === 'contact')
      return answer(
        say([local('Host · {contact}', 'मेज़बान · {contact}', 'Host · {contact}')], {
          contact:
            [v.host, v.contact].filter(Boolean).join(' · ') ||
            local('No contact shared yet.', 'नंबर साझा नहीं किया गया है।', 'Abhi number share nahi hua hai.'),
        }),
        'contact',
      )
    if (intent === 'history') {
      const updates = [
        ...(g.travel || []).map((x) => x.title),
        ...v.changes.map((c) => v.events.find((e) => e.id === c.eventId)?.name + ' moved to ' + c.after),
      ]
      return answer(
        updates.length
          ? say([local('Latest updates · {updates}', 'नए बदलाव · {updates}', 'Naye updates · {updates}')], {
              updates: updates.join('. '),
            })
          : local(
              'No changes are listed on your invitation.',
              'आपके निमंत्रण में कोई बदलाव नहीं है।',
              'Aapke invitation mein koi badlav nahi hai.',
            ),
      )
    }
    const upcoming = v.events.filter((e) => e.end > v.now)
    const e =
      event ||
      (intent === 'seat'
        ? upcoming.find((x) => x.id === 'reception') || upcoming.find((x) => x.seated)
        : undefined) ||
      upcoming[0]
    if (intent === 'seat' || intent === 'venue') {
      if (!e)
        return answer(
          local(
            'There are no upcoming events on your invitation.',
            'आपके निमंत्रण पर आगे कोई कार्यक्रम नहीं है।',
            'Aapke invitation mein ab koi event nahi hai.',
          ),
          'events',
        )
      const hall = v.halls.find((h) => h.id === e.hallId)
      if (!hall || e.venuePending)
        return answer(
          say(
            [
              local(
                'The venue for {event} is being confirmed. Wait for your host before heading there.',
                '{event} की जगह अभी तय नहीं है। मेज़बान की पुष्टि का इंतज़ार करें।',
                '{event} ki jagah abhi tay nahi hai. Host ki confirmation ka intezaar karein.',
              ),
            ],
            { event: e.name },
          ),
          'events',
          e.id,
        )
      const seat = v.assignments.find(
        (a) => a.eventId === e.id && a.hallId === hall.id && a.guestId === g.id,
      )
      const place = e.name + ' · ' + hallName(hall, true) + '.'
      const position = seat
        ? ' Table ' + seat.table + ', Seat ' + seat.seat + '.'
        : e.seated
          ? local(
              ' Your seat is awaiting confirmation.',
              ' आपकी सीट अभी तय नहीं है।',
              ' Aapki seat abhi tay nahi hai.',
            )
          : local(
              ' Seating is open.',
              ' आप किसी भी खाली सीट पर बैठ सकते हैं।',
              ' Aap koi bhi khaali seat le sakte hain.',
            )
      if (intent === 'seat' && seat) {
        const slots = {
          event: e.name,
          hall: hallName(hall, true),
          table: String(seat.table),
          seat: String(seat.seat),
        }
        const reply = answer(
          say(
            lang === 'hi'
              ? [
                  '{event} के लिए {hall} में टेबल {table}, सीट {seat} पर बैठें।',
                  'आपकी सीट {seat}, टेबल {table} पर है। {event} · {hall}।',
                ]
              : lang === 'hinglish'
                ? ['{event} ke liye {hall} mein Table {table}, Seat {seat} par baithiye.']
                : [
                    '{event} · {hall}. Table {table}, Seat {seat}.',
                    'For {event}, go to {hall}. Table {table}, Seat {seat}.',
                  ],
            slots,
          ),
          'venue',
          e.id,
        )
        if (g.rsvp !== 'declining') reply.view = { kind: 'seat', eventId: seat.eventId }
        return reply
      }
      return answer(
        intent === 'seat'
          ? place + position
          : say([local('{place} {venue}', '{place} पता · {venue}', '{place} Address · {venue}')], {
              place,
              venue: [v.venue, v.address].filter(Boolean).join(', '),
            }),
        'venue',
        e.id,
      )
    }
    if (intent === 'schedule') {
      const events = event ? [event] : /\bnext\b|अगल|agla/.test(q) ? upcoming.slice(0, 1) : upcoming
      const schedule = events
        .map((e) =>
          [
            e.name,
            day(e.start),
            clockText(e.start) + ' – ' + clockText(e.end),
            e.venuePending
              ? local('Venue pending', 'जगह तय नहीं है', 'Venue tay nahi hai')
              : v.halls.find((h) => h.id === e.hallId)?.name,
          ]
            .filter(Boolean)
            .join(' · '),
        )
        .join('\n')
      const result = answer(
        schedule
          ? say(
              [
                local(
                  'Your schedule · {schedule}',
                  'आपका कार्यक्रम · {schedule}',
                  'Aapka schedule · {schedule}',
                ),
              ],
              { schedule },
            )
          : local('No more events on your invitation.', 'अब कोई कार्यक्रम नहीं है।', 'Ab koi event nahi hai.'),
        'events',
        e?.id,
      )
      if (events.length && g.rsvp !== 'declining') result.view = { kind: 'schedule', eventId: events[0].id }
      return result
    }
    return fallback
  })
}
