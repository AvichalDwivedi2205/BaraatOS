"""Hall-local, non-mutating assignment. Read-only floor distances come from the logistics node."""

from collections import defaultdict
from dataclasses import dataclass, field
from itertools import combinations, product
from math import dist
from time import monotonic
from typing import Literal

from ortools.graph.python import linear_sum_assignment
from ortools.sat.python import cp_model

from contracts import Assignment, Guest, Output, SeatRule

type Distances = dict[int, int]  # zero-based chair index -> centimetres


@dataclass(frozen=True)
class Layout:
    id: str
    capacity: int
    accessible: int
    ordinary: Distances
    step_free: Distances
    centres: dict[int, tuple[float, float]] = field(default_factory=dict)


class Solution(Output):
    hallId: str
    status: Literal["open", "empty", "feasible", "timeout", "infeasible"]
    assignments: list[Assignment]
    reason: str = ""
    chairChanges: int = 0
    distancePenalty: int = 0
    # Family splits, drafts, table changes, centimetres walked, missed seat preferences.
    score: tuple[int, int, int, int, int] = (0, 0, 0, 0, 0)


def table(index: int) -> int:
    return index // 8 + 1


def seat(index: int) -> int:
    return index % 8 + 1


def assign_tables(
    layout: Layout,
    guests: list[Guest],
    old: dict[str, Assignment],
    domains: dict[int, list[int]],
    rules: list[SeatRule],
    deadline: float,
) -> int | Solution:
    """Narrow legal domains to a complete table plan before optimizing chairs.

    Every guest can occupy any chair at their chosen table except those with
    partial domains and caregiver pairs. Model those chairs explicitly. The
    table capacities then guarantee a matching for the remaining guests.
    """
    hall = layout.id
    indices = {g.id: i for i, g in enumerate(guests)}
    active = []
    neighbors = set()
    for rule in rules:
        parties = [[indices[g] for g in p if g in indices] for p in rule.parties]
        if rule.kind == "caregiver":
            if not all(parties):
                continue
            neighbors.update(p[0] for p in parties)
        if rule.kind in ("apart", "nearby") and sum(bool(p) for p in parties) < 2:
            continue
        if any(parties):
            active.append((rule, parties))
    if not active:
        return 0
    count = (layout.capacity + 7) // 8
    tables = range(1, count + 1)
    if (
        any(r.kind in ("stage", "nearby") or r.metres for r, _ in active)
        and len(layout.centres) != count
    ):
        return Solution(
            hallId=hall,
            status="infeasible",
            assignments=[],
            reason="Check the missing table coordinates on this floor.",
        )
    model = cp_model.CpModel()
    sizes = {t: min(8, layout.capacity - 8 * (t - 1)) for t in tables}
    selected, location, chair = {}, {}, {}
    occupancy, reserved, families = (
        defaultdict(list),
        defaultdict(list),
        defaultdict(list),
    )
    moved, missed, penalty = [], [], []
    for i, options in domains.items():
        if monotonic() >= deadline:
            return Solution(hallId=hall, status="timeout", assignments=[])
        guest = guests[i]
        original = old.get(guest.id)
        pref = guest.preference
        by_table = defaultdict(list)
        for j in options:
            by_table[table(j)].append(j)
        row, positions = {}, {}
        for t, chairs in by_table.items():
            used = model.new_bool_var("")
            row[t] = used
            occupancy[t].append(used)
            if guest.family:
                families[guest.family, t].append(used)
            if original:
                model.add_hint(used, int(t == original.table))
                if original.table != t:
                    moved.append(used)
            if pref and pref.hallId == hall and pref.table != t:
                missed.append(used)
            if i in neighbors or len(chairs) != sizes[t]:
                for j in chairs:
                    positions[j] = model.new_bool_var("")
                    reserved[j].append(positions[j])
                model.add(sum(positions[j] for j in chairs) == used)
        model.add_exactly_one(row.values())
        selected[i] = row
        location[i] = model.new_int_var(1, count, "")
        model.add(location[i] == sum(t * x for t, x in row.items()))
        if i in neighbors:
            chair[i] = model.new_int_var(1, 8, "")
            model.add(chair[i] == sum(seat(j) * x for j, x in positions.items()))
            if original:
                missed.append(
                    sum(x for j, x in positions.items() if seat(j) != original.seat)
                )
    for t, guests_here in occupancy.items():
        model.add(sum(guests_here) <= sizes[t])
    for xs in reserved.values():
        model.add_at_most_one(xs)
    shared = []
    for xs in families.values():
        used = model.new_bool_var("")
        model.add_max_equality(used, xs)
        shared.append(used)

    for rule, parties in active:
        ids = sorted({i for party in parties for i in party})
        if rule.kind == "together":
            for i in ids[1:]:
                model.add(location[i] == location[ids[0]])
        elif rule.kind == "caregiver":
            (a,), (b,) = parties
            model.add(location[a] == location[b])
            model.add_allowed_assignments(
                [chair[a], chair[b]],
                [
                    (u, v)
                    for u in range(1, 9)
                    for v in range(1, 9)
                    if abs(u - v) in (1, 7)
                ],
            )
        elif rule.kind == "apart":
            # A family can occupy multiple tables. Every occupied table on
            # one side must be far enough from every table on the other.
            used_by = []
            for party in parties:
                used = {}
                for t in tables:
                    xs = [selected[i][t] for i in party if t in selected[i]]
                    if xs:
                        used[t] = model.new_bool_var("")
                        model.add_max_equality(used[t], xs)
                used_by.append(used)
            for left, right in combinations(used_by, 2):
                for t, u in product(left, right):
                    if t == u or (
                        rule.metres
                        and dist(layout.centres[t], layout.centres[u]) + 1e-9
                        < rule.metres
                    ):
                        model.add(left[t] + right[u] <= 1)
        elif rule.kind == "stage":
            front = min(z for _, z in layout.centres.values())
            penalty.extend(
                round(100 * (layout.centres[t][1] - front)) * x
                for i in ids
                for t, x in selected[i].items()
            )
        elif rule.kind == "nearby":
            # Minimize the span of the parties on each floor axis. A
            # single bounding box also discourages splitting large families.
            for axis in (0, 1):
                coords = {t: round(100 * layout.centres[t][axis]) for t in tables}
                lo, hi = min(coords.values()), max(coords.values())
                first = model.new_int_var(lo, hi, "")
                last = model.new_int_var(lo, hi, "")
                for i in ids:
                    position = sum(coords[t] * x for t, x in selected[i].items())
                    model.add(first <= position)
                    model.add(last >= position)
                penalty.append(last - first)
    # Prefer the requested proximity, then minimize family splits, moves and
    # missed preferences. These are soft goals even with conflicting locks.
    scale = 2 * len(guests) + 1
    objective = (
        (sum(penalty) * scale + sum(shared)) * scale + sum(moved)
    ) * scale + sum(missed)
    model.minimize(objective)
    solver = cp_model.CpSolver()
    solver.parameters.num_search_workers = 1
    solver.parameters.random_seed = 0
    # First try to move established groups as units. Split a family at
    # explicit party boundaries so a new request for one member can move
    # them alone. Never report infeasibility based on this restricted model.
    units = defaultdict(list)
    for i, g in enumerate(guests):
        if g.family and g.id in old:
            roles = tuple(
                (r, p)
                for r, (_, parties) in enumerate(active)
                for p, members in enumerate(parties)
                if i in members
            )
            units[g.family, old[g.id].table, roles].append(i)
    verdict = cp_model.UNKNOWN
    if any(len(members) > 1 for members in units.values()):
        grouped = model.clone()
        for members in units.values():
            for i in members[1:]:
                grouped.add(location[i] == location[members[0]])
        solver.parameters.max_time_in_seconds = max(0.0, deadline - monotonic()) * 0.35
        solver.parameters.max_deterministic_time = 0.2
        verdict = solver.solve(grouped)
    if verdict not in (cp_model.FEASIBLE, cp_model.OPTIMAL):
        solver.parameters.max_time_in_seconds = max(0.0, deadline - monotonic()) * 0.8
        solver.parameters.max_deterministic_time = 0.6
        verdict = solver.solve(model)
    if verdict == cp_model.INFEASIBLE:
        return Solution(
            hallId=hall,
            status="infeasible",
            assignments=[],
            reason="No legal seating plan. Review together groups, separation distances, caregiver pairs and locks.",
        )
    if verdict == cp_model.UNKNOWN:
        return Solution(hallId=hall, status="timeout", assignments=[])
    if verdict not in (cp_model.FEASIBLE, cp_model.OPTIMAL):
        raise ValueError("Invalid table model")
    for i, options in domains.items():
        t = solver.value(location[i])
        domains[i] = [
            j
            for j in options
            if table(j) == t
            and (i not in neighbors or seat(j) == solver.value(chair[i]))
        ]
    return solver.value(sum(penalty))


def solve(
    event: str,
    revision: int,
    seated: bool,
    layout: Layout,
    guests: list[Guest],
    previous: list[Assignment],
    timeout: float = 3.0,
    rules: list[SeatRule] | None = None,
) -> Solution:
    deadline = monotonic() + timeout
    hall = layout.id
    old = {a.guestId: a for a in previous}
    locked = {a.guestId: a.seatId for a in previous if a.locked}
    failed = Solution(hallId=hall, status="infeasible", assignments=[])
    expired = Solution(hallId=hall, status="timeout", assignments=[])
    if locked.keys() - {g.id for g in guests} or (not seated and locked):
        return failed
    if not guests or not seated:
        return Solution(
            hallId=hall, status="open" if not seated else "empty", assignments=[]
        )
    if timeout <= 0:
        return expired

    # A weighted bipartite matching supplies a complete, legal CP-SAT hint. It never
    # releases a lock or guesses at missing edges, even if only one route is missing.
    access_groups = {g.family for g in guests if g.stepFree and g.family}
    guests = sorted(
        guests,
        key=lambda g: (not (g.stepFree or g.family in access_groups), g.family, g.id),
    )
    n = len(guests)
    domains = {}
    costs = {}
    hint_costs = {}
    for i, guest in enumerate(guests):
        routes = layout.step_free if guest.stepFree else layout.ordinary
        original = old.get(guest.id)
        pref = guest.preference
        allowed = []
        for j in range(layout.accessible if guest.stepFree else layout.capacity):
            key = f"{event}:{hall}:{table(j)}:{seat(j)}"
            if (
                j not in routes
                or key in guest.excludedSeats
                or locked.get(guest.id, key) != key
            ):
                continue
            allowed.append(j)
            draft = int(guest.warm and seat(j) in (1, 8))
            moved = int(original is not None and table(j) != original.table)
            missed = int(
                pref is not None
                and pref.hallId == hall
                and (pref.hallId, pref.table, pref.seat) != (hall, table(j), seat(j))
            )
            changed = int(original is not None and original.seat != seat(j))
            costs[i, j] = (draft, moved, routes[j], missed, changed)
            # A new arrival has no previous table. A tie with an existing
            # guest here can displace them before the bounded CP-SAT run.
            affinity = original.table if original else table(i)
            hint_costs[i, j] = (
                draft * 10000000
                + (1000000 if original else 500) * int(affinity != table(j))
                + 100000 * missed
                + 1000 * changed
                + abs(j - i)
            )
        if not allowed:
            return failed
        domains[i] = allowed
    distance_penalty = 0
    if rules:
        result = assign_tables(layout, guests, old, domains, rules, deadline)
        if isinstance(result, Solution):
            return result
        distance_penalty = result
    matcher = linear_sum_assignment.SimpleLinearSumAssignment()
    for i, options in domains.items():
        for j in options:
            matcher.add_arc_with_cost(i, j, hint_costs[i, j])
    # This matcher requires a square graph, so unused chairs go to anonymous padding.
    for i in range(n, layout.capacity):
        for j in range(layout.capacity):
            matcher.add_arc_with_cost(i, j, 0)
    status = matcher.solve()
    if status == matcher.INFEASIBLE:
        return failed
    if status != matcher.OPTIMAL:
        raise ValueError("Matching failed")
    hint = {i: matcher.right_mate(i) for i in domains}

    def score(choices):
        families = defaultdict(set)
        for i, j in choices.items():
            if family := guests[i].family:
                families[family].add(table(j))
        splits = sum(len(tables) - 1 for tables in families.values())
        return (
            splits,
            *(sum(costs[i, j][k] for i, j in choices.items()) for k in range(4)),
        )

    # Zero is a lower bound for the first three criteria. If a witness attains it,
    # dropping all pairs with a draft or a changed table preserves every optimum.
    zero = score(hint)[:3] == (0, 0, 0)
    model = cp_model.CpModel()
    variables = {}
    occupied = defaultdict(list)
    groups = defaultdict(list)
    family_tables = defaultdict(set)
    expressions = [[], [], [], [], []]
    for i, options in domains.items():
        row = []
        for j in options:
            penalties = costs[i, j]
            if zero and (penalties[0] or penalties[1]):
                continue
            x = model.new_bool_var(f"g{i}s{j}")
            variables[i, j] = x
            occupied[j].append(x)
            row.append(x)
            if family := guests[i].family:
                groups[family, table(j)].append(x)
                family_tables[family].add(table(j))
            for k, penalty in enumerate(penalties):
                if penalty:
                    expressions[k].append(penalty * x)
        model.add_exactly_one(row)
    for values in occupied.values():
        model.add_at_most_one(values)
    shared = {}
    for family, tables in family_tables.items():
        if len(tables) < 2:
            continue
        used = []
        for t in sorted(tables):
            x = model.new_bool_var("")
            members = groups[family, t]
            model.add(sum(members) <= 8 * x)
            model.add(sum(members) >= x)
            used.append(x)
            shared[family, t] = x
        if zero:
            model.add_exactly_one(used)
    draft, moved, walked, missed, changed = map(sum, expressions)
    # With no spare chair every chair is occupied. Its shortest route is a
    # constant, so only mobility-dependent differences need optimization.
    if len(occupied) == n:
        walked = sum(
            (costs[i, j][2] - layout.ordinary[j]) * x
            for (i, j), x in variables.items()
            if costs[i, j][2] != layout.ordinary[j]
        )
    # Separate objectives keep coefficients small. The second phase runs only when
    # the first is certified, and respects every higher-priority decision.
    phases = []
    if not zero:
        phases.append(sum(shared.values()) * (n + 1) ** 2 + draft * (n + 1) + moved)
    # A requested seat can justify a swap. Otherwise keep seat numbers
    # stable, including when the hall changes or a late attendee is added.
    phases.append(missed * (n + 1) + changed)
    if not isinstance(walked, int):
        phases.append(walked)
    solver = cp_model.CpSolver()
    solver.parameters.num_search_workers = 1
    solver.parameters.random_seed = 0
    solver.parameters.max_deterministic_time = 1.5
    if len(variables) > 6000:
        # Preserve the valid incumbent on wide domains inside the per-hall budget.
        solver.parameters.cp_model_presolve = False
        solver.parameters.linearization_level = 0
    choices = None
    for objective in phases:
        budget = deadline - monotonic()
        if budget <= 0:
            break
        solver.parameters.max_time_in_seconds = budget
        model.clear_hints()
        for (i, j), x in variables.items():
            model.add_hint(x, int(hint[i] == j))
        seen = {(guests[i].family, table(j)) for i, j in hint.items()}
        for key, x in shared.items():
            model.add_hint(x, int(key in seen))
        model.minimize(objective)
        verdict = solver.solve(model)
        if verdict == cp_model.UNKNOWN:
            break
        if verdict not in (cp_model.FEASIBLE, cp_model.OPTIMAL):
            raise ValueError("CP-SAT rejected the feasible hint")
        choices = {i: j for (i, j), x in variables.items() if solver.value(x)}
        if verdict != cp_model.OPTIMAL:
            break
        model.add(objective == solver.value(objective))
        hint = choices
    if choices is None:
        return expired
    assignments = [
        Assignment(
            guestId=guests[i].id,
            eventId=event,
            hallId=hall,
            table=table(j),
            seat=seat(j),
            seatId=f"{event}:{hall}:{table(j)}:{seat(j)}",
            locked=guests[i].id in locked,
            revision=revision + 1,
        )
        for i, j in sorted(choices.items())
    ]
    return Solution(
        hallId=hall,
        status="feasible",
        assignments=assignments,
        score=score(choices),
        chairChanges=sum(costs[i, j][4] for i, j in choices.items()),
        distancePenalty=distance_penalty,
    )
