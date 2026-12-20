"""EventBridge target for one synthetic wedding. No booking or database access."""

import json
import os
import re
import time

KINDS = {"train.delay", "cab.cancelled", "rain.alert"}
UUID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")


def valid(event, scope, account, now):
    if not isinstance(event, dict) or event.get("account") != account:
        return False
    if (event.get("source"), event.get("detail-type")) != (
        "in.baraatos.simulation",
        "Disruption.v1",
    ):
        return False
    d = event.get("detail")
    if not isinstance(d, dict) or d.get("weddingId") != scope:
        return False
    kind = d.get("kind")
    keys = {"version", "weddingId", "revision", "incidentId", "kind", "observedAt"}
    if kind == "train.delay":
        keys.add("minutes")
        if type(d.get("minutes")) is not int or not 1 <= d["minutes"] <= 1440:
            return False
    return (
        d.keys() == keys
        and type(kind) is str
        and kind in KINDS
        and type(d["version"]) is int
        and d["version"] == 1
        and type(d["revision"]) is int
        and 1 <= d["revision"] <= 2**31 - 1
        and type(d["observedAt"]) is int
        and -30 <= now - d["observedAt"] <= 900
        and isinstance(d["incidentId"], str)
        and UUID.fullmatch(d["incidentId"]) is not None
    )


def process(event, queue, config, now):
    if not valid(event, config["WEDDING"], config["ACCOUNT"], now):
        print(json.dumps({"outcome": "rejected"}))
        return "rejected"
    d = event["detail"]
    trace = {"incidentId": d["incidentId"], "kind": d["kind"]}
    try:
        queue.send_message(
            QueueUrl=config["INBOX"],
            MessageBody=json.dumps(d, separators=(",", ":")),
            MessageGroupId=d["weddingId"],
            MessageDeduplicationId=d["incidentId"],
        )
    except Exception:  # noqa: BLE001 - redact transport and SDK errors at the log boundary
        print(json.dumps({**trace, "outcome": "delivery_failed"}))
        # No provider errors, addresses, tenant identifiers or raw payloads in logs.
        raise RuntimeError("Replan queue unavailable") from None
    print(json.dumps({**trace, "outcome": "enqueued"}))
    return "enqueued"


def handler(event, context):
    import boto3

    return process(event, boto3.client("sqs"), os.environ, int(time.time()))
