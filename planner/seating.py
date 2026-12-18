"""Hall-local, non-mutating assignment. Read-only floor distances come from the logistics node."""

from collections import defaultdict
from dataclasses import dataclass
from time import monotonic
from typing import Literal

from ortools.graph.python import linear_sum_assignment
from ortools.sat.python import cp_model

from contracts import Assignment, Guest, Output

type Distances = dict[int, int]  # zero-based chair index -> centimetres


@dataclass(frozen=True)
class Layout:
    id: str
    capacity: int
    accessible: int
    ordinary: Distances
    step_free: Distances


class Solution(Output):
    hallId: str
    status: Literal["open", "empty", "feasible", "timeout", "infeasible"]
    assignments: list[Assignment]
    # Family splits, drafts, table changes, centimetres walked, missed seat preferences.
    score: tuple[int, int, int, int, int] = (0, 0, 0, 0, 0)


def table(index: int) -> int:
    return index // 8 + 1


def seat(index: int) -> int:
    return index % 8 + 1


def solve(
    event: str,
    revision: int,
    seated: bool,
    layout: Layout,
    guests: list[Guest],
    previous: list[Assignment],
    timeout: float = 3.0,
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
    matcher = linear_sum_assignment.SimpleLinearSumAssignment()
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
                and (pref.hallId, pref.table, pref.seat) != (hall, table(j), seat(j))
            )
            costs[i, j] = (draft, moved, routes[j], missed)
            affinity = original.table if original else table(i)
            hint_cost = (
                draft * 1000000
                + 100000 * int(affinity != table(j))
                + 10000 * missed
                + abs(j - i)
            )
            matcher.add_arc_with_cost(i, j, hint_cost)
        if not allowed:
            return failed
        domains[i] = allowed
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
    expressions = [[], [], [], []]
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
    draft, moved, walked, missed = map(sum, expressions)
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
    phases.append(walked * (n + 1) + missed)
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
        hallId=hall, status="feasible", assignments=assignments, score=score(choices)
    )
