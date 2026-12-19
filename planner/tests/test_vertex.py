"""No Google requests. Run the Strands provider and intercept GenAI's transport."""

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import google.auth
import pytest
from google.auth.credentials import AnonymousCredentials
from google.genai import types
from google.genai._api_client import BaseApiClient

import vertex


@pytest.fixture
def transport(monkeypatch, tmp_path):
    observed = []

    def mock_credentials(**kwargs):
        return AnonymousCredentials(), "synthetic"

    async def stream(self, method, path, body, options):
        assert self.vertexai and method == "post"
        observed.append((path, body))

        async def response():
            data = {
                "candidates": [
                    {
                        "content": {
                            "role": "model",
                            "parts": [{"text": '{"eligible":[1]}'}],
                        },
                        "finishReason": "STOP",
                    }
                ],
                "usageMetadata": {
                    "promptTokenCount": 125,
                    "candidatesTokenCount": 12,
                    "totalTokenCount": 137,
                },
            }
            yield types.HttpResponse(body=json.dumps(data))

        return response()

    monkeypatch.setattr(BaseApiClient, "async_request_streamed", stream)
    monkeypatch.setattr(google.auth, "default", mock_credentials)
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    monkeypatch.setenv("GOOGLE_CLOUD_PROJECT", "synthetic")
    for var in ("GOOGLE_API_KEY", "GEMINI_API_KEY", "GOOGLE_APPLICATION_CREDENTIALS"):
        monkeypatch.delenv(var, raising=False)
    return observed


async def test_strands_gemini_offline(transport):
    result = await vertex.check(
        [[0, 0, 1, 10, 2, 30, 2, 4], [1, 1, 1, 0, 0, 0, 0, 4]], [1]
    )
    assert len(transport) == 1
    path, body = transport[0]
    assert vertex.MODEL in path and "137 tokens" in result
    assert body["generationConfig"]["maxOutputTokens"] == 384
    assert body["generationConfig"]["responseMimeType"] == "application/json"
    assert not body.get("tools")
    with pytest.raises(ValueError, match="agree"):
        await vertex.check([[0, 0, 1, 0, 0, 0, 0, 4]], [])


def test_http_live_boundary_and_minimization(
    client, payload, monkeypatch, transport, riya_ride
):
    monkeypatch.setenv("BARAATOS_VERTEX", "1")
    assert client.post("/plan", json=payload).status_code == 503
    key = "x" * 30
    monkeypatch.setenv("PLANNER_TOKEN", key)
    assert client.post("/plan", json=payload).status_code == 401
    assert transport == []
    headers = {"Authorization": "Bearer " + key}
    r = client.post("/plan", json=payload, headers=headers)
    assert r.status_code == 200 and r.json()["hallId"] == "amber"
    assert vertex.MODEL in r.json()["mode"]
    assert len(transport) == 1
    outgoing = json.dumps(transport)
    assert all(
        value not in outgoing
        for value in (
            "Riya",
            "Shah",
            "Avichal",
            "Jaipur",
            riya_ride["plate"],
            "amber",
            "guest-",
        )
    )


def test_failure_and_explicit_guided_recovery(client, payload, monkeypatch):
    async def unavailable(*args, **kwargs):
        raise TimeoutError("provider details")

    monkeypatch.setattr(vertex, "check", unavailable)
    monkeypatch.setenv("BARAATOS_VERTEX", "1")
    key = "x" * 30
    monkeypatch.setenv("PLANNER_TOKEN", key)
    headers = {"Authorization": "Bearer " + key}
    r = client.post("/plan", json=payload, headers=headers)
    assert r.status_code == 503 and "provider details" not in r.text
    payload["guided"] = True
    r = client.post("/plan", json=payload, headers=headers)
    assert r.status_code == 200 and r.json()["mode"].startswith("Demo planner")


def test_provider_concurrent_budget_limit(tmp_path):
    ledger = tmp_path / "ledger.sqlite3"

    def reserve_one(_):
        try:
            return vertex.reserve(ledger)
        except ValueError:
            return None

    with ThreadPoolExecutor(max_workers=8) as executor:
        invoices = list(executor.map(reserve_one, range(vertex.MAX_ATTEMPTS + 4)))
    assert invoices.count(None) == 4
    assert sorted(filter(None, invoices)) == list(range(1, 51))
    with pytest.raises(ValueError, match="budget"):
        vertex.reserve(ledger)


def test_reject_oversized_input():
    with pytest.raises(ValueError, match="limit"):
        vertex.prompt_for([[1] * 5000])
