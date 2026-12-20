# BaraatOS verification

## Public demo on 20 December 2026

The [public app](https://baraatos-jaipur.avichaldwivedi2005.chatgpt.site/) runs on ChatGPT Sites. Version 5 used the same site files as [8071ae1](https://github.com/AvichalDwivedi2205/BaraatOS/commit/8071ae1e7f7e656cfdccda912717f51bc3d49dc3). The Worker uses TypeScript Strands graphs and D1. The public demo uses simulated travel and weather events, built-in question handling and D1 photo storage. The optional model service and temporary AWS cloud resources were offline during these checks.

Fresh Chrome sessions opened both homepage buttons without credentials. In two tabs of the same browser, the organizer approved Pink City Rides for ₹300 and had ₹38,000 left. Riya’s invitation updated, and her Hinglish question returned Gate 2 at 4:20 pm. A different browser could not read the first visitor’s weddings or photos.

| Check | Result |
| --- | --- |
| [Demo access and album](site/tests/demo.mjs) | Four weddings, two pending proposals for Mira and Arjun and no initial charge. A guest shared a sample JPEG, the organizer retrieved and deleted it, and revoking the invitation ended guest access. |
| [Rain scenario](site/tests/monsoon.mjs) | Rejected an impossible seating rule. After two approvals, all 120 guests had distinct seats in Amber Hall, four retained step-free seats and the other weddings were unchanged. Riya could see only her own table. Withdrawing consent hid the neighbour’s name. |
| Local release checks | Production build, type check, all 94 unit tests and the album and rain browser suites passed. Lint reported nine image and three full-page navigation warnings, with no errors. |

To repeat the hosted checks, install the [site dependencies](site/README.md#start-a-rehearsal) and Chrome. From `site`, run the following commands. They create temporary demo sessions with fictional data.

```sh
export BARAATOS_DEMO_URL=https://baraatos-jaipur.avichaldwivedi2005.chatgpt.site
node tests/demo.mjs
npm run test:monsoon
```

## 20 December 2026

The Worker and Strands graphs ran locally. The [Sydney relay](planner/aws/disruptions/README.md) used live AWS APIs and simulated alerts. The [three-event test](evidence/monsoon/alerts.json) left two Pending decisions, three other wedding versions unchanged and the full balance untouched. In a second test [SQS delivered the same message twice](evidence/monsoon/redelivery.json). The [app](evidence/monsoon/pending.png) and CloudWatch show incident cbbbfccf. Only the first delivery created a decision. All temporary resources were removed.

| Check | Result |
| --- | --- |
| Site build, TypeScript and ESLint | Build and type check passed. Nine existing image warnings and no lint errors. |
| Site tests | 87 passed, including real TypeScript Strands checks, stale approvals, consent, rule validation and transport failures. |
| Python tests | 82 passed, including CP-SAT, independent verification, the TypeScript to Python round trip and both local Lambda handler suites. Ruff passed on changed Python sources. |
| Built Worker, Studio and access | Worker, organizer portfolio, guest sessions, travel and booking flows passed. All ten access tests passed. |
| Chrome, `npm run test:monsoon` | Two organizer identities and two private invitation sessions. Wrong tenant and guest-only requests rejected. Both questions, both booking approvals, impossible 100 m rule, inline repair, three rules, seating approval, consent withdrawal and live refresh passed. No overflow or confirmation overlap at 360, 390, 768, 1024 and 1440 px. |
| `CHROME_CHANNEL=chrome node tests/navigation.browser.mjs` | Five map checks passed in Chromium and WebKit with 2D and WebGL. |
| Model routing | The new browser run used local question matching. [The older live recording](output/rain/Evidence.json) separately exercised Vertex via Strands Python. Nova Micro availability was NOT_AUTHORIZED. No Bedrock inference was verified. |

### Memories

The rebuilt site passed TypeScript, ESLint with the same nine image warnings and 93 tests. The six new tests cover ordering and filtering, JPEG metadata and size handling, request signing with a mock transport, event restrictions and the order in which Lambda writes the two image sizes. The access suite, Studio launch, organizer and travel flows and the monsoon rehearsal also passed locally.

The [Chrome test](site/tests/memories.mjs) exercised an uploader, another invited guest, an invitation from a different wedding and two organizers. It checked [the invitation](evidence/memories/guest.png) and [the organizer album](evidence/memories/organizer.png) at 320, 360, 390, 480, 768, 1024 and 1440 px. With review enabled, the second guest could read the image only after approval. With instant sharing enabled for one wedding, the second guest could open a new upload directly. The earlier pending photo stayed private. Guests and unrelated organizers could not change the setting. A direct upload after the organizer switched review back on returned 409. After their reception access was removed, they could still open the ceremony album, but the reception image returned 404 and a reception upload returned 403. Revoking the link blocked the whole album. Editing couple names, tagging, [filtering by name and event](evidence/memories/filters.png), removing the tag, liking, downloading, cover selection, ZIP export, multi-file publication and deletion passed. Album activity left the booking version unchanged.

A separate [AWS test](evidence/memories/s3.json) exercised the built guest API and private S3 with one short-lived upload slot. EventBridge invoked Lambda, CloudWatch recorded the matching photo ID, and a second invitation [opened the processed image](evidence/memories/aws-viewer.png). The [runbook](site/aws/README.md) describes costs, removal, template validation and the untested parts of deployment.

The [Guard review](site/aws/Guard.md) documents the [policy results](evidence/memories/guard.json). The revised template passed the five application-specific checks, cfn-lint and AWS ValidateTemplate. Four Well-Architected Security Pillar findings remain. No stack was deployed.

### Movement on the same synthetic rain fixture

Compare the allocator at root commit `5b6d331` with the updated allocator on the same initial assignments, guests, floor geometry and Amber Hall. Count an existing guest once when their table or chair number changes. Exclude hall ID changes, departures and new arrivals. Each row is one deterministic fixture, not a population estimate or proof of optimality.

| Scenario | Seats | Earlier allocator | Updated allocator |
| --- | ---: | ---: | ---: |
| Rain with Riya’s requested swap | 120 | 102 | 2 |
| After one cancellation | 119 | 101 | 2 |
| After one later arrival | 120 | 101 | 2 |
| Rain with the three rehearsal rules | 120 | 102, fails the new constraints | 18, verified |

The [preview](evidence/monsoon/relationships.png) moved 16 guests between tables and changed two chair numbers. Both families kept 12.5 m of separation, the caregiver pair sat side by side, and all eight Shah guests reached the front row. The approved move preserved 120 distinct seats and all four step-free requests. The [invitation](evidence/monsoon/table.png) showed Riya at Table 2, Seat 5, with Seat 6 on her left and Seat 4 on her right. Only two simulated booking receipts were issued. The ₹300 cab and ₹38,000 venue used exactly ₹38,300.

Search is bounded. A timeout or an impossible hard rule blocks approval. The site uses a bounded search and the optional Python planner uses CP-SAT. They may choose different valid plans. Both independently check hard constraints. Real-world geometry, weather, provider inventory and guest consent were simulated.

## Earlier design review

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
