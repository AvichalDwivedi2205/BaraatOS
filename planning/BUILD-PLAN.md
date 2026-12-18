# BaraatOS · Winter Hacks build plan

**18 December 2026 · Jaipur demonstration · All deadlines in IST · Planning edition**

An organizer changes the reception once. A guest already on a train gets to the right chair. Build and film that whole journey. The decisive shot is one unbroken recording of the click and the invitation changing on a second, untouched screen.

## 1. What has to be true

The test starts with two authenticated browsers on one database. Riya can already see her cab and the Garden Lawn reception. The organizer can explore options without disturbing her. After a single approved reservation, an already-open guest view replaces the old route. Riya still has the same pickup and ceremony. The saved decision explains how the new seats, accessible paths and money were checked.

**First experiment, before styling.** Seed the full 120, open two isolated contexts and save a hash of the published reception, ceremony, transport and ledger. Draft, reject and compare. Draft again, approve, retransmit the identical request, restart the server and inspect both views. Repeat with Amber withdrawn between review and commit. Stop feature expansion if any unpublished change is visible, a receipt duplicates, a route points to another revision or another guest's data crosses the network. Defects in that experiment take priority over camera work.

**What is known.** Inspection found an empty directory without Git history or prior app code. The [technical preflight](AWS-PREFLIGHT.md) records the limited AWS checks and an isolated Strands and OR-Tools experiment. No wedding application, public repository, cloud deployment, reservation or movie has been produced in this planning phase. The targets below are prospective.

## 2. Competition constraints and evidence

The [official event page](https://www.wemakedevs.org/aws/winter) explicitly proposes a winter wedding seating challenge. The original contribution here is carrying an indoor replan from human approval through transport continuity and accessible navigation to an individual chair. The suggested 400-person prompt is an idea. The reproducible target is the requested 120. Do not claim a 400-person result without running it.

- **Eligibility.** Each human entrant must be a university student in India, 18 or older, with an individual WeMakeDevs registration, event check-in and verified AWS Builder Center enrollment. One to four people, one team per person, one entry per team. Complete the requested profile details and check any affiliation restrictions. General verification can follow submission. The interview track has a separate, earlier verification condition and graduation criteria. Check the actual records before making any interview claim. See [rules §§1–2, 6 and 8](https://www.wemakedevs.org/aws/winter/rules).
- **Clock.** The event opened 17 December at 08:00. Treat 20 December at 23:59 IST as the outside stop before midnight. Target the organizer's submission by 20:00. Confirm the time on the signed-in form. Preserve honest, incremental history from the fresh project. No imported projects, backdating, post-deadline changes to the entry or invented history.
- **AWS.** Start with Free Tier. The organizers accept real AWS open source running locally and AWS-hosted projects. Our primary target is private AWS hosting, with Strands actively coordinating the workflow and authorized Bedrock inference when available. Show which actually ran in the video. The writeup alone cannot prove it. See [event brief and judging](https://www.wemakedevs.org/aws/winter) and [rules §§3–5](https://www.wemakedevs.org/aws/winter/rules).
- **Rights and submission.** Use synthetic identities and licensed or original code, type, photography, footage, music and effects. Keep a credit and license ledger including source, author, permitted use and changes. Disclose Codex, GPT-6.3 Astra, Claude Opus and all additional AI tools actually used. Review [conduct](https://www.wemakedevs.org/coc) and the final rules again before handoff. Prepare a public-safe repository, short problem/build/AWS writeup, and a strictly sub-three-minute video. The organizer publishes the repo, uploads public or unlisted to YouTube, verifies both links signed out and submits once. No publishing, messaging or spending by the build team.

| Judging criterion | Visible proof in the proposed cut | Evidence kept for reproduction |
|---|---|---|
| Idea and impact | A printed lawn invitation in a cold spell, a guest already travelling | Editable Jaipur fixtures and a labeled sample alert |
| AWS | A changed cap reruns the actual workflow. History ties the selected run to actual tools | Pinned SDK, integration test and sanitized execution record |
| Design and usability | One next action, one review, one labeled chair, immediate text route | Phone and desktop captures, keyboard, fallback and contrast checks |
| Execution | Uncut approval, untouched invitation update, exact remaining balance, stable Lotus ceremony | Transaction, failure injection, access and two-session tests |
| Film | A guest's unfinished question resolves in 160 seconds | [Production book](FILM-PLAN.md), timed shot list and captions |

## 3. People, order and integration

I own the schema, scope, merges, verifier review, AWS claims, release decision and film continuity. Every worker reports to the orchestrator. Assign each file to one writer at a time. Design approval and implementation review are separate. The product's three planning agents operate inside the finished app and have no development privileges.

| Parallel owner | Owns during the build | Must hand back |
|---|---|---|
| Astra lead | Project bootstrap, API types, app integration, organizer UI, AWS configuration and release | One executable vertical flow, contract tests and clean setup |
| Astra A | Storage, sessions, scoped APIs, idempotent executor, migrations and seed | Restart, isolation, race and rollback evidence |
| Astra B | Strands, inventory checks, CP-SAT and independent constraint recomputation | Deterministic outcomes, failed-input tests, bounded live test |
| Astra C | Invitation, RSVP, Today, Schedule, Venue, pathfinding, SVG and lazy 3D | Revocable session, mobile route parity and WebGL-off tests |
| Claude Opus design | Interaction specifications, guest warmth, typography, keyboard and mobile critique | Exact states, microcopy and a visual review after integration |
| Claude Opus film concept | Preproduction ideas for composition and sound only | Written treatment handed to Astra before capture |

**Recording is reserved exclusively for GPT-6.3 Astra.** I will operate the product, direct and capture every take, perform pickups and assemble and check the final export. Playwright and FFmpeg are ordinary recording utilities. Claude Opus work stops at design and the written film concept. No other AI model will capture the product, generate footage or supply narration.

Start each lane from the same event, attendance, geometry, proposal and error contracts. The lead publishes typed examples and generated API types. Implement against real endpoints as they become available. No independently maintained browser copy of wedding state. Reassign an available Astra lane to independent privacy and failure review once its feature tests pass.

### Proposed schedule and resource budget

These are targets assuming work starts Friday evening. About 55 hours remained at inspection. Reserve the final hours for the organizer. Use checkpoints to rescope optional work rather than counting agent-hours as elapsed time.

| Target | Deliverable and exit test |
|---|---|
| Fri 18, 17:30–19:00 | Initialize a fresh local Git project with current timestamps, ignore credentials, freeze contracts, record synthetic fixture invariants and start two authenticated sessions. Check the AWS path in parallel. |
| Fri, 19:00–23:30 | Both homes read the same seed. Invitation exchange, edits, scoped version endpoint, planner admission, route graph and baseline assignment work in isolation. First real Strands graph runs against inventory. |
| Sat 19, by 11:00 | End-to-end review, reject, approve, refresh-free guest update, race, retry and restart pass. Any failure here blocks polish. |
| Sat, 11:00–16:00 | Complete new-wedding path, management sheets, RSVP, delay events, seating locks and swaps, SVG/text routes and private AWS rehearsal if covered. Freeze geometry and APIs. |
| Sat, 16:00–21:00 | Complete instanced hall, camera, accessibility, actual provider tests, device checks and evidence. Fix critical failures. No P1 until every P0 gate is green. |
| Sat, 21:00–23:00 | Two consecutive clean rehearsals. Capture the uncut approval first, then safety takes. Lock a known-good build, fixture, font files and evidence references. |
| Sun 20, 08:00–13:00 | Capture remaining inserts, record narration, assemble the 160-second master, mix, grade and caption. Reproduce the app from a clean install in parallel. |
| Sun, 13:00–17:00 | Independent muted and sound-on reviews, phone review, final render, documentation, license and secret scan. Deliver local release folder, film and disclosure-ready writeup. |
| Sun, 17:00–20:00 | Organizer handles public links, YouTube processing, signed-out checks and the official form. Keep the balance as a buffer. |

Budget one local development machine, two isolated browser profiles, a small set of generated layouts, approximately 10–20 GB of media working space and 6–9 dedicated edit hours. Target one private AWS host for a short rehearsal and capture window only. Default out-of-pocket spend is ₹0. Credits, available offerings and permissions must be checked before provisioning. Keep the local run ready throughout.

**If behind.** Preserve the actual approval, privacy, accessibility, AWS proof and screen capture. Cut extra motion, physical inserts, the secondary trailer and all P1. Use a simple instanced 3D cutaway, a short single camera move and the same immediate SVG/text. If WebGL, cloud access or another promised feature fails, label the limitation and omit unsupported claims. A working fallback does not turn an unpassed P0 check into a pass.

## 4. Architecture and one source of truth

Use Next.js with TypeScript, a same-origin FastAPI Python service, Pydantic contracts, OR-Tools CP-SAT, SQLite and React Three Fiber. Keep Next.js presentation-only for private data. Route API traffic through one origin. Use a single backend writer, foreign keys, write-ahead logging, bounded busy handling and versioned migrations. One instance keeps sandbox changes in a single database transaction.

**AWS target.** Define private deployment in CloudFormation. Run both processes, Strands and the solver on one eligible EC2 Linux instance in Mumbai, with SQLite on encrypted EBS. Permit no public inbound application ports. Reach a loopback TLS origin through Systems Manager port forwarding for both browser contexts. Use an instance role and short-lived credentials. Keep the database outside the release artifact. Restrict egress to necessary AWS and package endpoints, verify Session Manager connectivity and avoid new paid networking. Use the same app build locally. Public hosting and high availability are future deployment decisions. [AWS details and constraints](AWS-PREFLIGHT.md) include the exact live check.

**Records.** Store integer paise, UTC instants, an IANA time zone, meter coordinates and stable identifiers. Separate the demonstration clock from real session expiration, server timestamps and audit time. Keep source facts and a published snapshot pointer per wedding.

| Domain | Records and invariant |
|---|---|
| Identity | Organizer, membership, guest, invitation and session. Scope every key and foreign reference by wedding. Invitations grant only listed events to one guest. |
| Wedding | Wedding, events, attendance, itinerary, rides and stays. Times, slots and costs are editable. Distinguish open seating from an unassigned seat. |
| Inventory | Venue, hall, slots, layouts, tables, chairs, path nodes and edges. Keep quoted net changes and current commitments distinct. Validate intervals including vehicle turnaround. |
| Plans | Published wedding revision references immutable event versions. Assignments include event version, guest, hall, table and stable seat ID. Moving reception creates a new reception version and reuses the existing ceremony version. |
| Decisions | Input revision, proposal, immutable diff and digest, evidence IDs, warnings, outstanding facts and approval receipt. Changes to attendance, locks, price, timing, layout or inventory invalidate affected work. |
| Accounting | Sandbox reservations, cost records, idempotency receipt and audit form one transaction. Unique active slot, guest/event and chair/event constraints backstop application checks. |

The asynchronous planner reads a frozen input snapshot. A published version changes only after an organizer-approved public change. Private guest reports and organizer work queues have their own change counters so an update to one guest cannot propagate private information to others. Guest-facing edits to published details always pass through explicit review.

### API and privacy boundary

| Operations | Contract |
|---|---|
| Organizer sign-in and selection | A locally provisioned organizer identity with a hashed password and server-side session. Check membership on every request. No public role switch or default public demo password. |
| Wedding management | Authenticated create, snapshot and scoped record edits using an expected input revision. Return structured field errors for invalid data and a conflict on stale edits. |
| Commands and proposals | Read-only query, clarify, propose, retrieve diff, review constraints, approve with expected revision and idempotency key, reject and inspect history. Never accept a client-supplied amount or assignment as an approved diff. |
| Guest invitation | A random opaque token in a URL fragment reaches a minimal first-party page. Remove it immediately via history replacement, exchange once by redacted POST over TLS, then navigate to clean /guest. Hash tokens at rest, expire and revoke both the invitation and sessions. No third-party resource, analytics, token logging or prefetch. |
| Guest session | Own itinerary, visibility revision, RSVP, delay and own event route. Resolve identity from the session. No guest ID selector. Check invitation scope again for each event, landmark, response and cached object. |
| Synchronization | Poll the scoped revision every three seconds in the foreground. Fetch current data on focus, reconnection and version change. Discard old responses, routes and 3D loads by revision. Show last sync while offline and disable approval. |

Use separate secure, HttpOnly, SameSite cookies, anti-CSRF checks, rate-limited exchange, no-store private responses and sanitized errors. Never serialize the guest manifest, operator evidence, prices or another person's chair identity to the guest page. A map may expose anonymous furniture geometry. Review [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [request authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) and [fragment behavior](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment).

## 5. Exact demo, decisions and constraints

**20 December, Asia/Kolkata.** Start at 15:00. Riya is already one of the 120 confirmed reception attendees. A first visit can display her existing RSVP for reconfirmation without adding another person. Test a new unanswered invitation separately. She has a train arriving at 15:20, cab DEMO-07 at station Gate 2 at 15:35, the Lotus Hall ceremony at 17:00 and the Garden Lawn reception at 19:00. A station gate is distinct from a property entrance. The sample alert is initiated by the organizer. It is never presented as a live forecast.

| Hall | Usable places | Net change | Verdict at ₹50,000 |
|---|---:|---:|---|
| Garden Lawn | 144 | ₹0 | Current venue, fails indoors |
| Amber Hall | 128 | +₹38,000 | Eligible if the slot and routes pass, 16 tables of eight, eight accessible places |
| Pearl Hall | 96 | +₹20,000 | 24 places short |
| Palace Hall | 160 | +₹65,000 | ₹15,000 over the change limit and ₹5,000 over the overall budget |

The wedding has ₹30,00,000 total and ₹29,40,000 already committed, including the lawn. The net increment produces **₹29,78,000 committed and ₹22,000 left**. The separate ₹50,000 decision cap has ₹12,000 unused. Do not add either difference twice. At ₹30,000, show why every choice fails. Offer ₹38,000 for review only after a new feasibility check at that value, and require an explicit higher limit before applying it. Later moves use the current confirmed quote as their base.

### Agent protocol

1. The coordinator resolves one wedding, event and explicit cap or the labeled alert's configured cap. A missing limit or ambiguous event produces a clarification. “Where is Riya seated?” and “What changed?” follow read-only paths. A guided action uses the same validated inputs as “Move the reception indoors for up to ₹50,000.”
2. Run venue and logistics branches concurrently through AWS Strands. The venue branch reads only slots, costs, capacity, access and exposure. Logistics sees anonymous timing, mobility needs, drop-offs, ride capacity and route connectivity. Neither sees invitation tokens, contact details or a write tool.
3. Require both successful results for the same revision. Run seating for eligible halls against anonymous attendance, family groups, locks, exclusions, floor and distance data. Require typed outputs containing input revision, evidence IDs, changes, warnings and unknowns. Cross-check evidence against the actual tool calls. No invented activity or exposed reasoning.
4. A separate deterministic verifier recomputes costs, eligibility, assignments and reachability from source facts, ignoring agent verdicts. A malformed response, timeout or missing required fact cannot authorize a change. Offer a separate guided run. Never substitute a successful-looking trace.
5. Store a draft, verify it and present the immutable proposal for approval. Terminal outcomes include committed, rejected, stale and failed. After a failure keep the decision visible, with retry or replan and an explanation.

### Solver and physical route

- Precompute legal guest–chair pairs. Each confirmed attendee requiring seating receives one unique reachable chair. Enforce capacity, step-free needs, explicit exclusions, locks, hall and vehicle intervals, indoor requirement and both budgets. Block an incompatible physical lock until the organizer explicitly releases or replaces it. Recheck any proposed swap and name both affected guests to the organizer.
- Minimize, in order, family splits, draft exposure for guests who request warmth, disrupted table groups, walking distance and net expense. Prefer a requested chair among ties, then stable IDs. Keep a feasible incumbent, fixed ordering, fixed seed, bounded search and one worker for reproducibility. Report unfinished objective stages and trade-offs. Advance a lexicographic stage as proven only when the prior optimum is certified. Distinguish feasible, infeasible, unknown/timeout and invalid. [OR-Tools statuses](https://developers.google.com/optimization/cp/cp_solver)
- Riya begins with a real lawn chair and no lock. Seed equivalent feasible positions for her group and an editable Amber 12/4 preference. Verify it survives higher priorities. A preference-aware tie-break or an equal-score exchange can select that seat. Shuffle the roster, change the preference and exclude the chair in independent tests. No solver branch checks her name.
- One versioned graph stores walkable edges, measured lengths, access flags, landmarks and final chair approach edges. Run Dijkstra from the selected start after excluding forbidden edges. Recompute routes when mobility, geometry, event or plan changes. A broken final edge disqualifies that seat. When already on-site and no route exists, direct the guest to staffed help. Never draw a straight line through furniture or a wall.
- Use the same ordered points and distances in immediate text, SVG and lazy 3D. Separate outdoor and indoor legs. QR scans contain only public landmark IDs, validated in the active property. Manual start selection is always available. Never indicate live indoor tracking.

### Approval sequence

Authenticate and authorize first. Look up the idempotency key under the actor and wedding. Return an existing receipt for an identical payload before reporting a stale revision. Reject key reuse with another payload. Enter a short [SQLite immediate transaction](https://www.sqlite.org/lang_transaction.html), repeat the receipt lookup, verify proposal status, digest, expected version and fresh input facts. Recheck constraints inside the transaction without model or network calls. Conditionally claim the new sandbox interval, release the old interval, replace only the affected event's assignments, post the net change, write the audit, version pointer and receipt. Commit before publishing a revision. Roll back every step on failure. After a lost response return the same receipt. Never retry by charging again. A real provider will require its own confirmation and recovery protocol.

## 6. Two interfaces with a common visual language

**Shared direction.** Ivory #FAF7F0, ink #28231F, burgundy #70243B, champagne #C9A56D for ornament. Use a licensed, locally served serif for names and event headings and a clear sans for controls and numerals. A fine printed rule under the invitation date becomes the schedule line and the heavier directional path. State changes use words, shapes and arrows. Keep photographic warmth on the invitation only, with an elegant type-only fallback. No dashboard grid, cosmetic activity stream, gradients or persistent sidebar.

**Organizer.** At 1440 px center an approximately 800 px column with wedding switcher, date, History and profile. Lead with “Good afternoon, Avichal”, a truthful count, multiline command field, guided choice and Manage. Show unresolved items by deadline then impact. Include event, cause, people, recommendation, delta, decision deadline and Review plan. Use a desktop side sheet and mobile full-height review with visible actions, safe-area padding, focus return and preserved inputs. Compare before/after, alternatives, projected budget, conflicts, count, seat preview and trade-offs. Offer Approve, Change constraints and Reject. Explain blocked actions. An empty list reads “You’re all caught up” and shows the next event.

**Setup and management.** Offer Create wedding or Explore sample wedding. Collect couple, city, dates, budget and first event. Start with zero guests, explain missing facts inline and guide through adding a guest, assigning pickup, selecting a sample layout and proposing seats. Manage opens Guests, Halls, Seating, Schedule and Transport on demand. Make fixtures editable, including providers, quotes, occupancy, slot, indoor status, usable capacity, accessible access, layout and hotel details. Offer floor previews and a sandbox reservation request. Only a committed sandbox receipt displays confirmed status. History contains decisions and redacted evidence.

**Guest.** First arrival shows the personalized invitation, date, couple, city and attending, declining or unsure. Reopen it any time. Today leads with the next confirmed action. At 15:00, “Meet your cab at Gate 2” remains first, even after the evening move. A separate notice shows “Reception moved from Garden Lawn to Amber Hall”, update time and Open revised route. A change to the evening never instructs Riya to skip her train, ride or ceremony. Schedule includes only invited events in chronological order, each with its venue, entrance, seating state and navigation. Include station, pickup, driver, plate, contact if available, property directions, delay reporting, hotel check-in, released room and next departure. Clearly show unassigned rides, open seating and host help. A delay creates a host event. A decline flags the seat for review. Neither triggers booking.

**Venue.** Show the lawn, reception and marriage halls, entrances, drop-off, washrooms, buffet and stage. Tap for directions. Keep “Table 12 · Seat 4” pinned above the interactive cutaway. Use instanced anonymous chairs and tables, a visible stage and aisle, a contrast-backed route, one labeled chair and a restrained pulse. Support keyboard and touch orbit, pinch and button zoom, reset, top-down, 2D and text. Reduced motion cuts directly to the destination with a static outline. Keep controls at least 44 px, maintain focus, announce changes politely and review [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). Use compact bottom navigation for Today, Schedule and Venue.

## 7. Release tests and handoff

The test runner will record command, build ID, environment, elapsed time, pass, fail or blocked, and a reproducible artifact per gate. These command names define the intended interface for the new project. They are not runnable at the planning stage.

| Proposed command | Required observation |
|---|---|
| `make setup && make seed && make dev` | Fresh install, two isolated profiles, correct times and balances. Restart preserves edits. Empty creation inherits zero sample guests. |
| `make test-planner` | Verify 120 unique assignments, four accessible paths, Amber 12/4 preference, exclusions, family splits, drafts, timeouts, impossible slots, lock release, ₹30k failure and verified ₹38k suggestion. |
| `make test-approval` | Draft/reject leave destination and costs intact. Race two organizers, withdraw Amber, drop the reply, inject failure after every write, reuse keys. One successful sandbox receipt, one cost increment, unchanged Lotus and ride or a full rollback. |
| `make test-privacy` | Two weddings, two guests and separate organizers. Swap IDs, expire and revoke links and active sessions. Inspect HTML, API, logs, browser caches, QR and route payloads. No token or identity leakage. |
| `make test-navigation` | Both entrances end at the same correct chair. Exclude stairs for all four requests. Test missing links, unknown landmarks, stale route responses, WebGL off and parity of ordered geometry. |
| `make test-agents` | Real local Strands tools and evidence, same-revision barrier, malformed output, missing limit, ambiguous event, provider timeout and guided recovery. No automatic commits. |
| `make test-bedrock` | Opt-in, covered AWS environment only. Capture successful model/tool return followed by verification. An unavailable model is blocked. Keep local results separate. |
| `make test-e2e` | Two isolated Playwright contexts, organizer approval and untouched guest update including an already-open old route. Reconnect and verify current state. Test RSVP, delay and edit races. |
| `make test-ui` | 360, 390 and 1440 px. Check keyboard, reduced motion, fallback image, focus trap and return, safe-area buttons, contrast, scrolling and screenshots. Check Chromium and WebKit, then a physical phone if available. |
| `make reset-demo` | Development-only command restricted to the synthetic seed database. No production route. Repeat full rehearsal twice. |

**Evaluation discipline.** Compare verified CP-SAT solutions against a deterministic most-constrained-first allocator with family placement and bounded swaps. Give both identical inventories, one CPU worker and a five-second per-hall wall-time target. Freeze 20 unseen variations before tuning. Include a late RSVP, blocked aisle, tighter prices and competing group requests. Compare feasibility first, then objective tuples on jointly feasible cases, timeout counts and paired runtimes. Disable warmth and group terms separately. If the simple solver is more reliable, use its independently verified solution as a fallback or a CP-SAT hint. Timeout never proves impossibility. For synchronization run 30 foreground commits and report median, p95, maximum and failures, targeting every local update within five seconds. With this sample size do not claim production reliability. Test whether unfamiliar viewers can identify the change and next action on mute.

**Release folder.** Include source and lockfiles, environment template without secrets, setup, seed/reset, schema, tests, evidence report, mobile and desktop screenshots, demo script, cloud runbook and teardown, accessibility notes, provider limitations, original asset credits, licenses, AI disclosures, short submission draft, film, caption file and organizer checklist. Remove session storage, raw media with secrets, local databases and private account details before the organizer publishes. No paid reservation, provider purchase, real messaging, automatic submission or live rail or weather claim.

**From the organizer.** No external API keys are necessary for the local AWS open-source workflow. Confirm team eligibility, event check-in and Builder Center status. For private AWS hosting identify the intended covered sandbox or existing account and a permitted role. Live inference needs an authorized model or profile and region with covered usage. Never paste keys into chat. Optional existing rights-cleared photography or audio can be supplied. The planned capture needs no external media provider. Astra 6.3 can deliver the dialogue through on-screen type with an original sound design.

## 8. The entire product in one paragraph

BaraatOS is a responsive winter wedding planner where a host and each invited guest see the same approved plan from their own perspective. Hosts can create an empty wedding or explore Mira and Arjun’s editable Jaipur example, set the couple, city, dates, budget and events, manage guests, invitations, RSVPs, rides, hotel details, schedules, venue availability, accessible layouts, hall quotes and seats, ask questions in plain language, trigger a labeled sample cold wave, and review only decisions that still need them. AWS Strands coordinates venue, logistics and seating checks, with Amazon Bedrock for authorized live interpretation and a clearly labeled deterministic Demo planner otherwise. The solver checks capacity, timing, accessibility, reachable chairs, exclusions, locks and spending limits while trying to keep families together, guests warm, tablemates together, walks short and costs down. The host can inspect alternatives, projected costs, seat changes, swaps and conflicts, adjust constraints, reject, retry or approve a versioned sandbox reservation once and see the saved evidence in History. Each guest opens a private invitation, responds or revisits it, sees their train, cab, contact, stay, next departure and invited events, reports delays, gets host help, and follows confirmed changes without refreshing. A venue overview, manual or QR landmark, step-free directions, immediate text and 2D maps and an interactive 3D hall lead to one labeled chair, with keyboard, reduced-motion, offline and WebGL fallbacks. CSV import, multilingual voice, drag-and-drop floors, vendor comparisons, expense categories and hotel inventory follow P0. Live booking, payments, rail, weather and WhatsApp remain future integrations.

**Next in reading order · [The 160-second launch film and production plan](FILM-PLAN.md)**
