import type { Wedding } from '../lib/types'
import { openCases, waitingForHost } from '../lib/studioQueue'
import { replyAll, replyTo } from './replies'
import { classify, language, redact, type Intent } from './intent'
import { AssistantRun } from './assistant-stream'
import { compareImpact } from './impact'
import { money } from '../lib/format'
import { clockText } from '../lib/studioQueue'

const hints: Record<Intent, string> = {
  impact: '',
  pickup: 'pickup',
  train: 'train',
  hotel: 'hotel',
  seat: 'seat',
  schedule: 'schedule',
  venue: 'venue',
  rsvp: 'rsvp',
  delay: 'train',
  contact: '',
  history: 'history',
  budget: 'budget',
  pending: 'attention',
  options: 'alternatives',
  guests: 'guest list',
  other: '',
}
type Previous = { owner?: string; subject?: string; ask?: string; pendingAsk?: string }

export async function askOrganizer(
  list: Wedding[],
  wedding: string,
  topic: string,
  text: string,
  previous?: Previous,
  config?: unknown,
  context = new AssistantRun(),
) {
  const w = list.find((x) => x.id === wedding)
  if (!w && wedding !== 'all') throw new Error('Choose an assigned wedding.')
  const messages = previous ? [previous] : []
  const tickets = w ? waitingForHost(w) : openCases(list)
  const t = topic.startsWith('case:')
    ? tickets.find((x: { key: string }) => x.key === topic.slice(5))
    : undefined
  if (topic.startsWith('case:') && !t)
    return { text: 'This decision has changed. Check Pending for the latest plan.', link: 'pending' }
  if (t?.kind === 'update' && /access|ramp|entrance|help|name/i.test(text))
    return { text: t.text, link: 'edit', id: t.d?.guestId, action: 'Guest details' }
  const answer = (q: string) =>
    w
      ? replyTo(q, {
          w,
          topic: t ? (t.kind === 'trip' ? 'Travel' : 'Wedding') : topic,
          messages,
          t,
          tickets,
          doIt: () => {}, // The client submits a parsed draft through the versioned host API.
        })
      : replyAll(q, { list, messages, topic, tickets })

  const lang = language(text)
  const joint =
    /cab|ride|pickup|taxi|गाड़ी|कैब|gaadi/i.test(text) &&
    /indoors?|move|hall|venue|budget|both|अंदर|हॉल|andar|bach/i.test(text)
  // Only the original manual request may supply a plan, approval or spending limit.
  if (
    previous?.pendingAsk ||
    /\b(approve|book|pay|reject|decline|reserve|accept|confirm|go ahead|cancel|replan)\b/i.test(text) ||
    (!joint && /\b(move|plan|shift|change)\b/i.test(text))
  )
    return answer(text)
  const clean = redact(
    (w ? [w] : list).flatMap((x) => [
      x.couple,
      x.host,
      x.venue,
      x.address,
      x.contact,
      ...x.halls.map((h) => h.name),
      ...x.guests.flatMap((g) => [g.name, g.stay?.hotel, g.ride?.driver, g.ride?.plate, g.ride?.contact]),
    ]),
  )
  const selected = await classify('organizer', clean(text), clean(previous?.ask || ''), config)
  const intent = joint ? 'impact' : selected && selected !== 'other' ? selected : localRead(text)
  const mode = selected === intent && intent !== 'other' ? 'vertex' : 'lookup'
  return context.read(intent, async () => {
    if (intent === 'impact') {
      if (!w)
        return {
          text: 'Choose one wedding to compare the cab and venue together.',
          choose: true,
          prompt: text,
          mode,
        }
      const available = (w.travelPlans || []).filter(
        (p) => p.kind === 'cab' && ['pending', 'failed'].includes(p.status),
      )
      const names = w.guests.filter((g) =>
        text
          .toLowerCase()
          .split(/[^\p{L}\p{M}]+/u)
          .includes(g.name.toLowerCase().split(' ')[0]),
      )
      const target =
        t?.kind === 'trip' ? t.p : available.find((p) => p.guestId === (names[0]?.id || previous?.subject))
      if (names.length > 1 || (!target && available.length > 1))
        return {
          text: 'Which traveller do you mean? Open their pickup to compare the ride and the hall.',
          link: 'travel',
          mode,
        }
      const impact = await compareImpact(w, undefined, target?.id)
      if (!impact || (names.length && impact.guestId !== names[0].id))
        return {
          text: 'I need a pending cab comparison and a pending indoor move for this wedding to check both costs.',
          link: 'pending',
          mode,
        }
      const best = impact.options.find((o) => o.optionId === impact.recommendedId)
      const risk = impact.options.find((o) => !o.preserves)
      let reply = impact.text
      if (best?.pickup && best.arrivalAtVenue && risk && risk.balance < 0 && best.balance === 0) {
        const slots = {
          provider: best.provider,
          price: money(best.cost),
          pickup: clockText(best.pickup),
          arrival: clockText(best.arrivalAtVenue),
          hall: impact.hallName,
          remaining: money(impact.hallCost),
          alternative: risk.provider,
          otherPrice: money(risk.cost),
          shortfall: money(-risk.balance),
          margin: impact.text.match(/arrival at [^(]+(\([^)]*\))/)?.[1] || '',
        }
        reply = context.phraseFor(
          lang === 'hi'
            ? [
                '{provider} चुनें। किराया {price} है। पिकअप {pickup} पर है और आप {arrival} तक पहुँचेंगे। {hall} के लिए {remaining} बचेंगे। {alternative} लेने पर {shortfall} कम पड़ेंगे।',
              ]
            : lang === 'hinglish'
              ? [
                  '{provider} lijiye, {price} mein. Pickup {pickup} par hai aur aap {arrival} tak pahunch jayenge. {hall} ke liye {remaining} bachenge. {alternative} se {shortfall} kam padenge.',
                ]
              : [
                  'Choose {provider} for {price}. Pickup at {pickup}, arrival at {arrival} {margin}. That leaves {remaining} for {hall}. {alternative} at {otherPrice} would leave you {shortfall} short.',
                  'Take {provider} for {price}. The {pickup} pickup arrives at {arrival} {margin}, leaving {remaining} for {hall}. {alternative} costs {otherPrice} and would leave you {shortfall} short.',
                ],
          slots,
        )
      }
      return {
        text: reply,
        impactId: impact.planId,
        view: { kind: 'impact' as const, impactId: impact.planId },
        key: 'trip-' + impact.guestId + 'cab',
        subject: impact.guestId,
        action: 'Review pickup',
        link: 'pending',
        mode,
      }
    }
    const base = answer(text)
    if ('choose' in base || 'plan' in base) return base
    const hint = hints[intent]
    // Only a read operation is allowed to use a model-provided hint.
    const reply =
      hint && (mode === 'vertex' || lang !== 'en' || intent === 'pending') ? answer(text + ' ' + hint) : base
    if ('plan' in reply || 'choose' in reply) return base
    // A named wedding within the portfolio has a different scope than the
    // visible cards. Keep its original wedding-specific answer and link.
    if (!w && 'owner' in reply && reply.owner) return { ...reply, mode }
    if ('dependsOn' in reply && reply.dependsOn === 'schedule') {
      const eventId = 'forEvent' in reply ? reply.forEvent : undefined
      if (eventId || (!w && list.some((x) => x.events.some((e) => e.end > x.now))))
        return { ...reply, mode, view: { kind: 'schedule' as const, eventId } }
    }
    if ('dependsOn' in reply && reply.dependsOn === 'budget')
      return { ...reply, mode, view: { kind: 'budget' as const } }
    if (intent === 'pending' && 'dependsOn' in reply && reply.dependsOn === 'queue') {
      const count = tickets.length
      const weddings = new Set(tickets.map((ticket: { owner?: Wedding }) => ticket.owner?.id)).size
      const slots = { count: String(count), weddings: String(weddings), first: tickets[0]?.title || '' }
      if (!count)
        return {
          ...reply,
          mode,
          text:
            lang === 'hi'
              ? 'फ़िलहाल कोई फ़ैसला बाकी नहीं है।'
              : lang === 'hinglish'
                ? 'Abhi koi faisla baaki nahi hai.'
                : reply.text,
        }
      let forms: string[] = []
      if (lang === 'hi')
        forms = w
          ? ['{count} फ़ैसले बाकी हैं। पहले यह देखें। {first}']
          : ['{weddings} शादियों के लिए {count} फ़ैसले बाकी हैं।']
      else if (lang === 'hinglish')
        forms = w
          ? ['{count} decisions baaki hain. Pehle yeh dekhiye. {first}']
          : ['{weddings} shaadiyon mein {count} decisions baaki hain.']
      else if (!w && count > 1 && weddings > 1)
        forms = [
          '{count} decisions across {weddings} weddings.',
          'You have {count} decisions across {weddings} weddings.',
        ]
      return {
        ...reply,
        mode,
        view: { kind: 'pending' as const },
        text: forms.length ? context.phraseFor(forms, slots) : reply.text,
      }
    }
    return { ...reply, mode }
  })
}

function localRead(text: string): Intent {
  if (/attention|pending|needs? me|decisions?|urgent|dekhna|dhyan|ध्यान|ध्‍यान|बाकी|फ़ैसल|फैसल/i.test(text))
    return 'pending'
  if (/budget|left|spend|खर्च|बजट|paise|paisa|bacha/i.test(text)) return 'budget'
  if (/alternative|option|विकल्प/i.test(text)) return 'options'
  if (/cab|driver|pickup|gaadi|कैब|गाड़ी/i.test(text)) return 'pickup'
  if (/train|रेल|ट्रेन/i.test(text)) return 'train'
  if (/room|hotel|stay|kamra|होटल|कमर/i.test(text)) return 'hotel'
  if (/seat|table|baith|बैठ|सीट|टेबल/i.test(text)) return 'seat'
  if (/guest|coming|मेहमान|mehmaan/i.test(text)) return 'guests'
  if (/event|next|schedule|agla|kab|अगल|समय|कार्यक्रम/i.test(text)) return 'schedule'
  if (/venue|address|location|जगह|पता/i.test(text)) return 'venue'
  if (/history|changed|बदलाव/i.test(text)) return 'history'
  return 'other'
}
