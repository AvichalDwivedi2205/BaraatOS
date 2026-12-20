"""Boundary types. Parse only the facts needed for the proposal, never guest contact details."""

from typing import Annotated, Literal, Self

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

ID = Annotated[str, Field(min_length=1, max_length=160, pattern=r"^[^:\s]+$")]
Amount = Annotated[int, Field(ge=0, le=10**12)]
Positive = Annotated[int, Field(ge=1)]
Instant = Annotated[AwareDatetime, Field(strict=False)]


class Facts(BaseModel):
    model_config = ConfigDict(frozen=True, strict=True, allow_inf_nan=False)


class Interval(Facts):
    start: Instant
    end: Instant

    @model_validator(mode="after")
    def valid_window(self) -> Self:
        if self.end <= self.start:
            raise ValueError("Invalid time interval")
        return self


class Event(Interval):
    id: ID
    hallId: ID
    seated: bool


class Slot(Interval):
    available: bool


class Hall(Facts):
    id: ID
    indoor: bool
    available: bool
    capacity: Positive
    cost: Amount
    accessible: Annotated[int, Field(ge=0)]
    tables: Annotated[int, Field(ge=1, le=64)]
    slots: list[Slot] | None = None

    @model_validator(mode="after")
    def verify_layout(self) -> Self:
        if not self.accessible <= self.capacity <= 8 * self.tables:
            raise ValueError("Invalid hall capacity")
        return self


class Ride(Facts):
    arrival: Instant | None = None
    pickup: Instant | None = None
    plate: str | None = None


class Preference(Facts):
    hallId: ID
    table: Positive
    seat: Annotated[int, Field(ge=1, le=8)]


class Guest(Facts):
    id: ID
    rsvp: Literal["attending", "declining", "unsure", "pending"]
    eventIds: list[ID]
    stepFree: bool
    warm: bool = False
    family: str = ""
    ride: Ride | None = None
    preference: Preference | None = None
    excludedSeats: list[str] = []


class Assignment(Preference):
    guestId: ID
    eventId: ID
    seatId: str
    locked: bool
    revision: int


class SeatRule(Facts):
    """Each party is a list of opaque guest IDs. Family labels stay on site."""

    model_config = ConfigDict(extra="forbid")
    kind: Literal["apart", "together", "caregiver", "nearby", "stage"]
    parties: Annotated[list[list[ID]], Field(min_length=1, max_length=16)]
    metres: Annotated[float, Field(ge=0, le=100)] | None = None

    @model_validator(mode="after")
    def check_parties(self) -> Self:
        if self.metres is not None and self.kind != "apart":
            raise ValueError("Only separation rules take a minimum distance")
        if self.kind in ("apart", "nearby") and len(self.parties) < 2:
            raise ValueError("Choose at least two parties")
        if self.kind == "caregiver" and (
            len(self.parties) != 2 or any(len(p) > 1 for p in self.parties)
        ):
            raise ValueError("Choose two individuals for caregiver seating")
        members = [member for party in self.parties for member in party]
        if len(set(members)) != len(members):
            raise ValueError("Duplicate member in a seating rule")
        return self


class Wedding(Facts):
    id: ID
    revision: Annotated[int, Field(ge=0)]
    budget: Amount
    committed: Amount
    events: list[Event]
    halls: list[Hall]
    guests: list[Guest]
    assignments: list[Assignment]
    seatRules: dict[ID, Annotated[list[SeatRule], Field(max_length=32)]] = {}


class Point(Facts):
    x: float
    z: float


class Edge(Facts):
    source: ID = Field(alias="from")
    to: ID
    distance: Annotated[float, Field(gt=0)]
    stairs: bool = False


class Floor(Facts):
    nodes: dict[ID, Point]
    edges: list[Edge]

    @model_validator(mode="after")
    def valid_edges(self) -> Self:
        if any(
            e.source not in self.nodes or e.to not in self.nodes for e in self.edges
        ):
            raise ValueError("Invalid edge")
        return self


class Request(Facts):
    wedding: Wedding
    eventId: ID
    indoor: bool
    limit: Amount
    floors: dict[ID, Floor]
    hallId: ID | None = None
    guided: bool = False

    @model_validator(mode="after")
    def validate_ids(self) -> Self:
        w = self.wedding
        for rows in (w.halls, w.events, w.guests):
            if len({r.id for r in rows}) != len(rows):
                raise ValueError("Duplicate record")
        if self.eventId not in {e.id for e in w.events}:
            raise ValueError("Unknown event")
        if w.seatRules.keys() - {e.id for e in w.events}:
            raise ValueError("Unknown seating event")
        guests = {g.id for g in w.guests}
        for rules in w.seatRules.values():
            for rule in rules:
                if any(set(party) - guests for party in rule.parties):
                    raise ValueError("Unknown seating party member")
        halls = {h.id for h in w.halls}
        if any(e.hallId not in halls for e in w.events) or (
            self.hallId and self.hallId not in halls
        ):
            raise ValueError("Unknown hall")
        assigned = [a for a in w.assignments if a.eventId == self.eventId]
        if len({a.guestId for a in assigned}) != len(assigned):
            raise ValueError("Duplicate assignment")
        return self

    @property
    def event(self) -> Event:
        return next(e for e in self.wedding.events if e.id == self.eventId)

    @property
    def attendees(self) -> list[Guest]:
        return sorted(
            (
                g
                for g in self.wedding.guests
                if g.rsvp == "attending" and self.eventId in g.eventIds
            ),
            key=lambda g: g.id,
        )


class Output(Facts):
    model_config = ConfigDict(extra="forbid")


class Scope(Output):
    runId: ID
    weddingId: ID
    eventId: ID
    revision: int


class Report(Output):
    agent: Literal["venue", "logistics", "seating"]
    scope: Scope
    evidenceIds: Annotated[list[str], Field(min_length=1)]
    changes: list[str]
    warnings: list[str]
    unknowns: list[str]


class Result(Output):
    hallId: ID | None
    assignments: list[Assignment]
    evidence: list[str]
    warnings: list[str]
    mode: str
    status: Literal["feasible", "blocked", "timeout"]
    reports: list[Report]
    revision: int
    cost: int | None
    remaining: int | None
    suggestedLimit: int | None = None
