# Design review verification

Checks were run on 18 December 2026. These are local results unless the row explicitly identifies a remote operation. The private Site was deployed from the same UI and worker sources. Commands use the root working directory. The web tests require a running server on 5249, with the production emulator on 5250 for the final worker test. Both require the local migration described in the README.

| Command or operation | Result |
| --- | --- |
| `cd site && npm run install:ci && npm run build` | Pass. The framework split 3D into a separately loaded chunk. Vite warns about a large JavaScript chunk. |
| `cd site && npm run check` | Pass. TypeScript reported no errors. |
| `cd site && npm test` | 26 passed. Includes solver, money, locks, malformed output, replay, real Strands graph execution in workerd with outbound access denied, geometry, QR and route parity. |
| `cd planner && uv run pytest -q` | 40 passed. Includes real Python Strands, CP-SAT, independent verification, mocked Vertex transport, Lambda handler and packaging checks. |
| `cd site && npm run test:access` | Nine passed. Anonymous and cross-guest requests denied, revocation, stale writes, inventory withdrawal, reject, idempotent replay, concurrent edits, delay and decline. |
| `cd site && npm run test:flow` | Pass with two isolated browser contexts. The latest isolated run took 2,866 ms from approval to guest-visible Amber. This is a local observation. |
| `cd site && CHROME_CHANNEL=chrome node tests/navigation.browser.mjs` | Five passed. Chromium at 360, 390 and 1440 px and WebKit at 360 and 390 px. Includes forced WebGL failure, keyboard, step-free detours, valid and invalid QR images, and touch targets. |
| `node checks/edit.mjs` | Pass. New wedding, no inherited guests, travel edit, seating and lock, keyboard dismissal, reload, 360 px. |
| `node checks/refresh.mjs` | Pass. Offline guest sees last published chair. Reconnection replaces an open Garden Lawn route with Table 12, Seat 4 in Amber. |
| `cd site && npm start -- --port 5250` then `cd site && node tests/worker.mjs` in another shell | Pass. Two simulated dispatch users, another owner denied read, draft and approval, real Strands execution and one transaction. |
| `cd site && BARAATOS_ALLOW_VERTEX=1 node tests/live.mjs` with live service | Pass. One Vertex call was made by the organizer application. [Sanitized evidence](evidence/vertex.json) includes graph timing, model, token count and zero approvals. |
| Private Sites deployment and access check | Pass. Owner-only access, one allowed account, no additional editors. With a service credential but no user identity, the guest shell returned 200, organizer redirected to sign-in, and both scoped APIs returned 401. Full interaction was verified locally. |
| Live AWS Lambda or Bedrock | Not run. The application uses real AWS open-source Strands. No AWS-hosted compute claim. |
| Public guest distribution, launch film and submission | Deferred pending design review. Separate silent screen recordings are for private review. |

The [screenshots](evidence/screens) are real browser stills of the app with synthetic records. The automated flow writes a complete set under `artifacts/`. Keyboard and reduced-motion paths were exercised. No external accessibility certification, real on-site routing test or authenticated hosted multi-user trial was performed.

## Private design revision

The second private Sites version uses the same source as site commit `ba81ff6`. The owner-only access policy is unchanged. The new organizer clock opens Wedding day, where the simulated cold wave is available. The test recordings use a separate database and editable transport fields set to Jaipur Express and KBG 07. The original fixtures remain available. The launch film still awaits review.

The updated site passed `npm run check`, `npm test`, `npm run build` and `npm run lint` with four image optimization warnings. Run `BARAATOS_URL=http://127.0.0.1:5288 npm run test:access` and `BARAATOS_URL=http://127.0.0.1:5288 npm run test:flow` from the site with an isolated preview on port 5288. Both ran successfully. The flow checked both roles at 360, 390 and 1440 pixels.

## Clean export and process restart

A fresh extraction of the project ZIP passed the installation, build, initial D1 migration, type check and all 26 TypeScript tests. With the development server started on 5249, `npm run seed` and `npm run test:access` passed. After stopping and restarting the server with the same local database, a new authenticated browser observed Amber Hall, exactly one approval receipt, ₹22,000 remaining and two unresolved guest reports.

## Booking and disruption recovery

The private update uses site commit `8903220`. The separate release checks below were run from `site` with a local D1 database. The browser checks used two independent sessions and the access suite used a third guest context. The measurements are individual local runs.

| Command | Result |
| --- | --- |
| `npm run check`, `npm run lint`, `npm run build` | Passed. Lint retained four image optimization warnings. |
| `npm test` | 34 passed, including connection and spend verification, a malformed Strands result, cancellations, rejected quotes, declined backups, room conflicts, stale edits and idempotent approval. |
| `BARAATOS_URL=http://127.0.0.1:5288 npm run test:access` | 10 passed, including a concurrent booking race, a lost response, scoped receipts, and blocked guest approvals. |
| `BARAATOS_URL=http://127.0.0.1:5288 npm run test:travel` | Passed. The first attempt failed with no charge. On retry the first cab declined, the permitted ₹300 backup confirmed once, and the guest received the new pickup after 852 ms. Train, hotel and hall recovery, hidden routes after cancellation, persistence, reduced motion and layout checks at 360, 390 and 1440 px passed. |
| `BARAATOS_URL=http://127.0.0.1:5288 npm run test:flow` | Passed. The original two-session cold-wave flow updated the guest after 2,870 ms. |
| `node tests/worker.mjs` with the built local Worker on port 5250 | Passed. The second owner could neither trigger nor approve the trip. Both Strands graphs ran and one travel receipt survived replay. |

[Organizer decision](evidence/screens/travel-decision-1440.png) · [Review](evidence/screens/travel-review-1440.png) · [Mobile review](evidence/screens/travel-review-360.png) · [Guest after cancellation](evidence/screens/travel-cancelled-390.png) · [Guest after confirmation](evidence/screens/travel-confirmed-390.png) · [Organizer receipt](evidence/screens/travel-receipt-360.png)

Provider responses were generated inside the app. No external booking, payment, notification or paid inference was used. The automated browser scenarios executed locally. The private deployment status and access policy are checked separately.

## Recording and rail recovery · 19 December 2026

The private deployment described above has not been updated. The local Site fix is `f8d0169`. While recording a first train booking, cancellation and replacement, the approval wrongly rejected an unchanged offer after storage reordered fields. The server now compares all stored values independently of object key order. The regression test reproduces the previous failure, rejects a modified pickup point and checks that repeating a valid approval charges the simulated ledger once.

| Check | Local result |
| --- | --- |
| `npm test` from the site directory | 35 passed. |
| `npm run check` and `node_modules/.bin/eslint server/travel.ts server/travel.test.ts` | Passed. |
| `npm run build` with the corrected source in an isolated copy | Passed. |
| `node tests/worker.mjs` with the test URL changed from port 5250 to 5573 for the isolated Worker | Passed. Two-owner isolation, both AWS Strands workflows and booking replay succeeded. |
| Browser capture of rail cancellation, hold and recovery | Two rehearsals and the recorded take succeeded on the corrected build. See 06:06 in the [chapter guide](planning/RECORDINGS.md). |
| Approval to guest update | The recorded launch take measured 1,504 ms from the approval click to the revised guest message. Both sessions remained open. No refresh or edit accelerated the interval. |

Both MP4 exports passed a full FFmpeg decode of picture and sound with `-xerror`. Their first 4,800 video packets have the same SHA-256 digest. The extracted text of every caption matched its English SRT. Picture is H.264 at 1920 × 1080 and 30 fps. Sound is stereo AAC at 48 kHz. Individual frames were checked across the edit, including approval, sync, the venue approach, the selected chair, the transition to the walkthrough and the closing card.

| Cut | Frames | Chapters | Cues | Integrated loudness | True peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| Launch · 02:40 | 4,800 | 8 | 38 | −15.9 LUFS | −2.3 dBTP |
| Complete · 09:26 | 16,980 | 31 | 103 | −17.3 LUFS | −2.0 dBTP |
