"""Optional server-side client for the IAM-protected synchronous Invoke API."""

import re
from contextlib import closing

from botocore.config import Config

from contracts import Result
from verifier import verify

from .handler import MAX_BYTES, encode, validate


def _expand_party(party, guests):
    # Accept the planner wire form or one structured Studio selection.
    if isinstance(party, list):
        return party
    if isinstance(party, dict) and party.keys() == {"guestId"}:
        return [party["guestId"]]
    if isinstance(party, dict) and party.keys() == {"family"} and party["family"]:
        ids = [g["id"] for g in guests if g.get("family") == party["family"]]
        if ids:
            return ids
    raise ValueError("Unknown seating selection")


def project(snapshot: dict) -> dict:
    # Pydantic allowlists planner fields, eliminating names, contacts, sessions,
    # addresses, proposal history and invitations. Replace grouping labels too.
    if snapshot.get("wedding", {}).get("demo") is not True:
        raise ValueError("Only synthetic demo weddings may leave this host")
    # Discard accumulated history before applying the network payload limit.
    from contracts import Request

    wedding = snapshot["wedding"]
    selected = snapshot["eventId"]
    rules = wedding.get("seatRules", {}).get(selected, [])
    scoped = [
        {
            **rule,
            "parties": [_expand_party(p, wedding["guests"]) for p in rule["parties"]],
        }
        for rule in rules
    ]
    req = Request.model_validate(
        {
            **snapshot,
            "wedding": {**wedding, "seatRules": {selected: scoped} if scoped else {}},
        }
    )
    data = req.model_dump(mode="json", by_alias=True, exclude_defaults=True)
    families, vehicles = {}, {}
    for g in data["wedding"]["guests"]:
        if family := g.get("family"):
            g["family"] = families.setdefault(family, f"group{len(families)}")
        if plate := (g.get("ride") or {}).get("plate"):
            key = re.sub(r"[\s-]", "", plate).upper()
            g["ride"]["plate"] = vehicles.setdefault(key, f"vehicle{len(vehicles)}")
    return data


def invoke(snapshot: dict, function_arn: str) -> Result:
    """One IAM-signed call, no automatic retry. The caller still owns all writes."""
    import boto3

    match = re.fullmatch(
        r"arn:aws:lambda:([a-z0-9-]+):[0-9]{12}:function:[A-Za-z0-9_-]{1,64}",
        function_arn,
    )
    if not match:
        raise ValueError("Supply the exact function ARN from the private stack")
    data = project(snapshot)
    req = validate(data)
    config = Config(
        connect_timeout=3, read_timeout=35, retries={"total_max_attempts": 1}
    )
    with closing(boto3.client("lambda", region_name=match[1], config=config)) as client:
        response = client.invoke(
            FunctionName=function_arn,
            InvocationType="RequestResponse",
            Payload=encode(data),
        )
        with closing(response["Payload"]) as body:
            raw = body.read(MAX_BYTES + 1)
    if (
        response.get("StatusCode") != 200
        or response.get("FunctionError")
        or len(raw) > MAX_BYTES
    ):
        raise RuntimeError("Lambda invocation failed")
    try:
        answer = Result.model_validate_json(raw)
        if answer.revision != req.wedding.revision or len(answer.reports) != 3:
            raise ValueError
        scope = answer.reports[0].scope
        if (
            scope.weddingId != req.wedding.id
            or scope.eventId != req.eventId
            or scope.revision != req.wedding.revision
        ):
            raise ValueError
        if any(r.scope != scope for r in answer.reports) or {
            r.agent for r in answer.reports
        } != {"venue", "seating", "logistics"}:
            raise ValueError
        if answer.status == "feasible":
            if not answer.hallId or verify(req, answer.hallId, answer.assignments) != (
                answer.cost,
                answer.remaining,
            ):
                raise ValueError
        elif (
            answer.hallId
            or answer.assignments
            or answer.cost is not None
            or answer.remaining is not None
        ):
            raise ValueError
        return answer
    except ValueError:
        raise RuntimeError("Lambda returned no verified proposal") from None


def main():
    import argparse
    import json
    import sys

    parser = argparse.ArgumentParser(
        description="Invoke an explicitly authorized IAM-only rehearsal on synthetic data."
    )
    parser.add_argument("--function-arn", required=True)
    args = parser.parse_args()
    try:
        raw = sys.stdin.buffer.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError
        proposal = invoke(json.loads(raw), args.function_arn)
    except Exception:  # noqa: BLE001 - omit account details and private payloads from CLI output
        parser.exit(
            1,
            "No verified proposal returned. Check the synthetic input and IAM configuration.\n",
        )
    print(
        json.dumps(
            {
                "status": proposal.status,
                "revision": proposal.revision,
                "hallId": proposal.hallId,
                "chairCount": len(proposal.assignments),
                "evidence": proposal.evidence,
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
