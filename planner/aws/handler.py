"""A CPU-only Lambda Event Function. The AWS Invoke API authenticates its caller."""

import asyncio
import json
import os

from contracts import Request
from workflow import plan

MAX_BYTES = 1024 * 1024
MAX_SECONDS = 20


def encode(data) -> bytes:
    raw = json.dumps(data, separators=(",", ":"), allow_nan=False).encode()
    if len(raw) > MAX_BYTES:
        raise ValueError("Exceeds the rehearsal payload limit")
    return raw


def validate(data) -> Request:
    encode(data)
    req = Request.model_validate(data)
    w = req.wedding
    if (
        len(w.guests) > 160
        or len(w.events) > 12
        or len(w.halls) > 8
        or any(h.capacity > 160 for h in w.halls)
    ):
        raise ValueError("Exceeds the rehearsal inventory limit")
    return req


async def _run(req):
    async with asyncio.timeout(MAX_SECONDS):
        # Vertex is deliberately unavailable here. Its workstation attempt ledger
        # cannot be shared safely across Lambda execution environments.
        return await plan(req, live=False)


def handle(event, context):
    try:
        req = validate(event)
    except (ValueError, TypeError, RecursionError):
        return {"error": "invalid_request"}
    if context.get_remaining_time_in_millis() < (MAX_SECONDS + 2) * 1000:
        return {"error": "insufficient_time"}
    try:
        answer = asyncio.run(_run(req)).model_dump(mode="json")
        if os.getenv("BARAATOS_RUNTIME") == "lambda" and os.getenv(
            "AWS_LAMBDA_FUNCTION_NAME"
        ):
            # The shared implementation describes local runs by default.
            answer["evidence"][0] = answer["evidence"][0].replace(
                " · local · ", " · AWS Lambda · ", 1
            )
            answer["evidence"].append(f"Lambda request · {context.aws_request_id}")
        encode(answer)
        return answer
    except Exception:  # noqa: BLE001 - never put provider or event details in an error
        return {"error": "planning_failed"}
