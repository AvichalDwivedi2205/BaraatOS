# BaraatOS

A wedding organizer can look after several weddings in the same workspace. Ask **What needs my attention?** to see pending decisions across the assigned weddings, then open one couple’s plans. Each guest has a private invitation with their itinerary, room, ride and route to their seat.

[![BaraatOS · A rainy evening in Jaipur](output/rain/BaraatOS-Thumbnail.jpg)](output/rain/AWS.md)

[How we used AWS](output/rain/AWS.md) · [Recorded checks](output/rain/Checks.md) · [Demo dialogue](planning/RAIN-DIALOGUE.txt) · [English captions](output/rain/BaraatOS.en.srt)

## Run locally

Use Node.js 22.13 or later and npm. Run these commands from the project root.

```sh
cd site
npm run install:ci
npm run build
npm run studio
```

Open [All weddings](http://127.0.0.1:5249/organizer?screen=weddings&wedding=all). The local launcher applies the migrations, uses an isolated demo identity and seeds four fictional weddings on the first run. Keep the local identity adapter on loopback. On a configured Mac, [Open BaraatOS.command](Open%20BaraatOS.command) also starts the app and can enable the optional Google Cloud service.

## Try the two-window demo

Open **Mira & Arjun** and create a private link for Riya Shah. Open it in a separate private window. Choose **Train 45 minutes late** in the organizer’s rehearsal controls, then ask which cab can reach the ceremony by five and still leave enough for Amber Hall.

A ₹300 ride leaves ₹38,000 for the indoor reception. A ₹350 ride would prevent the move. Approve the ride and watch Riya’s invitation update. Ask “Meri cab kab aayegi?” there. Review the step-free requests and approve Amber Hall separately. The same invitation now leads to Table 12, Seat 4.

See the [step-by-step rehearsal](site/README.md#replay-the-rainy-evening-in-two-windows) for direct links, reset instructions and test commands. Weather, people, reservations, payments and transport availability are simulated.

## How it works

- [Studio](site/components/Studio) and the [guest experience](site/components/StudioGuest) use [versioned storage and membership checks](site/server/store.ts). The application issues private invitation sessions and restricts guest data to [their own view](site/lib/guest-view.ts).
- AWS Strands Agents for TypeScript coordinates [travel](site/server/travelGraph.ts) and [venue](site/server/hosted.ts) checks. The [comparison](site/server/impact.ts) tests each eligible fare on a separate copy of the plan. [Approval](site/server/workflow.ts) revalidates the outstanding decisions.
- The [optional Python assistant](planner/intent.py) uses Strands with Gemini on Vertex AI to select read-only tools. The [stream](site/server/assistant-stream.ts) delivers tool status and verified data for [interactive answer cards](site/components/AnswerCards.tsx). The organizer controls spending.
- The app runs locally without a cloud account. To enable live model calls, follow the [Vertex setup and usage limits](site/README.md#start-a-rehearsal). [The Python planner](planner/README.md) and [proposed Lambda deployment](planner/aws/README.md) are separate from the local app.

## Verify the implementation

From `site`, run `npm test` and `npm run check`. For Python integration tests, first install the site dependencies, then run `uv sync --frozen --python 3.12` and `uv run pytest -q` from `planner`.

The current [architecture diagrams](planning/RAIN-AWS-CLOSE.html) distinguish the working application from the proposed AWS deployment. [Earlier plans](planning/BUILD-PLAN.md) and [prior test notes](VERIFICATION.md) document the development process. [Project credits](site/README.md#credits) cover the software and artwork.
