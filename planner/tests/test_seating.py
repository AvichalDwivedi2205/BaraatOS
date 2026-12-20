"""Relationship rules across the anonymous transport and both independent verifiers."""

import json
import math
import subprocess
from pathlib import Path

import pytest
from pydantic import ValidationError

from contracts import Request
from verifier import Rejected, verify
from workflow import plan


def party(*numbers):
    return [f"guest-{n:03d}" for n in numbers]


def rule(kind, *parties, **extra):
    return {"kind": kind, "parties": list(parties), **extra}


def with_rules(payload, *rules):
    payload["wedding"]["seatRules"] = {"reception": list(rules)}
    return Request.model_validate(payload)


def inside_site(source, data):
    site = Path(__file__).resolve().parents[2] / "site"
    return subprocess.check_output(
        [str(site / "node_modules/.bin/tsx"), "-e", source],
        cwd=site,
        input=json.dumps(data),
        text=True,
    )


async def test_anonymous_rain_roundtrip_through_site_and_both_verifiers(payload):
    w = payload["wedding"]
    g = lambda n: {"guestId": party(n)[0]}
    w["seatRules"] = {
        "reception": [
            rule("apart", {"family": "Mehta"}, {"family": "Kohli"}, metres=12),
            rule("together", g(17), g(25), g(33)),
            rule("nearby", g(41), g(81)),
            rule("stage", g(113)),
            rule("caregiver", g(1), g(8)),
        ]
    }
    raw = inside_site(
        """
        import {readFileSync} from 'node:fs'
        import {plannerFacts} from './server/plannerFacts'
        const w = JSON.parse(readFileSync(0, 'utf8'))
        process.stdout.write(JSON.stringify(plannerFacts(w, 'reception')))
        """,
        w,
    )
    assert all(name not in raw for name in ("Mehta", "Kohli", "Riya Shah", "Kesar"))
    req = Request.model_validate({**payload, "wedding": json.loads(raw)})
    assert req.wedding.seatRules["reception"][0].parties == [
        party(*range(1, 9)),
        party(*range(9, 17)),
    ]
    result = await plan(req)
    assert result.status == "feasible"
    assert result.hallId == "amber"
    verify(req, "amber", result.assignments)
    assert len({a.seatId for a in result.assignments}) == 120
    seats = {a.guestId: a for a in result.assignments}
    assert all(seats[g].table == 1 for g in party(1, 2, 3, 4))
    assert len({seats[g].table for g in party(17, 25, 33)}) == 1
    assert abs(seats["guest-001"].seat - seats["guest-008"].seat) in (1, 7)
    assert seats["guest-113"].table <= 4
    assert seats["guest-041"].table == seats["guest-081"].table
    assert seats["riya"].seatId == "reception:amber:12:4"
    inside_site(
        """
        import {readFileSync} from 'node:fs'
        import {verifyAssignments} from './server/checks'
        const {w, seats} = JSON.parse(readFileSync(0, 'utf8'))
        verifyAssignments(w, w.events[1], w.halls[1], seats)
        """,
        {"w": w, "seats": result.model_dump(mode="json")["assignments"]},
    )


async def test_rain_and_attendance_changes_preserve_all_but_preferred_swap(payload):
    w = payload["wedding"]
    old = {a["guestId"]: a for a in w["assignments"] if a["eventId"] == "reception"}
    for state in ("rain", "cancel", "late"):
        if state == "cancel":
            w["guests"][34]["rsvp"] = "declining"
        if state == "late":
            w["guests"].append({**w["guests"][35], "id": "late", "family": ""})
        result = await plan(Request.model_validate(payload))
        assert result.status == "feasible"
        assert len(result.assignments) == (119 if state == "cancel" else 120)
        changed = {
            a.guestId
            for a in result.assignments
            if (b := old.get(a.guestId))
            and (b["table"], b["seat"]) != (a.table, a.seat)
        }
        assert changed == {"guest-092", "riya"}


async def test_nearby_moves_whole_families_without_churning_unrelated_tables(payload):
    req = with_rules(
        payload, rule("nearby", party(*range(1, 9)), party(*range(105, 113)))
    )
    result = await plan(req)
    assert result.status == "feasible"
    old = {
        a.guestId: a.table for a in req.wedding.assignments if a.eventId == req.eventId
    }
    assert sum(a.table != old[a.guestId] for a in result.assignments) <= 16
    positions = {a.guestId: a.table for a in result.assignments}
    first, second = [
        {positions[g] for g in p} for p in req.wedding.seatRules["reception"][0].parties
    ]
    assert len(first) == len(second) == 1
    nodes = req.floors["amber"].nodes
    a, b = [nodes[f"r{next(iter(ts))}-0"] for ts in (first, second)]
    assert math.hypot(a.x - b.x, a.z - b.z) == pytest.approx(5.6)


async def test_verifier_rejects_violations_in_otherwise_legal_assignment(payload):
    result = await plan(Request.model_validate(payload))
    for invalid in [
        rule("apart", party(1), party(2)),
        rule("apart", party(1, 2), party(9, 17), metres=5.61),
        rule("together", party(1), party(9)),
        rule("caregiver", party(1), party(3)),
    ]:
        with pytest.raises(Rejected):
            verify(with_rules(payload, invalid), "amber", result.assignments)
    req = with_rules(
        payload,
        rule("apart", party(1), party(9), metres=5.6),
        rule("caregiver", party(1), party(8)),
        rule("nearby", party(1), party(120)),
        rule("stage", party(120)),
    )
    verify(req, "amber", result.assignments)


async def test_caregiver_wraparound_and_exclusion_with_a_lock(payload):
    w = payload["wedding"]
    w["guests"] = w["guests"][:3]
    lock = w["assignments"][0]
    lock.update(locked=True, hallId="amber", seatId="reception:amber:1:1")
    w["guests"][1]["excludedSeats"] = ["reception:amber:1:2"]
    caregiver = rule("caregiver", party(1), party(2))
    result = await plan(with_rules(payload, caregiver))
    assert result.status == "feasible"
    assert {a.guestId: a.seat for a in result.assignments}["guest-002"] == 8
    w["guests"][1]["excludedSeats"].append("reception:amber:1:8")
    blocked = await plan(with_rules(payload, caregiver))
    assert blocked.status == "blocked" and not blocked.assignments
    w["guests"][1]["rsvp"] = "declining"
    assert len((await plan(with_rules(payload, caregiver))).assignments) == 2


@pytest.mark.parametrize(
    "rules",
    [
        [rule("apart", party(1), party(9), metres=100)],
        [rule("together", party(*range(1, 10)))],
        [
            rule("together", party(1), party(3)),
            rule("caregiver", party(3), party(2)),
            rule("apart", party(1), party(2)),
        ],
    ],
)
async def test_impossible_rules_cannot_justify_a_higher_cap(payload, rules):
    payload["limit"] = 3000000
    result = await plan(with_rules(payload, *rules))
    assert result.status == "blocked"
    assert not result.assignments and result.suggestedLimit is None
    assert any("No legal seating plan" in w for w in result.warnings)


@pytest.mark.parametrize(
    "bad",
    [
        rule("together", ["unknown"]),
        rule("apart", party(1), party(9), metres=-1),
        rule("apart", party(1), party(9), metres=float("nan")),
        rule("caregiver", party(1, 2), party(9)),
        rule("stage", {"family": "Mehta"}),
        rule("unknown", party(1)),
        rule("caregiver", party(1), party(1)),
        rule("apart", party(1), party(2), metres=101),
        rule("together", party(1), party(9), explanation="private"),
    ],
)
def test_reject_unrecognized_or_malformed_wire_rules(payload, bad):
    with pytest.raises(ValidationError):
        with_rules(payload, bad)
