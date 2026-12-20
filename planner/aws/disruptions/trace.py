"""Match an app receipt to CloudWatch without printing log lines or account details."""

import argparse
import json
import sys

from .handler import KINDS, UUID


def correlate(logs, group, receipt):
    incident = receipt.get("incidentId")
    kind = receipt.get("kind")
    if (
        not isinstance(incident, str)
        or not UUID.fullmatch(incident)
        or kind not in KINDS
        or receipt.get("outcome")
        not in {"pending", "blocked", "failed", "duplicate", "stale"}
    ):
        raise ValueError("Invalid Studio receipt")
    expected = {"incidentId": incident, "kind": kind, "outcome": "enqueued"}
    params = {"logGroupName": group, "filterPattern": f'"{incident}"'}
    # A bounded lookup for a short-lived, dedicated rehearsal group.
    for _ in range(3):
        page = logs.filter_log_events(**params)
        for event in page["events"]:
            try:
                line = json.loads(event["message"])
            except json.JSONDecodeError:
                continue
            if line == expected:
                return {
                    **expected,
                    "cloudWatchTimeMs": event["timestamp"],
                    "studio": receipt["outcome"],
                }
        if not page.get("nextToken"):
            break
        params["nextToken"] = page["nextToken"]
    raise LookupError("No matching enqueue record yet")


if __name__ == "__main__":
    import boto3
    from botocore.exceptions import BotoCoreError, ClientError

    parser = argparse.ArgumentParser()
    parser.add_argument("--region", required=True)
    parser.add_argument("--log-group", required=True)
    args = parser.parse_args()
    try:
        client = boto3.client("logs", region_name=args.region)
        print(json.dumps(correlate(client, args.log_group, json.load(sys.stdin))))
    except (
        BotoCoreError,
        ClientError,
        ValueError,
        LookupError,
        AttributeError,
        TypeError,
    ):
        parser.exit(
            1, "No verified match. Check the receipt, region and log delivery.\n"
        )
