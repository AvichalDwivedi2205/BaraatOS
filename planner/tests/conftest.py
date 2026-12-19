import json
import os
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

os.environ["AWS_EC2_METADATA_DISABLED"] = "true"

from app import app
from contracts import Request


@pytest.fixture(scope="session")
def fixture_json():
    root = Path(__file__).resolve().parents[1]
    cli = root.parent / "site" / "node_modules" / ".bin" / "tsx"
    return subprocess.check_output([str(cli), str(root / "sample.ts")], cwd=root)


@pytest.fixture
def payload(fixture_json):
    return json.loads(fixture_json)


@pytest.fixture
def riya_ride(payload):
    guests = payload["wedding"]["guests"]
    return next(g["ride"] for g in guests if g["id"] == "riya")


@pytest.fixture
def sample(fixture_json):
    return Request.model_validate_json(fixture_json)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("BARAATOS_VERTEX", raising=False)
    monkeypatch.delenv("PLANNER_TOKEN", raising=False)
    with TestClient(app, client=("127.0.0.1", 9999)) as client:
        yield client
