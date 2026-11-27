"""GameService: orchestrates one turn. Framework-free so it is easy to test."""

from __future__ import annotations

import logging
import secrets
from dataclasses import dataclass

from . import budget, guardrails, memory, prompts, rules
from .brain import CharacterBrain
from .case_loader import load_case
from .models import Case, ModelReply, SessionState, SuspectState, Turn
from .store import SessionStore

log = logging.getLogger(__name__)


class GameError(ValueError):
    """A player-facing error (bad request, finished game, etc.)."""


@dataclass
class ChatResult:
    suspect_id: str
    dialogue: str
    mood: str
    new_clue: str | None
    confessed: bool


class GameService:
    def __init__(self, brain: CharacterBrain, store: SessionStore) -> None:
        self.brain = brain
        self.store = store
        self._cases: dict[str, Case] = {}

    # ------------------------------------------------------------ helpers

    def case(self, case_id: str) -> Case:
        if case_id not in self._cases:
            self._cases[case_id] = load_case(case_id)
        return self._cases[case_id]

    def _session(self, session_id: str) -> tuple[Case, SessionState]:
        state = self.store.get(session_id)
        if state is None:
            raise GameError("That case file has gone cold. Start a new game.")
        return self.case(state.case_id), state

    # ------------------------------------------------------------ actions

    def new_session(self, case_id: str) -> SessionState:
        case = self.case(case_id)
        state = SessionState(
            id=secrets.token_urlsafe(16),
            case_id=case.id,
            evidence=case.starting_clues(),
            suspects={s.id: SuspectState() for s in case.suspects},
        )
        self.store.save(state)
        return state

    def chat(
        self, session_id: str, suspect_id: str, message: str, evidence_id: str | None = None
    ) -> ChatResult:
        case, state = self._session(session_id)
        if state.finished:
            raise GameError("This case is closed.")
        if suspect_id not in state.suspects:
            raise GameError("Nobody by that name is here.")

        if evidence_id:
            try:
                rules.show_evidence(state, suspect_id, evidence_id)
            except ValueError as exc:
                raise GameError(str(exc)) from exc
            clue = case.clue(evidence_id)
            message = message.strip() or "Explain THIS."
            message = f"[The player shows you evidence: {clue.name} - {clue.description}] {message}"
        message = guardrails.check_input(message)  # raises InputRejected
        budget.spend_message(case, state)  # raises BudgetExceeded

        suspect = case.suspect(suspect_id)
        suspect_state = state.suspects[suspect_id]
        result = self.brain.reply(
            system=prompts.system_prompt(case, suspect),
            context=prompts.dynamic_context(case, state, suspect_id),
            history=suspect_state.history[-memory.KEEP_TURNS * 2 :],
            message=message,
        )
        state.usage.add(result.usage)

        reply = result.reply
        if reply is None or not guardrails.output_is_safe(reply.dialogue):
            log.info("using deflection for %s (reply=%r)", suspect_id, reply)
            reply = ModelReply(dialogue=suspect.deflection)

        outcome = rules.apply_action(case, state, suspect_id, reply.action)
        if outcome.rejected:
            log.info("action from %s rejected: %s", suspect_id, outcome.rejected)

        suspect_state.history += [
            Turn(role="user", content=message),
            Turn(role="assistant", content=reply.dialogue),
        ]
        suspect_state.turns_since_summary += 1
        state.usage.add(memory.remember(self.brain, suspect, suspect_state))

        self.store.save(state)
        return ChatResult(
            suspect_id=suspect_id,
            dialogue=reply.dialogue,
            mood=suspect_state.mood,
            new_clue=outcome.new_clue,
            confessed=outcome.confessed,
        )

    def accuse(self, session_id: str, suspect_id: str) -> dict:
        case, state = self._session(session_id)
        try:
            ending_key = rules.accuse(case, state, suspect_id)
        except KeyError as exc:
            raise GameError("Nobody by that name is here.") from exc
        except ValueError as exc:
            raise GameError(str(exc)) from exc
        self.store.save(state)
        won = ending_key == "win"
        return {
            "won": won,
            "ending": case.endings.get(ending_key, "Gorbo remains missing."),
            "rank": rules.rank_for(case, state.messages_used) if won else None,
            "truth": case.truth,
            "messages_used": state.messages_used,
        }

    # ------------------------------------------------------------ views

    def public_view(self, session_id: str) -> dict:
        """Everything the browser may see. Never the culprit or truth while playing."""
        case, state = self._session(session_id)
        view = {
            "session_id": state.id,
            "case": {"id": case.id, "title": case.title, "intro": case.intro},
            "suspects": [
                {
                    "id": s.id,
                    "name": s.name,
                    "role": s.role,
                    "mood": state.suspects[s.id].mood,
                    "history": [t.model_dump() for t in state.suspects[s.id].history],
                }
                for s in case.suspects
            ],
            "evidence": [
                {"id": c, "name": case.clue(c).name, "description": case.clue(c).description}
                for c in state.evidence
            ],
            "messages_left": budget.messages_left(case, state),
            "message_budget": case.message_budget,
            "finished": state.finished,
        }
        if state.finished:
            view["accused"] = state.accused
            view["truth"] = case.truth
        return view

    def debug_usage(self, session_id: str) -> dict:
        _, state = self._session(session_id)
        return {
            **state.usage.model_dump(),
            "estimated_cost_usd": round(budget.estimate_cost_usd(state.usage), 5),
            "messages_used": state.messages_used,
        }
