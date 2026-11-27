"""Data models for case files, session state and model replies."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

Mood = Literal["calm", "annoyed", "panicking"]
ActionType = Literal["none", "reveal_clue", "mood_change", "refuse", "confess"]


# ---------------------------------------------------------------- case file


class TimelineEvent(BaseModel):
    time: str
    event: str
    witnesses: list[str] = []


class Suspect(BaseModel):
    id: str
    name: str
    role: str
    personality: str
    catchphrase: str
    knows: list[str]
    secret: str
    lies: list[str] = []
    tells: list[str] = []
    will_reveal: dict[str, str] = {}
    deflection: str
    confession_line: str | None = None


class Clue(BaseModel):
    id: str
    name: str
    source: list[str]
    description: str
    points_to: str
    key: bool = False

    @field_validator("source", mode="before")
    @classmethod
    def _source_as_list(cls, value: str | list[str]) -> list[str]:
        return [value] if isinstance(value, str) else value


class Confession(BaseModel):
    suspect: str
    min_cards: int
    requires_any: list[str]


class Rank(BaseModel):
    max_messages: int
    title: str


class Case(BaseModel):
    id: str
    title: str
    message_budget: int
    intro: str
    culprit: str
    truth: str
    timeline: list[TimelineEvent]
    suspects: list[Suspect]
    clues: list[Clue]
    confession: Confession
    endings: dict[str, str]
    ranks: list[Rank]

    def suspect(self, suspect_id: str) -> Suspect:
        for s in self.suspects:
            if s.id == suspect_id:
                return s
        raise KeyError(suspect_id)

    def clue(self, clue_id: str) -> Clue:
        for c in self.clues:
            if c.id == clue_id:
                return c
        raise KeyError(clue_id)

    def starting_clues(self) -> list[str]:
        return [c.id for c in self.clues if "start" in c.source]

    def clues_from(self, suspect_id: str) -> list[Clue]:
        return [c for c in self.clues if suspect_id in c.source]


# ---------------------------------------------------------------- model reply


class Action(BaseModel):
    type: ActionType = "none"
    clue_id: str | None = None
    mood: Mood | None = None


class ModelReply(BaseModel):
    dialogue: str
    action: Action = Field(default_factory=Action)


# ---------------------------------------------------------------- session


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class SuspectState(BaseModel):
    mood: Mood = "calm"
    history: list[Turn] = []
    memory: list[str] = []
    turns_since_summary: int = 0
    evidence_shown: list[str] = []
    confessed: bool = False


class Usage(BaseModel):
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0
    calls: int = 0

    def add(self, other: "Usage") -> None:
        self.input_tokens += other.input_tokens
        self.output_tokens += other.output_tokens
        self.cache_read_tokens += other.cache_read_tokens
        self.cache_write_tokens += other.cache_write_tokens
        self.calls += other.calls


class SessionState(BaseModel):
    id: str
    case_id: str
    messages_used: int = 0
    evidence: list[str] = []
    suspects: dict[str, SuspectState] = {}
    accused: str | None = None
    ending: str | None = None
    usage: Usage = Field(default_factory=Usage)

    @property
    def finished(self) -> bool:
        return self.ending is not None
