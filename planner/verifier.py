"""Independent checks on the unmodified snapshot. No solver state, agent report or I/O."""

import itertools
import math
import re
from collections import defaultdict
from datetime import timedelta

from contracts import Assignment, Floor, Request


class Rejected(ValueError):
    pass


def require(ok: bool):
    if not ok:
        raise Rejected("The proposed change failed verification")


def connected(floor: Floor, level: bool) -> set[str]:
    # Reachability only. Do not rely on the optimizer's shortest-path tree.
    links = defaultdict(set)
    for e in floor.edges:
        if (e.stairs and level) or e.distance <= 0:
            continue
        links[e.source].add(e.to)
        links[e.to].add(e.source)
    seen = set()
    todo = ["east", "west"]
    while todo:
        node = todo.pop()
        if node in seen:
            continue
        seen.add(node)
        todo.extend(links[node] - seen)
    return seen


def verify(req: Request, hall_id: str, seats: list[Assignment]) -> tuple[int, int]:
    w, e = req.wedding, req.event
    halls = {h.id: h for h in w.halls}
    require(hall_id in halls and (req.hallId is None or req.hallId == hall_id))
    h = halls[hall_id]
    require(h.available and (not req.indoor or h.indoor))
    if h.slots is not None:
        require(
            any(s.available and s.start <= e.start and e.end <= s.end for s in h.slots)
        )
        require(
            all(s.available or s.end <= e.start or s.start >= e.end for s in h.slots)
        )
    require(
        all(
            x.id == e.id or x.hallId != h.id or x.end <= e.start or x.start >= e.end
            for x in w.events
        )
    )
    delta = h.cost - halls[e.hallId].cost
    require(delta <= req.limit and 0 <= w.committed + delta <= w.budget)
    guests = {g.id: g for g in w.guests if g.rsvp == "attending" and e.id in g.eventIds}
    require(
        (bool(guests) or not e.seated)
        and len(guests) <= h.capacity
        and sum(g.stepFree for g in guests.values()) <= h.accessible
    )
    bookings = defaultdict(list)
    for g in w.guests:
        r = g.ride
        if not r or g.rsvp == "declining":
            continue
        if r.pickup and r.arrival:
            require(r.arrival <= r.pickup)
        arrival = r.pickup + timedelta(minutes=30) if r.pickup else r.arrival
        if arrival and g.id in guests:
            require(arrival <= e.start)
        if r.pickup and r.plate:
            bookings[re.sub(r"[\s-]", "", r.plate).upper()].append(r.pickup)
    for times in bookings.values():
        times.sort()
        require(
            all(b - a >= timedelta(minutes=30) for a, b in itertools.pairwise(times))
        )

    if not e.seated:
        guests = {}
    locks = {a.guestId: a for a in w.assignments if a.locked and a.eventId == e.id}
    require(locks.keys() <= guests.keys())
    require(len(seats) == len(guests) and len({a.seatId for a in seats}) == len(guests))
    require({a.guestId for a in seats} == guests.keys())
    if seats:
        require(hall_id in req.floors)
        routes = {flag: connected(req.floors[hall_id], flag) for flag in [False, True]}
        for a in seats:
            g = guests[a.guestId]
            require(
                a.revision == w.revision + 1 and a.eventId == e.id and a.hallId == h.id
            )
            require(
                a.seatId == f"{e.id}:{h.id}:{a.table}:{a.seat}"
                and a.seatId not in g.excludedSeats
            )
            rank = (a.table - 1) * 8 + a.seat
            require(
                1 <= a.seat <= 8
                and 1 <= a.table <= h.tables
                and 1 <= rank <= h.capacity
            )
            require(
                (not g.stepFree or rank <= h.accessible)
                and f"seat-{a.table}-{a.seat}" in routes[g.stepFree]
            )
            lock = locks.get(g.id)
            require(a.locked == bool(lock))
            if lock:
                require(
                    lock.hallId == a.hallId
                    and lock.seatId == a.seatId
                    and lock.table == a.table
                    and lock.seat == a.seat
                )
        # Check the original parties and physical floor independently of the
        # solver's domains, derived centres and table variables. The two side
        # approaches are opposite each other even at a partially filled table.
        positions = {a.guestId: a for a in seats}
        nodes = req.floors[hall_id].nodes

        def centre(table: int):
            east = nodes.get(f"r{table}-2")
            west = nodes.get(f"r{table}-6")
            if east is None or west is None:
                raise Rejected("Missing table geometry")
            return (east.x + west.x) / 2, (east.z + west.z) / 2

        for rule in w.seatRules.get(e.id, []):
            parties = [
                [positions[g] for g in group if g in positions]
                for group in rule.parties
            ]
            if rule.kind == "together":
                require(len({a.table for group in parties for a in group}) <= 1)
            elif rule.kind == "caregiver" and all(parties):
                (a,), (b,) = parties
                require(a.table == b.table and abs(a.seat - b.seat) in (1, 7))
            elif rule.kind == "apart":
                for left, right in itertools.combinations(parties, 2):
                    for a, b in itertools.product(left, right):
                        require(a.table != b.table)
                        if rule.metres:
                            require(
                                math.dist(centre(a.table), centre(b.table)) + 1e-9
                                >= rule.metres
                            )
    return delta, w.budget - w.committed - delta
