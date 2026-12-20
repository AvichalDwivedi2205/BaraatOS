# BaraatOS Studio

The organizer starts with assigned weddings in Jaipur. **All weddings** combines deadlines and search results, while each wedding keeps its own plans, conversations, approvals and balance. Guests use a private invitation to see only their itinerary, ride, room, event changes and directions.

## Open the hosted demo

A signed-out visitor can start as the organizer or open Riya’s invitation from the homepage. Either option creates the same four sample weddings for that browser. Use **Demo options** to switch roles. The Mira and Arjun sample starts with instant photo sharing enabled. Use fictional data only.

The six-hour demo pass is a random HTTP-only cookie. D1 stores its digest and expiry. Demo invitations expire with that pass. Starting a new demo cleans up expired workspaces in batches of twelve, with up to 200 active passes. Signed-in organizers always use their platform identity and can create their own weddings or assign other organizers. This deployment depends on the Sites identity gateway. Never put the local identity adapter on a public interface.

Run `node tests/demo.mjs` against a running local Studio instance to check both visitor roles. To check a deployed Site, set `BARAATOS_DEMO_URL` to its HTTPS origin without a trailing slash and run `node tests/demo.mjs` and `npm run test:monsoon`. These checks use disposable demo sessions and synthetic data.

## Start a rehearsal

On this Mac, double-click **Open BaraatOS.command** in the workspace root. If the local app is already running, use [All weddings](http://127.0.0.1:5249/organizer?screen=weddings&wedding=all). The launch script uses Google Cloud when a local Python environment and configured project are available.

For a fresh checkout, use Node 22.13 or later, npm and Chrome. Run from the site directory.

```sh
npm run install:ci
npm run build
npm run studio
```

The Studio command launches a loopback-only Worker and a local demo identity. It applies all pending migrations to a separate database in `.wrangler/studio` and seeds four sample weddings once. Port 5249 is the app. Port 5250 is the private Worker emulator for isolated tests. Never expose these local ports to a network. The demo identity is a convenience for local rehearsals. A real deployment needs a trusted identity gateway.

For live tool selection and wording, run `uv sync --frozen --python 3.12` in the sibling planner directory. Start with `npm run studio -- --vertex` in site using Google Cloud application-default credentials. This adds a token-protected loopback service on port 8101. Gemini can request a read-only tool from the set for this role. The Worker verifies access, resolves identifiers and values, and renders replies with constrained wording. The assistant cannot approve spending.

Live mode uses a redacted question and optionally a previous question. Free text may still contain sensitive details. Use fictional data. Some requests make two billable calls. A persistent local ledger guards the assistant with 50 attempted calls across restarts per machine and OS user. If the service is off, unavailable or over its allowance, ordinary questions use local matching. The browser’s optional voice features depend on speech support and permissions, and the browser may use its own speech service.

## Replay the rainy evening in two windows

1. [All weddings](http://127.0.0.1:5249/organizer?screen=weddings&wedding=all) opens on four assigned weddings in a fresh rehearsal profile. Choose **Chat** and ask “What needs my attention?” Open **Pending** and select Mira & Arjun. Fresh profiles start with a rain forecast and ₹38,300 available. To restart or switch from an older rehearsal, use **A rainy evening in Jaipur** in [rehearsal controls](http://127.0.0.1:5249/organizer?screen=sample&wedding=mira). Starting over replaces the owned sample weddings and invalidates their links.
2. In [Riya’s invitation](http://127.0.0.1:5249/organizer?screen=pass&wedding=mira&guest=riya), choose **Create private link**. Open the link in a private window, select **View my day** and leave it visible. Her train is due at 3:20 pm and her pickup is at 3:35 pm.
3. In [rehearsal controls](http://127.0.0.1:5249/organizer?screen=sample&wedding=mira), choose **Train 45 minutes late** under the current couple. The existing invitation remains active. It now shows a 4:05 pm arrival and the cancelled cab.
4. In [Mira & Arjun’s chat](http://127.0.0.1:5249/organizer?screen=home&wedding=mira), ask “Which cab gets Riya there by five and still leaves enough for Amber Hall?” Try both fares inside the answer. Kesar Cars at ₹350 leaves ₹37,950, which is ₹50 short. Pink City Rides at ₹300 leaves ₹38,000. The ₹220 vehicle arrives too late. A preview never books a ride.
5. Open **Review pickup**, review the current quote and approve ₹300. Watch the guest window update to Gate 2 at 4:20 pm. In **Ask BaraatOS** try “Do I go to my hotel first?” and “Meri cab kab aayegi?” Riya goes directly to Kesar Bagh by 4:50 pm and keeps Room 204.
6. In organizer chat ask “Wait, how much do we have left for the reception?” Preview Amber Hall, then remove the preview. Under **Pending**, review the move, open **See seating & checks**, then **Checks** and **How this was checked**. Approve the ₹38,000 move separately. **History** holds both receipts. The remaining balance is ₹0.
7. In the guest assistant, ask “Show my schedule”. Choose the reception and **View directions**. Open the 3D hall and tap **My seat**. The route begins at the west entrance and ends at Table 12, Seat 4. A 2D map is also available. In organizer chat the same schedule question opens a picker across the current scope with a link to the selected event.

Try **Travel & stays** for other guests and train or hotel quotes. In the separate **Two decisions** scenario, choose **Try alternatives if declined** and set **Booking details → Provider response → First choice declines**. A backup is attempted only when explicitly allowed and still feasible. Use **Guests → Rooms** for stays and **Budget → Organizers** for assignment controls on a selected wedding. The organizer menu can copy a user ID. Only the owner can change assignments.

## Rehearse the seating changes

After the ride approval in step 5, open [Reception relationships](http://127.0.0.1:5249/organizer?wedding=mira&screen=seats&event=reception&view=rules). Try each request in **Ask for a seating change** and select **Preview**.

1. Keep the Bose and Kapur families at least 8 m apart.
2. Seat Diya Mehta next to caregiver Neha Mehta.
3. Bring the Shah family close to the stage.

Select a rule to highlight the tables. Edit with the pencil and preview again. Separation is measured between table centres. A 100 m minimum blocks approval in this room. Change it to 8 m and the closest tables are 12.5 m apart. Same-table groups, separation and caregiver adjacency are mandatory. Near-stage and nearby requests are preferences. The organizer can inspect trade-offs before approving. Requests are scoped to one event and only structured rules are saved.

Choose **Approve seating**. Reopen **Pending** and review Amber Hall on the new plan before approving the move. In this variant Riya gets Table 2, Seat 5. Select **My seat** on her invitation. Tap the chairs or use arrow keys to inspect the immediate neighbours. Only people who opted in for this event are named. Each guest controls **Show my name to my table**. The published seating, invitation and name-sharing checks run on the server.

Use `npm run test:monsoon` against a built Studio rehearsal for the organizer, two guests and an unrelated organizer. It uses local Chrome and isolated fictional identities. Set STUDIO_PORT when using a different launcher port. The [alert runbook](../planner/aws/disruptions/README.md) covers local replay and the verified AWS transport.

## Share a photo in Memories

The organizer can turn on **Instant sharing** in Memories for this wedding. Invited guests choose **Share photos** to publish directly to the event after processing. Pending uploads stay private. Turning it off restores review for new uploads. The steps below use the default review setting.

1. In Riya’s invitation, open **Memories → Add photos**. Choose a fictional photo, set **Reception**, add a caption and mark **Bride** or **Groom** if applicable. Send it for approval. It appears in **My uploads**. Only the uploader and organizers can see it so far.
2. In [the organizer album](http://127.0.0.1:5249/organizer?wedding=mira&screen=memories), open the approval notice. Check the image and caption, edit the couple tags if needed and choose **Approve photo**. An organizer can also remove it. Use the pencil beside Memories to set the couple’s searchable display names.
3. In another reception invitation, open the approved photo. **Tag myself** makes your name searchable by other guests invited to that event. **Remove my tag** withdraws it. Use **Photos of me** to find pictures you have tagged, including pictures shared by others. This works independently of tablemate consent.
4. Combine a person, event and collection with a caption search. Sort by newest upload, oldest upload, likes, event order or name. Swipe in the viewer, use its arrows or press the keyboard arrow keys. Heart a photo to save it in **Favourites**. Guests can download a photo and remove their own uploads. Organizers can set a cover and download the published selection as a ZIP.
5. Run `npm run test:memories` against a built local rehearsal in Chrome. Use the same STUDIO_PORT as the launcher. The test creates its own sample identities. It covers two organizers, three private guest sessions, moderation, event boundaries, name consent, downloads and a revoked invitation.

Only the Mira and Arjun rehearsal comes with example photos. Real weddings start empty. Local storage is the default. [Private S3 setup](aws/README.md) documents the optional processor, tested scope and limits.

## Scope and checks

The app uses D1, versioned writes, guest session cookies and the AWS Strands TypeScript SDK. It independently verifies planning outcomes and rechecks outstanding decisions after changes. Real reservation providers, train status, weather, outbound messaging and payments are simulated. Directions use modeled venue layouts and public landmarks. Test actual venues and accessibility before operational use.

From site, run `npm run check`, `npm run lint` and `npm test`. With the offline rehearsal running, use `npm run test:studio`, `npm run test:latency -- --winter` and `node tests/worker.mjs`. The access test adds a sample to its local organizer. Run `STUDIO_PORT=5273 npm run studio` separately, then `BARAATOS_URL=http://127.0.0.1:5273 npm run test:access` to keep it away from the demo profile. Use `node tests/navigation.browser.mjs` for Chromium and WebKit map checks. The older `tests/flow.mjs` and `tests/travel.mjs` describe the previous interface. The package scripts now target Studio.

For the standard Sites developer profile, build first and apply the following to a **fresh** local D1 store. On an existing store, apply only the missing migrations in order. Stop Studio before using the same app port.

```sh
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_nifty_hardball.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_studio.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0002_memories.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0003_album_sharing.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0004_demo_passes.sql
npm run dev -- --port 5249 --hostname 127.0.0.1
```

This profile uses the local Sites login and the existing `.wrangler/state` store. No cloud database, hosted Site or production infrastructure is updated by these commands.


## Credits


Built with GPT-6.3 Astra through Codex and Claude Opus for the guest and review design. Still artwork and the nine fictional album photos use OpenAI image generation. Photo handling uses jpeg-js (BSD-3-Clause), aws4fetch (MIT) and fflate (MIT). DM Sans, Fraunces and Cormorant Garamond use SIL OFL 1.1. React, Vinext, Next.js, Three.js, QRCode, Zod and Playwright's surrounding web tooling retain their package notices. Strands and Playwright are Apache-2.0, Lucide uses ISC with MIT-derived icons, jsQR is Apache-2.0 and Drizzle is Apache-2.0. The supplied framework starter and its licenses are retained. See package-lock.json for exact versions and STARTER.md for platform-specific details.
