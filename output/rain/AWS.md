# BaraatOS · A rainy evening in Jaipur

A wedding organizer has ₹38,300 left for Mira and Arjun’s wedding. Riya’s train is late and her original cab has been cancelled. The forecast threatens the outdoor reception for 120 people. A replacement car needs to get her to the 5 pm ceremony and leave ₹38,000 for an indoor hall at 7 pm.

## What the demo runs

**1:13 · Comparing rides.** The [AWS Strands Agents TypeScript workflow](../../site/server/travelGraph.ts) checks arrival times and spending in parallel. All three quotes fit the pickup limit. The ₹220 car arrives five minutes late. The other two reach the ceremony in time. [A second check](../../site/server/impact.ts) tries each fare on a copy of the wedding. Spending ₹350 leaves ₹37,950, which is ₹50 short of Amber Hall. Spending ₹300 gets Riya there at 4:50 pm and preserves the entire ₹38,000.

**1:31 · A human approves.** The organizer’s approval triggers a fresh version check and a simulated reservation. A Worker saves the change in local D1. Riya’s existing invitation shows the new driver, time and pickup point. The [private projection](../../site/lib/guest-view.ts) limits what her session can read.

**1:35 · A guest asks in Hinglish.** With “Meri cab kab aayegi?”, [AWS Strands Agents for Python](../../planner/intent.py) gives Gemini on Vertex AI a list of permitted tools. The model selects the pickup lookup. [BaraatOS](../../site/server/concierge.ts) obtains the assigned car from Riya’s invitation. In the recorded take Vertex selected all five tools, including the organizer’s remaining-budget check. The model has no booking permission.

**2:02 · Finding room for everyone.** The [venue graph](../../site/server/hosted.ts) checks five venues and access constraints before assigning seats. Lotus Hall hosts the ceremony until 6:30 pm and its booking ends at 6:45 pm. The 7 pm reception needs a different room. Amber Hall has 128 places, including eight suitable for the four step-free requests. Avichal separately approves the move. [The recorded evidence](Evidence.json) covers the two receipts, 120 distinct seats, zero remaining balance and three unchanged wedding records.

## What we tested separately

**2:45 · Proposed AWS deployment.** The [CloudFormation template](../../planner/aws/template.json) defines AWS Lambda with a versioned code package in Amazon S3, an Amazon CloudWatch Logs group and an AWS IAM role limited to the function’s logs. The [Lambda handler](../../planner/aws/handler.py) accepts an anonymous planning request and returns a proposed seating plan. We verified 120 distinct chairs in a local handler run. Approval and storage remain with the application.

The recorded app ran locally. No cloud stack was deployed for this demo. Amazon Bedrock was checked for access only. Amazon EventBridge is a future option. Neither participated in these decisions.

## Credits and scope

The people, weather, transport quotes, reservations and payments are simulated. The film uses two recorded Chrome sessions, Remotion animation, ElevenLabs voices and the previous Eleven Music score. GPT-6.3 Astra through Codex and Claude Opus assisted with implementation and design. The [software and art credits](../../site/README.md#credits) identify other project dependencies.
