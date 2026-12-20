"""Private Lambda integration tests. Replace boto3's client before construction."""

import json
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from zipfile import ZipFile

import boto3
import pytest

from aws import handler, package
from aws.invoke import invoke, project

ARN = "arn:aws:lambda:ap-south-1:123456789012:function:synthetic-test"
CONTEXT = SimpleNamespace(
    get_remaining_time_in_millis=lambda: 25000, aws_request_id="test"
)


def test_local_handler_uses_no_model(monkeypatch, payload, riya_ride):
    monkeypatch.setenv("BARAATOS_VERTEX", "1")
    monkeypatch.delenv("BARAATOS_RUNTIME", raising=False)
    data = project(payload)
    raw = handler.encode(data)
    assert len(raw) < handler.MAX_BYTES
    assert all(
        value not in raw
        for value in (
            b"Riya Shah",
            b"Kesar",
            riya_ride["plate"].encode(),
            b"Avichal",
            b"contact",
            b"history",
            b"receipts",
        )
    )
    r = handler.handle(data, CONTEXT)
    assert (
        r["status"] == "feasible"
        and len(r["assignments"]) == 120
        and r["remaining"] == 2200000
    )
    assert r["mode"] == "Demo planner · AWS Strands" and "local" in r["evidence"][0]


def test_lambda_rehearsal_limits(payload):
    assert handler.handle({"oversized": "x" * handler.MAX_BYTES}, CONTEXT) == {
        "error": "invalid_request"
    }
    assert handler.handle(
        payload, SimpleNamespace(get_remaining_time_in_millis=lambda: 21999)
    ) == {"error": "insufficient_time"}
    payload["wedding"]["demo"] = False
    with pytest.raises(ValueError, match="synthetic"):
        project(payload)
    payload["wedding"]["halls"][0].update(capacity=168, tables=21)
    assert handler.handle(payload, CONTEXT) == {"error": "invalid_request"}


@pytest.mark.parametrize(
    "problem", ["success", "service_error", "bad_seat", "stale", "oversized"]
)
def test_sdk_contract(monkeypatch, payload, problem):
    calls = []

    class Fake:
        def invoke(self, FunctionName, InvocationType, Payload):
            assert FunctionName == ARN and InvocationType == "RequestResponse"
            calls.append(InvocationType)
            r = handler.handle(json.loads(Payload), CONTEXT)
            if problem == "bad_seat":
                r["assignments"][0]["seatId"] = "forged"
            if problem == "stale":
                r["revision"] = 0
            raw = (
                b"x" * (handler.MAX_BYTES + 1)
                if problem == "oversized"
                else handler.encode(r)
            )
            return {
                "StatusCode": 200,
                "FunctionError": "Unhandled" if problem == "service_error" else None,
                "Payload": BytesIO(raw),
            }

        def close(self):
            calls.append("closed")

    def fake(service, region_name, config):
        assert service == "lambda" and region_name == "ap-south-1"
        assert config.retries == {"total_max_attempts": 1} and config.read_timeout == 35
        return Fake()

    monkeypatch.setattr(boto3, "client", fake)
    if problem == "success":
        result = invoke(payload, ARN)
        assert result.hallId == "amber" and len(result.assignments) == 120
    else:
        with pytest.raises(RuntimeError):
            invoke(payload, ARN)
    assert calls == ["RequestResponse", "closed"]


def test_source_allowlist_and_quotas(tmp_path, monkeypatch):
    requirements = package.requirements()
    assert (
        b"strands-agents==1.70.0" in requirements
        and b"ortools==9.15.6755" in requirements
    )
    assert b"google-genai" not in requirements and b"--hash=sha256:" in requirements
    deps = tmp_path / "deps"
    deps.mkdir()
    (deps / ".env").write_text("omitted")
    target = tmp_path / "planner.zip"
    package.bundle(deps, target)
    with ZipFile(target) as z:
        assert set(z.namelist()) == {
            "seating.py",
            "contracts.py",
            "verifier.py",
            "workflow.py",
            "vertex.py",
            "handler.py",
        }
    monkeypatch.setattr(package, "MAX_EXPANDED_BYTES", 1)
    with pytest.raises(ValueError, match="expanded"):
        package.bundle(deps, target)


def test_no_http_ingress_or_inference_policy():
    resources = json.loads(
        (Path(__file__).parents[1] / "aws" / "template.json").read_text()
    )["Resources"]
    assert {r["Type"] for r in resources.values()} == {
        "AWS::Lambda::Function",
        "AWS::Logs::LogGroup",
        "AWS::IAM::Role",
    }
    fn = resources["Planner"]["Properties"]
    assert (
        fn["MemorySize"] == 2048
        and fn["ReservedConcurrentExecutions"] == 1
        and fn["Timeout"] == 25
    )
    assert fn["Environment"]["Variables"]["BARAATOS_VERTEX"] == "0"
    role = resources["PlannerRole"]["Properties"]
    assert not role.get("ManagedPolicyArns")
    assert {
        a
        for p in role["Policies"]
        for s in p["PolicyDocument"]["Statement"]
        for a in s["Action"]
    } == {"logs:CreateLogStream", "logs:PutLogEvents"}


def test_local_lambda_keeps_selected_rules_private_and_binding(payload):
    wedding = payload["wedding"]
    wedding["seatRules"] = {
        "ceremony": [{"kind": "stage", "parties": [{"family": "Mehta"}]}],
        "reception": [
            {
                "kind": "apart",
                "parties": [{"family": "Mehta"}, {"family": "Kohli"}],
                "metres": 12,
            },
            {
                "kind": "caregiver",
                "parties": [{"guestId": "guest-001"}, {"guestId": "guest-008"}],
            },
        ],
    }
    data = project(payload)
    assert list(data["wedding"]["seatRules"]) == ["reception"]
    assert not any(
        word in handler.encode(data) for word in [b"Mehta", b"Kohli", b"Shah"]
    )
    result = handler.handle(data, CONTEXT)
    assert result["status"] == "feasible" and len(result["assignments"]) == 120
    seats = {s["guestId"]: s for s in result["assignments"]}
    assert seats["guest-001"]["table"] == seats["guest-008"]["table"]
    assert abs(seats["guest-001"]["seat"] - seats["guest-008"]["seat"]) in (1, 7)
    wedding["seatRules"]["reception"][0]["metres"] = 100
    assert handler.handle(project(payload), CONTEXT)["status"] != "feasible"
    wedding["seatRules"]["reception"][0]["parties"][0] = {"family": "missing"}
    with pytest.raises(ValueError, match="Unknown seating"):
        project(payload)
