from datetime import datetime, timedelta
from threading import Barrier

import pytest

import workflow
from contracts import Request
from seating import Solution
from verifier import Rejected, verify
from workflow import plan


def test_real_graph_to_seat(client, payload):
    response = client.post("/plan", json=payload)
    assert response.status_code == 200
    p = response.json()
    assert p["status"] == "feasible"
    assert (p["hallId"], p["cost"], p["remaining"]) == ("amber", 3800000, 2200000)
    assert p["mode"] == "Demo planner · AWS Strands"
    assert [r["agent"] for r in p["reports"]] == ["venue", "logistics", "seating"]
    assert all(r["scope"] == p["reports"][0]["scope"] for r in p["reports"])
    assert all(r["scope"]["revision"] == 1 and r["evidenceIds"] for r in p["reports"])
    assert "CP-SAT" in str(p["evidence"])
    assignments = p["assignments"]
    assert len(assignments) == len({a["seatId"] for a in assignments}) == 120
    assert len({a["guestId"] for a in assignments}) == 120
    assert all(a["eventId"] == "reception" and a["revision"] == 2 for a in assignments)
    assert (
        next(a for a in assignments if a["guestId"] == "riya")["seatId"]
        == "reception:amber:12:4"
    )
    needs = {g["id"] for g in payload["wedding"]["guests"] if g["stepFree"]}
    assert len(needs) == 4 and all(
        a["table"] == 1 for a in assignments if a["guestId"] in needs
    )


def test_agents_parallel(monkeypatch, client, payload):
    # A serial graph would time out on the first participant.
    barrier = Barrier(2, timeout=4)

    def wait_then_run(task):
        def wrapped(*args, **kwargs):
            barrier.wait()
            return task(*args, **kwargs)

        return wrapped

    for function in ("check_inventory", "logistics"):
        monkeypatch.setattr(
            workflow, function, wait_then_run(getattr(workflow, function))
        )
    assert client.post("/plan", json=payload).status_code == 200


async def test_adjustment_is_not_publication(sample):
    p = await plan(sample.model_copy(update={"limit": 3000000}))
    assert p.status == "blocked" and p.assignments == [] and p.hallId is None
    assert p.suggestedLimit == 3800000 and p.cost is None and p.remaining is None
    assert sample.event.hallId == "lawn" and sample.wedding.committed == 294000000
    exact = await plan(sample.model_copy(update={"limit": p.suggestedLimit}))
    assert exact.hallId == "amber"


async def test_lock_blocks_adjustment(payload):
    payload["wedding"]["assignments"][0]["locked"] = True
    moved = await plan(Request.model_validate(payload))
    assert moved.status == "blocked" and moved.suggestedLimit is None
    assert "lock" in str(moved.warnings)
    payload.update(hallId="lawn", indoor=False)
    stayed = await plan(Request.model_validate(payload))
    assert [a.seatId for a in stayed.assignments if a.locked] == ["reception:lawn:1:1"]


@pytest.mark.parametrize(
    "problem",
    [
        "missing_graph",
        "no_ramp",
        "disconnected",
        "closed",
        "late",
        "slot",
        "budget",
        "exclusions",
        "duplicate_event",
    ],
)
async def test_admission_fails_closed(payload, problem):
    w = payload["wedding"]
    graph = payload["floors"]["amber"]
    if problem == "missing_graph":
        del payload["floors"]["amber"]
    elif problem == "no_ramp":
        for edge in graph["edges"]:
            if edge["to"].startswith("seat-1-"):
                edge["stairs"] = True
    elif problem == "disconnected":
        graph["edges"] = [
            e for e in graph["edges"] if e["from"] not in ("east", "west")
        ]
    elif problem == "closed":
        w["halls"][1]["available"] = False
    elif problem == "late":
        w["guests"][0]["ride"] = {"pickup": "2026-12-20T13:20:00Z"}
    elif problem == "slot":
        w["halls"][1]["slots"].append(
            {
                "available": False,
                "start": "2026-12-20T13:20:00Z",
                "end": "2026-12-20T13:40:00Z",
            }
        )
    elif problem == "budget":
        w["committed"] = 299000000
    elif problem == "exclusions":
        w["guests"][0]["excludedSeats"] = [
            f"reception:amber:1:{i}" for i in range(1, 9)
        ]
    elif problem == "duplicate_event":
        w["events"].append({**w["events"][1], "id": "other", "hallId": "amber"})
    p = await plan(Request.model_validate(payload))
    assert p.status == "blocked" and p.suggestedLimit is None and not p.assignments


@pytest.mark.parametrize("minutes", [10, 29, 30])
async def test_vehicle_pickup_window(payload, riya_ride, minutes):
    pickup = datetime.fromisoformat(riya_ride["pickup"])
    other = next(g for g in payload["wedding"]["guests"] if g["id"] != "riya")
    other["ride"] = {
        "pickup": (pickup + timedelta(minutes=minutes)).isoformat(),
        "plate": riya_ride["plate"].lower().replace(" ", "-"),
    }
    result = await plan(Request.model_validate(payload))
    if minutes < 30:
        assert result.status == "blocked" and result.suggestedLimit is None
        assert not result.assignments
        assert any("overlapping pickups" in warning for warning in result.warnings)
    else:
        assert result.status == "feasible" and len(result.assignments) == 120


async def test_preference_is_soft_and_stable(payload):
    standard = await plan(Request.model_validate(payload))
    payload["wedding"]["guests"].reverse()
    assert (
        await plan(Request.model_validate(payload))
    ).assignments == standard.assignments
    guest = next(g for g in payload["wedding"]["guests"] if g["id"] == "riya")
    guest["preference"]["seat"] = 7
    changed = await plan(Request.model_validate(payload))
    assert next(a for a in changed.assignments if a.guestId == "riya").seat == 7
    guest["excludedSeats"] = ["reception:amber:12:7"]
    revised = await plan(Request.model_validate(payload))
    assert next(a for a in revised.assignments if a.guestId == "riya").seat != 7


async def test_independent_verifier(sample):
    response = await plan(sample)
    first, second, *others = response.assignments
    collision = second.model_copy(
        update={"seatId": first.seatId, "table": first.table, "seat": first.seat}
    )
    for bad in (
        collision,
        second.model_copy(update={"revision": 1}),
        second.model_copy(update={"locked": True}),
    ):
        with pytest.raises(Rejected):
            verify(sample, "amber", [first, bad, *others])
    with pytest.raises(Rejected):
        verify(
            sample.model_copy(update={"limit": 3799999}), "amber", response.assignments
        )
    with pytest.raises(Rejected):
        verify(sample, "amber", response.assignments[:-1])
    sample.floors["amber"].edges.clear()
    with pytest.raises(Rejected):
        verify(sample, "amber", response.assignments)


async def test_first_seating_and_open_event(payload):
    w = payload["wedding"]
    w["assignments"] = []
    w["guests"] = w["guests"][:2]
    p = await plan(Request.model_validate(payload))
    assert len(p.assignments) == 2 and all(a.table == 1 for a in p.assignments)
    w["events"][1]["seated"] = False
    p = await plan(Request.model_validate(payload))
    assert p.status == "feasible" and not p.assignments


@pytest.mark.parametrize(
    "defect", ["event", "limit", "boolean", "capacity", "negative", "missing_access"]
)
def test_missing_and_invalid_facts(client, payload, defect):
    if defect == "event":
        payload["eventId"] = "not-a-real-event"
    elif defect == "limit":
        del payload["limit"]
    elif defect == "boolean":
        payload["limit"] = True
    elif defect == "capacity":
        payload["wedding"]["halls"][1]["capacity"] = 1000
    elif defect == "negative":
        payload["limit"] = -1
    elif defect == "missing_access":
        del payload["wedding"]["guests"][0]["stepFree"]
    r = client.post("/plan", json=payload)
    assert r.status_code == 422 and "Riya" not in r.text


def test_bad_revision_or_output_blocks_solver(client, payload, monkeypatch):
    original = workflow.logistics

    def bad(*args):
        result = original(*args)
        return result.model_copy(
            update={"scope": result.scope.model_copy(update={"revision": 0})}
        )

    monkeypatch.setattr(workflow, "logistics", bad)
    called = []
    monkeypatch.setattr(workflow, "solve", lambda *a, **kw: called.append(True))
    assert client.post("/plan", json=payload).status_code == 503
    monkeypatch.setattr(workflow, "logistics", lambda *args: "unexpected")
    assert client.post("/plan", json=payload).status_code == 503
    assert called == []


async def test_solver_timeout_distinct(sample, monkeypatch):
    monkeypatch.setattr(
        workflow,
        "solve",
        lambda *args, **kwargs: Solution(
            hallId="amber", status="timeout", assignments=[]
        ),
    )
    r = await plan(sample)
    assert r.hallId is None and r.status == "timeout" and not r.assignments


def test_site_verifier_accepts_only_genuine_chairs(client, payload):
    import json
    import subprocess
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    cli = root.parent / "site" / "node_modules" / ".bin" / "tsx"
    response = client.post("/plan", json=payload)
    data = {"wedding": payload["wedding"], "result": response.json()}
    subprocess.run(
        [str(cli), str(root / "tests" / "acceptance.ts")],
        cwd=root,
        input=json.dumps(data),
        text=True,
        check=True,
    )
