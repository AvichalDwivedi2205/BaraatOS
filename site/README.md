# BaraatOS

Private wedding desk and personal invitation sharing one approved plan. The hosted version runs on Codex Sites with a D1 database and real AWS Strands TypeScript orchestration. All data starts empty. The demo wedding, bookings, clock and cold wave are synthetic. No real communications, payments, live weather, device location or vendor calls.

## Run locally

Use Node 22.13 or later, npm and Chrome. Run in this directory. First install and build, then initialize the local database once.

```sh
npm run install:ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_nifty_hardball.sql
npm run dev -- --port 5249 --hostname 127.0.0.1
```

Open http://127.0.0.1:5249/organizer for the local simulated organizer identity. In another terminal, `npm run seed` adds a new sample. `npm run reset` removes local sample weddings and their invitations for the development user before reseeding. `node scripts/sample.mjs --reset --empty` removes those samples without reseeding. Keep the emulator on loopback. Never deploy a raw Worker trusting identity headers outside the Sites authentication boundary. Hosted migrations run automatically.

## Rehearse the change

1. Choose **Explore Mira & Arjun’s wedding**. Open **Riya’s invitation**, then **Create private link** and **Open invitation**. Use a second window for the guest. On the private deployment only the signed-in Site owner can access either view. Guest links last seven days. The guest session lasts one day. Revoke from the same invitation controls.
2. Accept the invitation or continue to Today. Confirm Jaipur Junction at 15:20 and Gate 2 at 15:35. The Schedule includes the Lotus Hall ceremony and Garden Lawn reception.
3. Back in the organizer, the city and time above the next event, then **Simulate cold wave** and **Review plan**. Check the cap, remaining budget, rejected halls and Riya’s seat. **Approve** once. On the guest screen open the revised route. Try both doors, My seat, the 2D plan and the text directions. History records the sandbox reference and real planner evidence.
4. To challenge the solver, begin a fresh sample from the city and time above the next event. Choose Plan a change and set the cap to ₹30,000. Review the independently checked ₹38,000 adjustment. For a lock challenge, use Manage → Seating to lock a lawn seat and simulate the cold wave again.

Type “Where is Riya seated?”, “What changed?” or “Move the reception indoors for up to ₹50,000”. A new wedding starts with zero guests. Add an attending guest and a pickup, then generate a seating proposal from Manage → Seating. New weddings use an initials motif in place of the sample couple.

## Try a disrupted journey

1. Open the Jaipur wedding at 15:00 and Riya’s invitation in another window. Continue to Today. The original Gate 2 pickup is at 15:35.
2. Select the organizer’s city and time, then **Riya · Train 45 min late, cab cancelled**. The guest sees the cancellation and a revised train arrival of 16:05. The organizer gets one **Review travel** decision. A guest’s own delay report can also trigger a review, but never cancels a booking.
3. Open the review. Kesar Cars costs an additional ₹350 and reaches the venue at 16:45. Pink City Rides costs ₹300 and arrives at 16:50. Both skip the hotel stop and retain the room. A cheaper car misses the 17:00 ceremony.
4. Select **Try alternatives if declined**, expand **Provider response**, choose **First choice declines**, then approve. Only the named, eligible backup may run. The guest’s pickup moves to 16:20. History records the decline, single confirmation, revision, cost and Strands evidence. Choose **All decline** instead to test an unsuccessful attempt. Nothing is charged. Select **Normal** to retry.
5. Use **Manage → Travel bookings** to switch guests or compare cab, train and hotel options. In the Jaipur wedding, Durgapura is the local departure station. Train options must leave at least ten minutes for a booked pickup. For a new cab, add a station arrival and pickup point in **Transport**. To withdraw a confirmed hall, use **Manage → Halls → Current → Report hall cancellation**. The invitation pauses outdated seat directions until a new hall is approved.

The provider inventory, transfers, prices and responses are simulated. The app makes no rail, cab, hotel, payment, messaging or weather API calls. The server keeps reservations and failed attempts in the wedding record. Fares are incremental changes. Cancelling an existing booking does not assume any refund. The ₹500 travel review limit is editable. A cap never authorizes a charge on its own. The local AWS Strands graph checks connections and spending in parallel, then compares the shortlist with the inventory. Approval rechecks the chosen options, availability, guest needs, timing, budget and revision in the same conditional write as the receipt. Repeating a completed request returns the original outcome.

For the original ₹22,000 balance after the hall move, start with a fresh Jaipur wedding. If the ₹300 backup ride is approved first, the same move leaves ₹21,700. Approving the ₹350 ride instead leaves ₹21,650.

## Tests

```sh
npm run check
npm test
npx playwright install webkit
CHROME_CHANNEL=chrome node tests/navigation.browser.mjs
# With development server on port 5249
npm run test:access
npm run test:travel
npm run test:flow
# With npm start -- --port 5250 in another terminal
node tests/worker.mjs
```

The flow test takes still screenshots under the parent directory's artifacts folder. Browser tests use local synthetic fixtures and create new samples. Worker tests emulate two trusted dispatch identities locally. They never send those headers to a hosted origin.

## Boundaries

Sites supplies organizer identity. Invitation secrets travel in URL fragments, are removed before exchange and are stored as SHA-256 digests. Separate guest endpoints return only that guest’s own assignments, itinerary and public geometry. All organizer reads and writes check ownership. An atomic compare-and-swap covers the version, sandbox slot, assignments, receipts, budget and audit. The hosted graph runs venue and logistics checks before a deterministic seat matcher and independent verification. The UI never claims global optimality.

The optional sibling Python service uses Strands, OR-Tools and an opt-in Vertex AI check. It uses the same approval and privacy boundary. Hosted review needs no cloud model or AWS keys. See the parent project README for live configuration, usage limits and tests. Avoid personal data. All paths use an illustrative property layout and require confirmation with venue staff for real events.

## Credits

Built with GPT-6.3 Astra through Codex and Claude Opus for the guest and review design. Still artwork uses OpenAI image generation. DM Sans, Fraunces and Cormorant Garamond use SIL OFL 1.1. React, Vinext, Next.js, Three.js, QRCode, Zod and Playwright's surrounding web tooling retain their package notices. Strands and Playwright are Apache-2.0, Lucide uses ISC with MIT-derived icons, jsQR is Apache-2.0 and Drizzle is Apache-2.0. The supplied framework starter and its licenses are retained. See package-lock.json for exact versions and STARTER.md for platform-specific details.
