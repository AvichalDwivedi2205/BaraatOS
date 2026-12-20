"""Real Strands graph. Sensitive inputs never travel through prompts, callbacks or model traces."""

import asyncio
import re
from collections import defaultdict
from collections.abc import Awaitable, Callable
from datetime import timedelta
from functools import partial
from heapq import heappop, heappush
from importlib.metadata import version
from secrets import token_hex
from time import monotonic

from strands.multiagent import GraphBuilder
from strands.multiagent.base import MultiAgentBase, MultiAgentResult, Status

import vertex
from contracts import (
    Assignment,
    Event,
    Floor,
    Guest,
    Hall,
    Report,
    Request,
    Result,
    Ride,
    Scope,
    SeatRule,
)
from seating import Layout, Solution, solve
from verifier import verify

SDK = version("strands-agents")
ORTOOLS = version("ortools")


class PlanError(Exception):
    pass


def report(
    scope: Scope,
    name: str,
    changes: list[str],
    warnings: list[str],
    unknowns: list[str],
) -> Report:
    return Report(
        agent=name,
        scope=scope,
        evidenceIds=[f"{scope.runId}/{name}"],
        changes=changes,
        warnings=warnings,
        unknowns=unknowns,
    )


class Inventory(Report):
    eligible: list[str]
    adjusted: dict[str, int]


def check_inventory(
    halls: list[Hall],
    events: list[Event],
    event: Event,
    count: int,
    step_free: int,
    indoor: bool,
    limit: int,
    budget: int,
    committed: int,
):
    current = next(h.cost for h in halls if h.id == event.hallId)
    eligible, adjusted, rows, warnings = [], {}, [], []
    for i, h in enumerate(halls):
        free = h.available and not any(
            other.id != event.id
            and other.hallId == h.id
            and other.start < event.end
            and event.start < other.end
            for other in events
        )
        if h.slots is not None:
            free = free and any(
                s.available and s.start <= event.start and s.end >= event.end
                for s in h.slots
            )
            free = free and not any(
                not s.available and s.start < event.end and event.start < s.end
                for s in h.slots
            )
        delta = h.cost - current
        balance = committed + delta
        fields = [
            i,
            int(free),
            int(not indoor or h.indoor),
            h.capacity - count,
            h.accessible - step_free,
            limit - delta,
            budget - balance,
            balance,
        ]
        rows.append(fields)
        reasons = [
            reason
            for skip, reason in [
                (not free, "slot unavailable"),
                (not fields[2], "outdoors"),
                (fields[3] < 0, f"{-fields[3]} places short"),
                (fields[4] < 0, "insufficient accessible places"),
                (fields[5] < 0, "over change limit"),
                (fields[6] < 0, "over wedding budget"),
                (fields[7] < 0, "invalid quote"),
            ]
            if skip
        ]
        if not reasons:
            eligible.append(i)
        else:
            warnings.append(h.id + " · " + ", ".join(reasons))
            if reasons == ["over change limit"]:
                adjusted[h.id] = delta
    return eligible, adjusted, rows, warnings


async def venue(scope: Scope, halls: list[Hall], *facts, live: bool):
    eligible, adjusted, rows, warnings = await asyncio.to_thread(
        check_inventory, halls, *facts
    )
    checks = [
        f"{len(eligible)} of {len(halls)} pass availability, indoor, capacity, access and price checks"
    ]
    if live:
        checks.append(await asyncio.wait_for(vertex.check(rows, eligible), timeout=10))
    return Inventory(
        **report(scope, "venue", checks, warnings, []).model_dump(),
        eligible=[halls[i].id for i in eligible],
        adjusted=adjusted,
    )


def distances(floor: Floor, capacity: int, level: bool):
    graph = defaultdict(list)
    for edge in floor.edges:
        if (level and edge.stairs) or edge.distance <= 0:
            continue
        graph[edge.source].append((edge.to, edge.distance))
        graph[edge.to].append((edge.source, edge.distance))
    best = {"west": 0.0, "east": 0.0}
    heap = [(0.0, "east"), (0.0, "west")]
    while heap:
        distance, u = heappop(heap)
        if distance > best[u]:
            continue
        for v, length in graph[u]:
            d = distance + length
            if d < best.get(v, float("inf")):
                best[v] = d
                heappush(heap, (d, v))
    return {
        n: round(best[key] * 100)
        for n in range(capacity)
        if (key := f"seat-{n // 8 + 1}-{n % 8 + 1}") in best
    }


class Travel(Report):
    layouts: dict[str, Layout]
    conflict: bool


def logistics(
    scope: Scope,
    rides: list[tuple[Ride, bool]],
    event: Event,
    floors: dict[str, Floor],
    capacities: dict[str, tuple[int, int]],
    count: int,
    step_free: int,
):
    vehicles = defaultdict(list)
    warnings, unknowns = [], []
    for ride, attending in rides:
        if ride.pickup and ride.arrival and ride.pickup < ride.arrival:
            warnings.append("A pickup precedes arrival.")
        at_venue = ride.pickup + timedelta(minutes=30) if ride.pickup else ride.arrival
        if at_venue and attending and at_venue > event.start:
            warnings.append("A guest cannot reach the event in time.")
        if ride.pickup and ride.plate:
            vehicle = re.sub(r"[-\s]", "", ride.plate.upper())
            if any(
                abs(ride.pickup - other) < timedelta(minutes=30)
                for other in vehicles[vehicle]
            ):
                warnings.append("A cab has overlapping pickups.")
            vehicles[vehicle].append(ride.pickup)
    conflict = bool(warnings)
    layouts = {}
    for hall, (capacity, access) in capacities.items():
        if not event.seated:
            layouts[hall] = Layout(hall, capacity, access, {}, {})
            continue
        if hall not in floors:
            unknowns.append(f"{hall} · missing floor")
            continue
        standard = distances(floors[hall], capacity, False)
        level = distances(floors[hall], access, True)
        if len(standard) < count or len(level) < step_free:
            warnings.append(f"{hall} · insufficient reachable chairs")
            continue
        # Opposite north and south ring nodes are present even when the
        # capacity cuts off some of the eight chairs at the last table.
        nodes = floors[hall].nodes
        centres = {}
        for t in range(1, (capacity + 7) // 8 + 1):
            north, south = nodes.get(f"r{t}-0"), nodes.get(f"r{t}-4")
            if north and south:
                centres[t] = ((north.x + south.x) / 2, (north.z + south.z) / 2)
        layouts[hall] = Layout(hall, capacity, access, standard, level, centres)
    info = [
        f"{len(rides)} travel records · {len(layouts)} usable floors · {step_free} step-free requests"
    ]
    return Travel(
        **report(scope, "logistics", info, warnings, unknowns).model_dump(),
        layouts=layouts,
        conflict=conflict,
    )


class Placements(Report):
    plans: list[Solution]


def seating(
    scope: Scope,
    seated: bool,
    guests: list[Guest],
    previous: list[Assignment],
    venues: Inventory,
    routes: Travel,
    requested: str | None,
    rules: list[SeatRule],
):
    warnings, unknowns, evidence, plans = [], [], [], []
    if seated and not guests:
        warnings.append("Add a confirmed attendee before assigning chairs.")
    elif routes.conflict:
        warnings.append("Resolve pickup or arrival conflicts first.")
    else:
        # A speculative higher limit is only evaluated as a separate feasibility
        # check. The returned proposal can never contain those seats or that cost.
        adjustments = sorted(venues.adjusted, key=lambda h: (venues.adjusted[h], h))
        deadline = monotonic() + 7
        for hall in sorted(venues.eligible) + adjustments:
            if (requested and hall != requested) or hall not in routes.layouts:
                continue
            if plans and hall in adjustments:
                break
            if any(a.locked and a.hallId != hall for a in previous):
                warnings.append(f"{hall} · release physical seat locks before a move")
                continue
            plan = solve(
                scope.eventId,
                scope.revision,
                seated,
                routes.layouts[hall],
                guests,
                previous,
                timeout=min(3, deadline - monotonic()),
                rules=rules,
            )
            evidence.append(
                f"{hall} · {plan.status} · {len(plan.assignments)} assignments"
            )
            if plan.status == "timeout":
                unknowns.append(
                    f"{hall} · solver timed out. Retry or review the seating groups."
                )
            elif plan.status == "infeasible":
                warnings.append(f"{hall} · {plan.reason or 'no legal assignment'}")
            else:
                plans.append(plan)
    return Placements(
        **report(scope, "seating", evidence, warnings, unknowns).model_dump(),
        plans=plans,
    )


class Node(MultiAgentBase):
    def __init__(
        self,
        scope: Scope,
        name: str,
        schema: type[Report],
        job: Callable[[], Awaitable[Report]],
        outputs: dict[str, Report],
        timing: dict[str, float],
    ):
        self.scope, self.name, self.schema, self.job = scope, name, schema, job
        self.outputs, self.timing = outputs, timing

    async def invoke_async(self, task, invocation_state=None, **kwargs):
        start = monotonic()
        try:
            result = self.schema.model_validate_json(
                (await self.job()).model_dump_json()
            )
            if (
                result.scope != self.scope
                or result.agent != self.name
                or result.evidenceIds != [f"{self.scope.runId}/{self.name}"]
                or self.name in self.outputs
            ):
                raise PlanError()
            self.outputs[self.name] = result
            self.timing[self.name] = (monotonic() - start) * 1000
            return MultiAgentResult(status=Status.COMPLETED)
        except Exception:  # noqa: BLE001
            # Do not propagate provider, validation or database exceptions to a trace:
            # they may contain caller input or account information.
            return MultiAgentResult(status=Status.FAILED)


async def plan(req: Request, live: bool = False) -> Result:
    w, e, attendees = req.wedding, req.event, req.attendees
    scope = Scope(runId=token_hex(6), weddingId=w.id, eventId=e.id, revision=w.revision)
    use_model = live and not req.guided
    count, step_free = len(attendees), sum(g.stepFree for g in attendees)
    seats = [g.model_copy(update={"ride": None, "eventIds": [e.id]}) for g in attendees]
    previous = [a for a in w.assignments if a.eventId == e.id]
    rides = [
        (g.ride, g.rsvp == "attending" and e.id in g.eventIds)
        for g in w.guests
        if g.ride and g.rsvp != "declining"
    ]
    capacities = {h.id: (h.capacity, h.accessible) for h in w.halls}
    outputs, timing = {}, {}
    builder = GraphBuilder()
    builder.set_graph_id("baraatos")
    builder.set_execution_timeout(19)
    builder.set_max_node_executions(3)

    def ready(state):
        return all(
            name in outputs and outputs[name].scope == scope
            for name in ("venue", "logistics")
        )

    async def allocate():
        if not ready(None):
            raise PlanError()
        return await asyncio.to_thread(
            seating,
            scope,
            e.seated,
            seats,
            previous,
            outputs["venue"],
            outputs["logistics"],
            req.hallId,
            w.seatRules.get(e.id, []),
        )

    tasks = [
        (
            "venue",
            Inventory,
            partial(
                venue,
                scope,
                w.halls,
                w.events,
                e,
                count,
                step_free,
                req.indoor,
                req.limit,
                w.budget,
                w.committed,
                live=use_model,
            ),
        ),
        (
            "logistics",
            Travel,
            partial(
                asyncio.to_thread,
                logistics,
                scope,
                rides,
                e,
                req.floors,
                capacities,
                count,
                step_free,
            ),
        ),
        ("seating", Placements, allocate),
    ]
    for name, schema, job in tasks:
        builder.add_node(Node(scope, name, schema, job, outputs, timing), name)
    for name in ("venue", "logistics"):
        builder.set_entry_point(name)
        builder.add_edge(name, "seating", condition=ready)
    result = await asyncio.wait_for(
        builder.build().invoke_async(scope.runId), timeout=20
    )
    if result.status != Status.COMPLETED or not ready(None) or "seating" not in outputs:
        raise PlanError("Incomplete planning run")

    reports, evidence, warnings = [], [], []
    evidence.append(
        f"AWS Strands Agents {SDK} · local · run {scope.runId} · revision {scope.revision}"
    )
    for name, _, _ in tasks:
        node = outputs[name]
        reports.append(
            Report.model_validate(node.model_dump(include=set(Report.model_fields)))
        )
        evidence.append(
            f"{name.title()} · {timing[name]:.1f} ms · "
            + (" · ".join(node.changes) or "No candidates")
        )
        warnings.extend(node.warnings + node.unknowns)

    mode = (
        f"Strands · Vertex AI {vertex.MODEL}"
        if use_model
        else "Demo planner · AWS Strands"
    )
    selected, recommendation = [], None
    if outputs["seating"].plans and e.seated:
        evidence.append(
            f"OR-Tools {ORTOOLS} · assignment matching + CP-SAT · one worker"
        )
    for solution in outputs["seating"].plans:
        hall = solution.hallId
        if hall in outputs["venue"].adjusted:
            cap = outputs["venue"].adjusted[hall]
            delta, _ = verify(
                req.model_copy(update={"limit": cap}), hall, solution.assignments
            )
            if cap <= req.limit or delta != cap:
                raise PlanError()
            recommendation = cap
            evidence.append(
                f"Separate check · {hall} feasible at ₹{cap / 100:,.2f} · approval blocked at current limit"
            )
            continue
        delta, remaining = verify(req, hall, solution.assignments)
        splits, drafts, changed, walked, missed = solution.score
        score = (
            solution.distancePenalty,
            splits,
            drafts,
            changed,
            missed,
            solution.chairChanges,
            walked,
            delta,
            hall,
        )
        selected.append((score, solution, delta, remaining))
    shared = {
        "revision": w.revision,
        "evidence": evidence,
        "warnings": warnings,
        "reports": reports,
        "mode": mode,
    }
    if not selected:
        status = "timeout" if outputs["seating"].unknowns else "blocked"
        return Result(
            **shared,
            status=status,
            hallId=None,
            assignments=[],
            cost=None,
            remaining=None,
            suggestedLimit=recommendation,
        )
    _, best, cost, remaining = min(selected, key=lambda item: item[0])
    splits, drafts, changes, walk, missed = best.score
    evidence.append(
        f"Verifier · {len(best.assignments)} distinct seats · {step_free} step-free requests · slots, locks and budgets checked"
    )
    if best.assignments:
        evidence.append(
            f"{splits} family splits · {drafts} drafts · {changes} table changes · {best.chairChanges} seat number changes · {walk / 100:.1f} m combined · {missed} unmet seat preferences"
        )
        if w.seatRules.get(e.id):
            evidence.append(
                "Seating rules checked against attending guests and floor geometry"
            )
    return Result(
        **shared,
        status="feasible",
        hallId=best.hallId,
        assignments=best.assignments,
        cost=cost,
        remaining=remaining,
    )
