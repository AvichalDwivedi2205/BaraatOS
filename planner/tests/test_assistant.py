from contextlib import asynccontextmanager

import pytest

import intent

AUTH = {"authorization": "Bearer " + "s" * 32}


class Model:
    def __init__(self, name, args="{}"):
        self.name = name
        self.args = args
        self.tools = []

    async def stream(self, messages, **kwargs):
        if "tool_specs" in kwargs:
            assert kwargs["tool_choice"] == {"any": {}}
            self.tools = [spec["name"] for spec in kwargs["tool_specs"]]
            yield {"contentBlockStart": {"start": {"toolUse": {"name": self.name}}}}
            yield {"contentBlockDelta": {"delta": {"toolUse": {"input": self.args}}}}
            yield {"messageStop": {"stopReason": "tool_use"}}
        else:
            yield {"contentBlockDelta": {"delta": {"text": "Pickup at "}}}
            yield {"contentBlockDelta": {"delta": {"text": "{time}."}}}
            yield {"messageStop": {"stopReason": "end_turn"}}


def service(monkeypatch, model):
    @asynccontextmanager
    async def fake(payload):
        yield model

    monkeypatch.setenv("ASSISTANT_TOKEN", "s" * 32)
    monkeypatch.setattr(intent, "model_for", fake)


def test_assistant_requires_auth_and_streams_model_deltas(client, monkeypatch):
    model = Model("impact")
    service(monkeypatch, model)
    q = {"role": "organizer", "question": "Which cab preserves the hall move?"}
    assert client.post("/intent", json=q).status_code == 401
    assert client.post("/intent", json=q, headers=AUTH).json() == {"intent": "impact"}
    assert "impact" in model.tools
    p = {"forms": ["Pickup at {time}."]}
    assert client.post("/wording", json=p).status_code == 401
    r = client.post("/wording", json=p, headers=AUTH)
    assert r.status_code == 200
    assert r.text.splitlines() == [
        '{"text": "Pickup at "}',
        '{"text": "{time}."}',
        '{"done":true}',
    ]


@pytest.mark.parametrize(
    "name,args", [("impact", "{}"), ("pickup", '{"guest":"other"}')]
)
def test_guest_tools_have_no_scope_or_organizer_access(client, monkeypatch, name, args):
    model = Model(name, args)
    service(monkeypatch, model)
    q = {"role": "guest", "question": "Meri cab kab aayegi?"}
    assert client.post("/intent", json=q, headers=AUTH).status_code == 503
    assert set(model.tools).isdisjoint({"budget", "impact", "guests", "pending"})
