"""Forward one private FIFO delivery into the loopback rehearsal, acknowledging after commit."""

import argparse
import json
import subprocess
from pathlib import Path

APP = Path(__file__).resolve().parents[3] / "site"


def forward(body):
    """Require an application receipt bound to this delivery before allowing ACK."""
    run = subprocess.run(
        ["node", "scripts/replan-inbox.mjs"],
        input=body,
        text=True,
        cwd=APP,
        timeout=30,
        capture_output=True,
        check=True,
    )
    receipt = json.loads(run.stdout)
    detail = json.loads(body)
    if (
        receipt.get("incidentId") != detail["incidentId"]
        or receipt.get("kind") != detail["kind"]
    ):
        raise RuntimeError("Mismatched application receipt")
    if receipt["outcome"] not in {
        "pending",
        "blocked",
        "failed",
        "duplicate",
        "stale",
    }:
        raise RuntimeError("Missing application receipt")
    return receipt


def deliver(queue, url):
    batch = queue.receive_message(
        QueueUrl=url, MaxNumberOfMessages=1, WaitTimeSeconds=5
    )
    for message in batch.get("Messages", []):
        receipt = forward(message["Body"])
        queue.delete_message(QueueUrl=url, ReceiptHandle=message["ReceiptHandle"])
        print(json.dumps(receipt))


if __name__ == "__main__":
    import boto3

    parser = argparse.ArgumentParser()
    parser.add_argument("--region", required=True)
    parser.add_argument("--queue-name", required=True)
    args = parser.parse_args()
    client = boto3.client("sqs", region_name=args.region)
    deliver(client, client.get_queue_url(QueueName=args.queue_name)["QueueUrl"])
