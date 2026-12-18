"""A bounded, optional second opinion on anonymous venue inventory."""

import asyncio
import json
import os
import sqlite3
from contextlib import closing
from pathlib import Path

from pydantic import BaseModel, ConfigDict

MODEL = "gemini-3.1-flash-lite"
MAX_ATTEMPTS = 50
INPUT_BYTES = 4096
OUTPUT_TOKENS = 384


class Eligibility(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    eligible: list[int]


def reserve(path: Path) -> int:
    """Count attempted calls, including failures, across processes and restarts."""
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with closing(sqlite3.connect(path, timeout=2)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute(
            "CREATE TABLE IF NOT EXISTS spend (n INTEGER PRIMARY KEY, at TEXT DEFAULT CURRENT_TIMESTAMP)"
        )
        used = db.execute("SELECT count(*) FROM spend").fetchone()[0]
        if used >= MAX_ATTEMPTS:
            raise ValueError("Provider budget exhausted")
        db.execute("INSERT INTO spend(n) VALUES (?)", (used + 1,))
        return used + 1


def prompt_for(rows: list[list[int]]) -> str:
    message = (
        "Which venue indices pass ALL filters? Return the sorted list of zero-based indices. "
        "Each row is [index,slot_free,indoor_ok,spare_places,spare_accessible_places,"
        "remaining_change_limit,remaining_budget,balance_after_change]. "
        "The two flags must both be 1. The other five values must all be >= 0. "
        "Do not modify the limits. Rows: " + json.dumps(rows, separators=(",", ":"))
    )
    if (
        len(message.encode())
        + len(json.dumps(Eligibility.model_json_schema()).encode())
        > INPUT_BYTES
    ):
        raise ValueError("Provider input limit exceeded")
    return message


async def check(rows: list[list[int]], expected: list[int]) -> str:
    # No application-default credentials are looked up unless an explicit live run
    # reaches the venue node. Do not use an API key from another developer tool.
    from google import genai
    from google.auth import default
    from strands.models.gemini import GeminiModel

    message = prompt_for(rows)
    project = os.environ["GOOGLE_CLOUD_PROJECT"]
    credentials, _ = await asyncio.to_thread(
        default, scopes=["https://www.googleapis.com/auth/cloud-platform"]
    )
    client = genai.Client(
        vertexai=True,
        project=project,
        location="global",
        credentials=credentials,
        http_options={"timeout": 8000, "retry_options": {"attempts": 1}},
    )
    try:
        model = GeminiModel(
            client=client,
            model_id=MODEL,
            params={
                "max_output_tokens": OUTPUT_TOKENS,
                "temperature": 0,
                "thinking_config": {"thinking_level": "MINIMAL"},
                "response_mime_type": "application/json",
                "response_schema": Eligibility.model_json_schema(),
            },
        )
        ledger = Path.home() / ".local" / "state" / "baraatos" / "vertex-usage.sqlite3"
        call = await asyncio.to_thread(reserve, ledger)
        answer, usage, complete = "", {}, False
        async for event in model.stream(
            [{"role": "user", "content": [{"text": message}]}]
        ):
            answer += (
                event.get("contentBlockDelta", {}).get("delta", {}).get("text", "")
            )
            if "metadata" in event:
                usage = event["metadata"].get("usage", {})
            if "messageStop" in event:
                complete = event["messageStop"]["stopReason"] == "end_turn"
        if not complete or Eligibility.model_validate_json(answer).eligible != expected:
            raise ValueError("Venue checks did not agree")
        tokens = f" · {usage['totalTokens']} tokens" if usage.get("totalTokens") else ""
        return f"Strands GeminiModel · Vertex AI {MODEL} · check #{call}{tokens} · {len(expected)} eligible"
    finally:
        await client.aio.aclose()
        client.close()
