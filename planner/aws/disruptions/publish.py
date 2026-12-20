"""Build a sample event from a local rehearsal. Only --bus sends it to AWS."""

import argparse
import json
import subprocess
import time
import uuid

from .consume import APP
from .handler import KINDS, valid


def sample(kind, scope, now, minutes=45):
    detail = {
        "version": 1,
        "weddingId": scope["weddingId"],
        "revision": scope["revision"],
        "observedAt": now,
        "incidentId": str(uuid.uuid4()),
        "kind": kind,
    }
    if kind == "train.delay":
        detail["minutes"] = minutes
    event = {
        "account": "local",
        "source": "in.baraatos.simulation",
        "detail-type": "Disruption.v1",
        "detail": detail,
    }
    if not valid(event, scope["weddingId"], "local", now):
        raise ValueError("Invalid simulated disruption")
    return event


def send(client, bus, event):
    response = client.put_events(
        Entries=[
            {
                "EventBusName": bus,
                "Source": event["source"],
                "DetailType": event["detail-type"],
                "Detail": json.dumps(event["detail"]),
            }
        ]
    )
    if response["FailedEntryCount"] or not response["Entries"][0].get("EventId"):
        raise RuntimeError("EventBridge did not accept the simulation")
    return {
        "eventId": response["Entries"][0]["EventId"],
        "incidentId": event["detail"]["incidentId"],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("kind", choices=sorted(KINDS))
    parser.add_argument("--minutes", type=int)
    parser.add_argument("--region")
    parser.add_argument("--bus")
    args = parser.parse_args()
    if bool(args.region) != bool(args.bus):
        parser.error("Specify both --region and --bus for live delivery")
    if args.minutes is not None and args.kind != "train.delay":
        parser.error("Only train.delay accepts --minutes")
    scope = json.loads(
        subprocess.check_output(
            ["node", "scripts/replan-inbox.mjs", "scope"],
            cwd=APP,
            timeout=10,
        )
    )
    event = sample(
        args.kind,
        scope,
        int(time.time()),
        args.minutes if args.minutes is not None else 45,
    )
    if args.bus:
        import boto3

        print(
            json.dumps(
                send(boto3.client("events", region_name=args.region), args.bus, event)
            )
        )
    else:
        print(json.dumps(event["detail"]))
