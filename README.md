# BaraatOS

[**Open the live demo**](https://baraatos-jaipur.avichaldwivedi2005.chatgpt.site/) · [Film captions](evidence/monsoon/BaraatOS.en.srt) · [AWS test results](VERIFICATION.md)

A wedding organizer can look after several weddings in the same workspace. Ask **What needs my attention?** to see pending decisions across the assigned weddings, then open one couple’s plans. Each guest has a private invitation with their itinerary, room, ride and route to their seat.

## Try it without signing in

1. Choose **Try as organizer**, then open **Pending** for **Mira & Arjun**. Riya’s train is 45 minutes late, her cab is cancelled and rain threatens the outdoor reception.
2. Ask “Which cab gets Riya there by five and still leaves enough for Amber Hall?” Compare the options before approving the ₹300 pickup.
3. In a second tab of the same browser, reopen the [homepage](https://baraatos-jaipur.avichaldwivedi2005.chatgpt.site/) and choose **Open Riya’s invitation**. Ask “Meri cab kab aayegi?” or open **Memories** to try instant photo sharing. Use sample data only.

Each browser gets a separate six-hour demo. The public app runs on ChatGPT Sites with D1 storage. It uses AWS Strands Agents graphs for travel and venue checks and answers questions with built-in tools. The optional Python model service is disabled. The demo simulates disruptions, bookings and payments. The AWS cloud tests below ran separately in Sydney and their resources have been removed.

## When plans change

A late train and a cancelled pickup compete with the rain contingency for the last ₹38,300. [Follow an alert through AWS](planner/aws/disruptions/README.md) from a wedding-scoped EventBridge rule to Lambda, encrypted SQS and local Studio. CloudWatch records the delivery outcome. The organizer sees a decision and approves the expense.

[![The tested Sydney alert path](evidence/monsoon/architecture.png)](planner/aws/disruptions/README.md)

[Three simulated disruptions](evidence/monsoon/alerts.json) · [Live SQS redelivery](evidence/monsoon/redelivery.json) · [Matching Pending decision](evidence/monsoon/pending.png) · [Verification](VERIFICATION.md)

## Memories

Guests open **Memories** on their invitation. Pick a name and event, or choose **Photos of me**, **My uploads**, **Bride**, **Groom**, **Together** or **Favourites**. Guests decide whether to tag themselves. Organizers can enable **Instant sharing** for new photos at one wedding, choose the cover and export the published selection. Review is on by default. Only guests invited to the event can see its shared photos.

[Guest album](evidence/memories/guest.png) · [Name and event filters](evidence/memories/filters.png) · [Organizer album](evidence/memories/organizer.png)

The [live photo test](evidence/memories/s3.json) used private Amazon S3, EventBridge, Lambda and CloudWatch. Studio enforced invitation scope and approval. The temporary AWS resources were removed. Local rehearsals keep the images in D1 by default. See [setup and cleanup](site/aws/README.md).

## Run locally

Use Node.js 22.13 or later and npm. Run these commands from the project root.

```sh
cd site
npm run install:ci
npm run build
npm run studio
```

Open [All weddings](http://127.0.0.1:5249/organizer?screen=weddings&wedding=all). The local launcher applies the migrations, uses an isolated demo identity and seeds four fictional weddings on the first run. Keep the local identity adapter on loopback. On a configured Mac, [Open BaraatOS.command](Open%20BaraatOS.command) also starts the app and can enable the optional Google Cloud service.

## Try the local two-window demo

Open **Mira & Arjun** and create a private link for Riya Shah. Open it in a separate private window. Choose **Train 45 minutes late** in the organizer’s rehearsal controls, then ask which cab can reach the ceremony by five and still leave enough for Amber Hall.

A ₹300 ride leaves ₹38,000 for the indoor reception. A ₹350 ride would prevent the move. Approve the ride and watch Riya’s invitation update. Ask “Meri cab kab aayegi?” there. Before approving the hall, open **Seating → Reception → Relationships**. Ask to keep the Bose and Kapur families at least eight metres apart, place Diya Mehta next to caregiver Neha Mehta, and bring the Shah family near the stage. Preview each request, edit the rules and approve seating. Check the four step-free routes and approve Amber Hall separately.

The [organizer preview](evidence/monsoon/relationships.png) shows the measured separation and who moves. On [Riya’s private invitation](evidence/monsoon/table.png), Table 2, Seat 5 has an interactive map. Ayan and Leena have opted in for this reception. Names disappear when sharing is withdrawn.

See the [step-by-step rehearsal](site/README.md#replay-the-rainy-evening-in-two-windows) for direct links, reset instructions and test commands. Weather, people, reservations, payments and transport availability are simulated.

## How it works

- [Studio](site/components/Studio) and the [guest experience](site/components/StudioGuest) use [versioned storage and membership checks](site/server/store.ts). The application issues private invitation sessions and restricts guest data to [their own view](site/lib/guest-view.ts).
- AWS Strands Agents for TypeScript coordinates [travel](site/server/travelGraph.ts) and [venue](site/server/hosted.ts) checks. The [comparison](site/server/impact.ts) tests each eligible fare on a separate copy of the plan. [Approval](site/server/workflow.ts) revalidates the outstanding decisions.
- The [optional Python assistant](planner/intent.py) uses Strands with Gemini on Vertex AI to select read-only tools. The [stream](site/server/assistant-stream.ts) delivers tool status and verified data for [interactive answer cards](site/components/AnswerCards.tsx). The organizer controls spending.
- The app runs locally without a cloud account. To enable live model calls, follow the [Vertex setup and usage limits](site/README.md#start-a-rehearsal). [The Python planner](planner/README.md) and [optional synchronous planner Lambda](planner/aws/README.md) are separate from the local app.

## Verify the implementation

From `site`, run `npm test` and `npm run check`. For Python integration tests, first install the site dependencies, then run `uv sync --frozen --python 3.12` and `uv run pytest -q` from `planner`.

[Project credits](site/README.md#credits) cover the software and artwork.

## Earlier rain film

[![BaraatOS · A rainy evening in Jaipur](output/rain/BaraatOS-Thumbnail.jpg)](output/rain/AWS.md)

These [AWS notes](output/rain/AWS.md), [recorded checks](output/rain/Checks.md), [dialogue](planning/RAIN-DIALOGUE.txt) and [captions](output/rain/BaraatOS.en.srt) describe the earlier film. They predate the live alert relay, relationship-aware seating and Memories.
