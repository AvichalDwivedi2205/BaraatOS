# From a disruption to Pending

A delayed train can make a pickup impossible. An expensive replacement can leave too little money for a rain venue. The relay transports facts about a single synthetic wedding. Studio calculates the choices together, then asks an organizer to approve each change.

![One verified rain delivery from EventBridge through local Studio](../../../evidence/monsoon/architecture.png)

## What ran on 20 December 2026

In Sydney (ap-southeast-2), we provisioned two short-lived rehearsals through the official AWS MCP service APIs. The first exercised all three simulated signals. The second forced redelivery after the app committed a rain proposal. Both were removed.

| Component | Observed behavior |
| --- | --- |
| Amazon EventBridge | A dedicated bus and rule matched the account, source, detail type, wedding, schema version and permitted kinds. Four PutEvents entries across the two runs reached the Lambda target. |
| AWS Lambda | The Python 3.12 handler checked exact fields and freshness and sent the validated detail to the wedding's FIFO queue. It had no access to the app database, booking tools or models. |
| AWS IAM | The function role trusted Lambda and allowed SendMessage on its own queue plus CreateLogStream and PutLogEvents in its own group. Invocation was scoped to the rule ARN and source account. |
| Amazon SQS | Server-side encryption, a wedding message group and incident deduplication protected the short-lived queue. The test client read the message and acknowledged it only after a matching Studio receipt. |
| Amazon CloudWatch Logs | Application lines contained an opaque incident ID, kind and enqueue outcome. Untrusted input produced only a rejection flag. The groups had one-day retention. We matched the records with FilterLogEvents and deleted both groups. |
| Local Studio and AWS Strands Agents | An operator initiated the test via AWS MCP. Its queue deliveries went to the loopback adapter. TypeScript graphs checked travel and venue options. The production Worker build ran locally. No hosted consumer was left running. |

[Three alert receipts](../../../evidence/monsoon/alerts.json) show the transition from no decisions to one pickup, then an updated pickup and a separate hall proposal. The balance stayed at ₹38,300 and three other weddings stayed at their initial versions. Pink City Rides costs ₹300 and reaches the venue by 4:50 pm. Amber Hall costs ₹38,000 and seats all 120.

[Redelivery receipts](../../../evidence/monsoon/redelivery.json) match [the Pending screen](../../../evidence/monsoon/pending.png) on incident `cbbbfccf`. After Studio committed the first delivery we explicitly set its SQS visibility timeout to zero without deleting it. AWS returned the same message ID and body with receive count two. The local Python consumer passed both bodies to Studio. Its second receipt was `duplicate`. The same proposal and storage version 3 survived. We then deleted the message. This tests loss of an acknowledgement after the write. The log shows enqueue success, while the app receipt establishes the independent database write.

The [generated CloudFormation template](template.py) passed AWS ValidateTemplate. Stack creation returned an invalid security token on the bus, queue and log group, then rolled back to DELETE_COMPLETE. We used direct service APIs for the successful rehearsals. A complete stack deployment remains unverified. The separate [synchronous seating Lambda](../README.md) ran locally. Its S3 packaging design is independent of this path. Bedrock reported NOT_AUTHORIZED for Nova Micro in Sydney. No inference was attempted in the alert function. The [earlier recorded model calls](../../../output/rain/AWS.md) used Strands Python and Vertex AI.

## Replay locally

Use a new Studio profile and the [site setup](../../../site/README.md). Run the built app on loopback in one terminal. Use the same port in the second terminal. This creates decisions in fictional data. A fresh rain sample may already have a rain proposal, which will be refreshed.

```sh
cd site
STUDIO_PORT=5299 STUDIO_LOCAL_PROFILE=relay-demo npm run studio
```

```sh
cd planner
uv sync --frozen --python 3.12
export STUDIO_PORT=5299
node ../site/scripts/replan-inbox.mjs scope
for kind in train.delay cab.cancelled rain.alert
do
  uv run python -m aws.disruptions.publish "$kind" | node ../site/scripts/replan-inbox.mjs
done
uv run pytest -q tests/test_disruptions.py
```

Open Pending for Mira & Arjun. Each returned incident prefix identifies a proposal until another plan replaces it. The local pipeline tests the app boundary. It bypasses the AWS network. Neither publisher nor consumer runs at installation or startup.

## Repeat in an authorized sandbox

Use an isolated demo only. Keep credentials in the SDK credential chain. Generate the stack with `uv run python -m aws.disruptions.template > /tmp/baraatos-alerts.json`. The Wedding parameter is the ID emitted by the scope command. Use a short unique stack name and acknowledge CAPABILITY_IAM only after reviewing the scoped role. Validate allowed regions and cost coverage first. The template embeds the handler, so no package bucket is required. Use the Bus output, the final path segment of the Inbox URL and the Logs output below. The controlled roles for publishing, consuming and log reading need only events:PutEvents on this bus, sqs:GetQueueUrl, sqs:ReceiveMessage and sqs:DeleteMessage on this queue and logs:FilterLogEvents on this group respectively. The fault test separately used sqs:ChangeMessageVisibility on the disposable queue.

```sh
uv run python -m aws.disruptions.publish train.delay --minutes 45 --region "$REGION" --bus "$BUS"
uv run python -m aws.disruptions.consume --region "$REGION" --queue-name "$QUEUE_NAME" > /tmp/baraatos-receipt.json
uv run python -m aws.disruptions.trace --region "$REGION" --log-group "$LOG_GROUP" < /tmp/baraatos-receipt.json
```

Each consumer call polls for one message for up to five seconds. Repeat the receive if empty. Allow time for log ingestion before retrying the read-only trace. A successful PutEvents response alone proves only acceptance. Compare the published incident ID, app receipt, log outcome and Pending decision. The trace command was tested against fixtures. The live run used the official AWS tool for AWS calls.

## Boundaries and failure handling

- Version 1 accepts a wedding UUID, plan revision, incident UUID, observation time in Unix seconds and one kind. Only train.delay accepts minutes, from 1 to 1440. Guests, prices, addresses, actions, contact fields and free text are rejected. A single synthetic arrival and reception are resolved within the authorized rehearsal.
- EventBridge retries twice for up to 300 seconds. Lambda asynchronous retries are limited to one within 300 seconds. Queue failures raise a sanitized error. The queue has a 60-second visibility timeout and 900-second retention. A consumer failure or mismatched receipt leaves delivery unacknowledged. This bounded demonstration has no dead-letter archive. Persistent failures can expire and require a new observation.
- Studio rechecks organizer membership, wedding, storage version, plan revision, duplicates, future skew over 30 seconds, age over 900 seconds and ordering within a kind. It caps retained incident receipts at 128 in the active window. It saves the decision and receipt in one conditional write. A blocked plan requires attention. Approval rechecks availability, seats, costs and outstanding decisions. Guest booking details and committed spend stay unchanged until approval.
- In a production integration replace the loopback rehearsal identity with an authenticated service bound to its tenant. Use operational alerting and a reviewed retention and failure recovery policy before relying on this for real bookings.

## Cost and cleanup

The four 128 MiB invocations were billed for 6,153, 232, 257 and 6,426 ms. That totals 1.6335 GB-seconds. Four custom events, four sends, five successful message receives, four deletes, one visibility change and small log records put the estimated incremental data-plane cost below US$0.01 before credits. The actual invoice was not measured. See the published rates for [EventBridge](https://aws.amazon.com/eventbridge/pricing/), [Lambda](https://aws.amazon.com/lambda/pricing/), [SQS](https://aws.amazon.com/sqs/pricing/) and [CloudWatch](https://aws.amazon.com/cloudwatch/pricing/). No plan change, subscription, always-on worker or provisioned concurrency was required.

For a stack deployment remove the disposable stack and verify deletion. For direct provisioning stop publishing, remove the target, delete the rule and bus, then delete the function, queue, log group, inline policy and role. Check each resource by the run-specific name. Both evidence files record empty post-cleanup listings. Retain only sanitized receipts.
