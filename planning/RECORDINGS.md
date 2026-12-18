# BaraatOS on screen

**[Complete film · 09:26](../artifacts/film/BaraatOS-Complete.mp4)** · [English captions](../artifacts/film/BaraatOS-Complete.en.srt)

**[The Call Riya Almost Made · 02:40](../artifacts/film/BaraatOS-The-Call-Riya-Almost-Made.mp4)** · [English captions](../artifacts/film/BaraatOS-The-Call-Riya-Almost-Made.en.srt)

Start with the short film for a pitch. For a product review, open the complete film. Its first 02:40 is the same story. The remaining 06:46 covers the organizer and guest workflows in separate scenarios. Both files contain chapter markers and an optional English text track. Use the times below if your player hides the chapter menu. The media links open local files in the original workspace. The videos are excluded from Git.

## The launch film

| Start | On screen |
| --- | --- |
| 00:00 | Mira and Arjun’s invitation. Riya accepts, finds her pickup and checks the ceremony and reception. |
| 00:22 | A 45-minute rail delay and a cancelled cab. The cheapest ride would miss the ceremony. Avichal reviews the alternatives and authorizes a backup. |
| 00:43 | The first provider declines. The backup confirms for ₹300. The new pickup leaves ten minutes to spare. |
| 00:54 | A winter alert threatens the lawn reception. A ₹30,000 limit rules out every indoor option. Pearl is 24 places short. Palace costs ₹65,000. Amber works at ₹38,000. |
| 01:22 | 120 people, 128 places and four step-free requests. At **01:38**, watch the organizer approve and the private invitation change without a refresh. The cab and ceremony keep their times. |
| 01:52 | A saved reservation, ₹21,700 left and the AWS Strands planning evidence in History. |
| 02:02 | The venue map, west entrance, 2D floor, 36.5 m of written directions and 3D approach to Table 12, Seat 4. |
| 02:28 | The invitation becomes Riya’s place card. |

## The rest of the complete film

| Start | On screen |
| --- | --- |
| 02:40 | Create Diya and Rohan’s wedding, choose a layout and budget, then start with an empty guest list. |
| 02:55 | Add a guest, family details, train, driver and pickup. |
| 03:08 | Open a private invitation, reply and see the confirmed ride while the seat is pending. |
| 03:20 | Generate the first seating proposal, review it, approve and see the guest’s assigned seat. |
| 03:33 | Switch weddings, ask about Riya’s seat, clarify an incomplete request and review the budget. |
| 03:53 | Add an open-seating event. Inspect the guest’s preferences, transport and stay. |
| 04:14 | Compare hall slots, accessibility, capacity and quotes. Add a hall and inspect the floor. |
| 04:29 | Preview a two-person swap. Lock a physical seat, see why an indoor move is blocked and release the lock. |
| 04:51 | Request a hall, reject the proposal and check that Garden Lawn remains published. |
| 05:02 | Request the move in plain English. Compare before and after, search the proposed floor and inspect table assignments. |
| 05:25 | Ishani replies. She has open seating at tea and a pending assignment elsewhere. Book her first train and see the missing pickup. |
| 05:48 | A ₹100 cap fails. Change it to ₹500 and approve a cab to Gate 3. |
| 06:06 | Train cancellation puts the cab on hold. Approve a replacement train and preserve the connection. |
| 06:25 | Riya reports a delay. Both providers decline with no charge. A new attempt succeeds through the approved backup. |
| 06:56 | Check a replacement train against the pickup and publish the confirmed itinerary. |
| 07:09 | Remove a cancelled hotel and approve a new stay. |
| 07:24 | Hall cancellation withdraws the route. Approval restores directions to the new destination. |
| 07:47 | Generate a landmark QR, read it from the guest view and request a step-free route. |
| 08:03 | Orbit, zoom, reset and switch entrances. Lose WebGL and continue with the 2D floor and directions. |
| 08:20 | Follow the day from pickup to hotel, ceremony and reception. Each event has its own navigation. |
| 08:45 | Disconnect the guest while the organizer approves. On reconnect, the open route changes from the lawn to Amber Hall and from Seat 5 to Seat 4. |
| 08:57 | Reply unsure, then decline. The organizer sees the seat flagged for review. |
| 09:12 | Revoke the invitation and observe the active guest session lose access. |

## How to read the evidence

GPT-6.3 Astra recorded the working organizer and guest views in a local browser, then edited the takes with original title cards, musical cues and on-screen storytelling. There is no spoken narration. The approval at 01:38 and the handoff to Riya play in real time in one take. The camera switches views while both sessions remain open. The guest view detected the committed change after 1,504 ms in that take. This is a single local measurement.

The production used local Worker and D1 emulation, the AWS Strands Agents TypeScript workflow and deterministic planning inputs. The History view comes from that run. Weather, provider responses and reservations are simulated. No paid model calls, real reservations, charges or messages were made for the recordings. The launch story spends ₹300 of the available ₹60,000 on the cab before the ₹38,000 move, leaving ₹21,700. The standalone hall change leaves ₹22,000.

The later chapters use separate wedding states so the same guest can take different paths. Private links and credentials stay out of frame. The [release checks](../VERIFICATION.md) cover server protections and automated tests beyond the visible tour. No files have been uploaded or submitted.

## Local edit materials

The [rebuild instructions](../artifacts/film/edit/README.md) accompany the eleven recorded segments, two scores and timing files. A clean rebuild reproduced both movies and both SRTs byte for byte. These local files are excluded from Git alongside the exports.
