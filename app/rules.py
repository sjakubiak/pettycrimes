"""Game rules: the backend, not the model, decides what actually happens."""

from __future__ import annotations

from dataclasses import dataclass

from .models import Action, Case, SessionState

MOODS = ("calm", "annoyed", "panicking")


@dataclass
class Outcome:
    """What a validated action did to the game."""

    action: Action
    new_clue: str | None = None
    confessed: bool = False
    rejected: str | None = None  # why the model's action was changed, for logs


def key_cards_shown(case: Case, state: SessionState, suspect_id: str) -> int:
    shown = set(state.suspects[suspect_id].evidence_shown)
    return len(shown & set(case.confession.requires_any))


def can_confess(case: Case, state: SessionState, suspect_id: str) -> bool:
    return (
        suspect_id == case.confession.suspect
        and key_cards_shown(case, state, suspect_id) >= case.confession.min_cards
    )


def apply_action(case: Case, state: SessionState, suspect_id: str, action: Action) -> Outcome:
    """Validate the model's chosen action and apply it to the session state."""
    suspect_state = state.suspects[suspect_id]

    if action.type == "reveal_clue":
        clue_id = action.clue_id
        try:
            clue = case.clue(clue_id or "")
        except KeyError:
            return Outcome(Action(), rejected=f"unknown clue '{clue_id}'")
        if suspect_id not in clue.source:
            return Outcome(Action(), rejected=f"{suspect_id} is not a source of '{clue_id}'")
        if clue.id in state.evidence:
            return Outcome(Action(), rejected=f"'{clue_id}' already unlocked")
        state.evidence.append(clue.id)
        return Outcome(action, new_clue=clue.id)

    if action.type == "mood_change":
        mood = action.mood if action.mood in MOODS else "annoyed"
        suspect_state.mood = mood
        return Outcome(Action(type="mood_change", mood=mood))

    if action.type == "confess":
        if can_confess(case, state, suspect_id):
            suspect_state.confessed = True
            suspect_state.mood = "panicking"
            return Outcome(action, confessed=True)
        if suspect_id == case.confession.suspect:
            suspect_state.mood = "panicking"
            return Outcome(
                Action(type="mood_change", mood="panicking"),
                rejected="confession needs more key evidence",
            )
        return Outcome(Action(), rejected=f"{suspect_id} is not the culprit")

    if action.type == "refuse":
        return Outcome(action)

    return Outcome(Action())


def show_evidence(state: SessionState, suspect_id: str, clue_id: str) -> None:
    """Record that the player presented an evidence card to a suspect."""
    if clue_id not in state.evidence:
        raise ValueError("you don't have that evidence yet")
    shown = state.suspects[suspect_id].evidence_shown
    if clue_id not in shown:
        shown.append(clue_id)


def rank_for(case: Case, messages_used: int) -> str:
    for rank in sorted(case.ranks, key=lambda r: r.max_messages):
        if messages_used <= rank.max_messages:
            return rank.title
    return case.ranks[-1].title


def accuse(case: Case, state: SessionState, suspect_id: str) -> str:
    """Resolve the one accusation. Returns the ending key."""
    if state.accused is not None:
        raise ValueError("you already made your accusation")
    case.suspect(suspect_id)  # raises KeyError for unknown suspects
    state.accused = suspect_id
    state.ending = "win" if suspect_id == case.culprit else f"accuse_{suspect_id}"
    return state.ending
