# BaraatOS

BaraatOS keeps a wedding organizer’s decisions and a guest’s next destination on one versioned plan. This is a private design-review build for Winter Hacks. The planner can propose a reservation. Only the organizer can approve it. All bookings, the winter alert, personal details and travel arrangements are synthetic. No external notifications, payments or live bookings are enabled.

[Films and chapters](planning/RECORDINGS.md) · [Demo and setup](site/README.md) · [Release checks](VERIFICATION.md) · [Screenshots](evidence/screens) · [Live Vertex run](evidence/vertex.json) · [AI and artwork](ARTWORK.md)

## Run the app

Use Node 22.13 or later with npm and Chrome. The app works with no AWS account or model keys. Run these steps once on a fresh checkout.

```sh
cd site
npm run install:ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_nifty_hardball.sql
npm run dev -- --port 5249 --hostname 127.0.0.1
```

Open http://127.0.0.1:5249/organizer. Local sign-in uses a simulated organizer on loopback. After setup, the final command alone restarts the app without erasing edits. In a second terminal in `site`, `npm run seed` adds one fresh wedding. `npm run reset` deletes only sample weddings, their links and sessions for the local development identity, then reseeds. The initial welcome offers the same sample or a new empty wedding.

## Demonstrate in two windows

1. Explore the sample. Under **Riya’s invitation**, create a private link, then open it in a separate window. Use a clean second browser context locally to demonstrate separation. On the private Codex Site use a second tab under the owner's sign-in. The invitation link is independent from the organizer’s records.
2. Accept or continue to Today. Show the train arriving at 15:20, cab RJ 14 KB 0707 at Gate 2 at 15:35, Lotus Hall at 17:00 and Garden Lawn at 19:00. Ask “Where is Riya seated?” in the organizer window.
3. Select the city and time above the next event, then **Simulate cold wave**. Review the options, including the capacity shortfall at Pearl and cost at Palace. Show the seat preview. The invitation still says Garden Lawn. Approve once.
4. Watch the guest page update. Open the revised route and use **My seat** to focus on Table 12, Seat 4. Compare both entrances and the 2D plan. The ceremony and cab are unchanged. In History, expand the actual Strands evidence and read the sandbox reference. ₹60,000 was uncommitted before approval and ₹22,000 remains. The separate change limit has ₹12,000 of headroom.
5. For a blocked run, start a fresh copy from the city and time above the next event. Plan an indoor change capped at ₹30,000. The checked minimum is ₹38,000. Lock a lawn chair under Manage → Seating and check that the organizer must explicitly release it before a move.

## Try a disrupted journey

1. Open the Jaipur wedding at 15:00 and Riya’s invitation in another window. Continue to Today. The original Gate 2 pickup is at 15:35.
2. Select the organizer’s city and time, then **Riya · Train 45 min late, cab cancelled**. The guest sees the cancellation and a revised train arrival of 16:05. The organizer gets one **Review travel** decision. A guest’s own delay report can also trigger a review, but never cancels a booking.
3. Open the review. Kesar Cars costs an additional ₹350 and reaches the venue at 16:45. Pink City Rides costs ₹300 and arrives at 16:50. Both skip the hotel stop and retain the room. A cheaper car misses the 17:00 ceremony.
4. Select **Try alternatives if declined**, expand **Provider response**, choose **First choice declines**, then approve. Only the named, eligible backup may run. The guest’s pickup moves to 16:20. History records the decline, single confirmation, revision, cost and Strands evidence. Choose **All decline** instead to test an unsuccessful attempt. Nothing is charged. Select **Normal** to retry.
5. Use **Manage → Travel bookings** to switch guests or compare cab, train and hotel options. In the Jaipur wedding, Durgapura is the local departure station. Train options must leave at least ten minutes for a booked pickup. For a new cab, add a station arrival and pickup point in **Transport**. To withdraw a confirmed hall, use **Manage → Halls → Current → Report hall cancellation**. The invitation pauses outdated seat directions until a new hall is approved.

The provider inventory, transfers, prices and responses are simulated. The app makes no rail, cab, hotel, payment, messaging or weather API calls. The server keeps reservations and failed attempts in the wedding record. Fares are incremental changes. Cancelling an existing booking does not assume any refund. The ₹500 travel review limit is editable. A cap never authorizes a charge on its own. The local AWS Strands graph checks connections and spending in parallel, then compares the shortlist with the inventory. Approval rechecks the chosen options, availability, guest needs, timing, budget and revision in the same conditional write as the receipt. Repeating a completed request returns the original outcome.

For the original ₹22,000 balance after the hall move, start with a fresh Jaipur wedding. If the ₹300 backup ride is approved first, the same move leaves ₹21,700. Approving the ₹350 ride instead leaves ₹21,650.

## What runs where

- **Review deployment** uses Codex Sites, Vinext, React, TypeScript, a Cloudflare Worker and D1. The actual AWS Strands TypeScript SDK schedules venue and logistics checks, joins their revision-scoped evidence and runs deterministic seat matching. History identifies the rules-based planner and shows its evidence. It has no model credentials. The signed-in Site owner is the only person granted review access.
- **Local planner** uses [AWS Strands for Python, FastAPI and OR-Tools CP-SAT](planner/README.md). Both implementations use the same plan fields, routes, approval checks, UI and storage. They use different seating algorithms. Do not claim identical results on arbitrary layouts or an optimal solution.
- **Live application check** uses Gemini 3.1 Flash-Lite on Vertex AI through the Strands Gemini adapter. It checks an anonymous numeric matrix of venue constraints against a deterministic result. No guest names or messages are sent. One measured non-guided request used 346 tokens and produced an unapproved Amber Hall draft. Guided commands skip inference. The model has no booking tool. Bedrock and Nova were left unused.
- **AWS infrastructure** includes a prepared [private Lambda option](planner/aws/README.md). The handler, packaging and template were tested locally. No AWS service was provisioned. The [event brief](https://www.wemakedevs.org/aws/winter) and [rules](https://www.wemakedevs.org/aws/winter/rules) cover the AWS open-source route. Show the actual run in History when recording. Keep proof of entrant eligibility, enrollment, registration and check-in separate from these technical tests.

## Run the optional planner

From the root, install Python 3.12 dependencies with `cd planner && uv sync --frozen --python 3.12`. For a no-inference rehearsal, run `AWS_EC2_METADATA_DISABLED=true uv run uvicorn app:app --host 127.0.0.1 --port 8100 --no-access-log` from that folder. In `site/.dev.vars` set only `PLANNER_URL=http://127.0.0.1:8100`. Restart the website on port 5249. Keep the service on loopback.

For a **billable opt-in** rehearsal stop those servers, set aside any existing local `.dev.vars`, and use configured application-default Google credentials. The launcher creates an ephemeral server token and starts both processes. Use a second terminal for the live test or type an explicit request in the app.

```sh
cd site
GOOGLE_CLOUD_PROJECT="$(gcloud config get-value project)" ./scripts/dev-live.sh
# Optional second terminal, also in site
BARAATOS_ALLOW_VERTEX=1 node tests/live.mjs
```

The $150 project ceiling is a limit, not a spending target. A local ledger reserves at most 50 Vertex attempts across restarts for one machine and OS user, with a 4,096-byte prompt plus schema limit and 384 output tokens per attempt. At [Google’s standard global prices](https://cloud.google.com/model-garden/pricing), the documented allowance is below $0.14 over all 50 attempts. The single 346-token run is estimated below $0.001. Billing statements and unrelated account activity are outside this guard. Keep the ledger intact. The hosted review makes no paid model calls.

## Privacy, audit and handoff

A single conditional D1 write updates the sandbox reservation, assignments, spending, history, approval receipt and revision together. An unavailable venue or stale revision cannot advance a proposal. An expiring opaque invitation is exchanged from a fragment for an HTTP-only session, and revocation removes access immediately. Guest APIs derive scope from the session. Visible tabs poll every three seconds and refresh on reconnect. Navigation is a model of the venue, with public QR landmark IDs and accessible routes. It makes no live-position claim. A production venue would need a field audit. This release is for synthetic events. The single-document store should be normalized before large-scale production.

The top-level project includes a snapshot of the nested Site source. The Site has its own private Git history in the working directory. After subsequent Site edits, commit the intended nested revision and update that snapshot before handing off a new copy. The original [planning notes](planning/BUILD-PLAN.md) and [preflight](planning/AWS-PREFLIGHT.md) describe earlier targets. The implementation and release evidence here supersede those targets.

GPT-6.3 Astra coordinated and implemented the app, tests and integrations through Codex. Claude Opus designed and implemented the guest, booking and review views. The [original stills and prompts](ARTWORK.md) use built-in OpenAI image generation. AI assistance and third-party licensing are documented here, in [the site notes](site/README.md) and [the planner notes](planner/README.md).

GPT-6.3 Astra captured and edited the [launch film and full walkthrough](planning/RECORDINGS.md) locally. The [shooting script](planning/FILM-PLAN.md) preserves the original plan. The MP4s and caption files stay in the local artifacts folder. There has been no public launch, video upload or competition submission. CSV import, voice commands, drag editing, vendor quotes, categorized expenses and hotel inventory remain P1.
