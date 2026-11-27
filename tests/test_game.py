"""End-to-end game flow with a fake brain (no API calls)."""

import pytest

from app.budget import BudgetExceeded
from app.game import GameError
from app.guardrails import InputRejected


def test_prompt_never_leaks_culprit_or_other_suspects(game, brain, case):
    s = game.new_session("gorbo")
    game.chat(s.id, "priya", "Where were you at midnight?")
    system = brain.calls[0]["system"]
    assert case.truth not in system
    assert "culprit" not in system.lower()
    for fact in case.suspect("dex").knows:  # Dex's private knowledge
        assert fact not in system
    for fact in case.suspect("priya").knows:
        assert fact in system


def test_full_winning_playthrough(game, brain):
    s = game.new_session("gorbo")
    brain.say("Fine, his hoodie was COATED in purple fuzz.", type="reveal_clue", clue_id="purple_fuzz")
    r = game.chat(s.id, "priya", "What was Tyler wearing?")
    assert r.new_clue == "purple_fuzz"

    brain.say("His door was locked. It's never locked.", type="reveal_clue", clue_id="locked_door")
    assert game.chat(s.id, "dex", "Where was everyone at 1am?").new_clue == "locked_door"

    brain.say("That's lint from... the gym.", type="mood_change", mood="annoyed")
    game.chat(s.id, "tyler", "", evidence_id="purple_fuzz")
    brain.say("He's a good listener, okay?!", type="confess")
    r = game.chat(s.id, "tyler", "And your locked door?", evidence_id="locked_door")
    assert r.confessed

    result = game.accuse(s.id, "tyler")
    assert result["won"] and result["rank"] == "Gorbo Whisperer"
    view = game.public_view(s.id)
    assert view["finished"] and view["messages_left"] == 56


def test_evidence_message_is_described_to_suspect(game, brain):
    s = game.new_session("gorbo")
    game.chat(s.id, "tyler", "", evidence_id="gorbo_curls_reel")
    assert "Gorbo Curls Reel" in brain.calls[0]["message"]
    assert "Gorbo Curls Reel" in brain.calls[0]["context"]


def test_model_cannot_unlock_someone_elses_clue(game, brain):
    s = game.new_session("gorbo")
    brain.say("Dex heard whispering!", type="reveal_clue", clue_id="goodnight_gorbo")
    r = game.chat(s.id, "priya", "Spill.")
    assert r.new_clue is None
    assert "goodnight_gorbo" not in [e["id"] for e in game.public_view(s.id)["evidence"]]


def test_public_view_hides_truth_until_finished(game, case):
    s = game.new_session("gorbo")
    view = game.public_view(s.id)
    assert "truth" not in view and "culprit" not in str(view)
    game.accuse(s.id, "dex")
    assert game.public_view(s.id)["truth"] == case.truth


def test_unparseable_reply_uses_deflection(game, brain, case):
    s = game.new_session("gorbo")
    brain.queue.append(None)
    r = game.chat(s.id, "dex", "hi")
    assert r.dialogue == case.suspect("dex").deflection


def test_unsafe_output_replaced(game, brain, case):
    s = game.new_session("gorbo")
    brain.say("As an AI language model, I cannot.")
    assert game.chat(s.id, "priya", "hi").dialogue == case.suspect("priya").deflection


def test_bad_input_rejected_without_spending(game):
    s = game.new_session("gorbo")
    with pytest.raises(InputRejected):
        game.chat(s.id, "dex", "x" * 500)
    assert game.public_view(s.id)["messages_left"] == 60


def test_budget_enforced(game):
    s = game.new_session("gorbo")
    for _ in range(60):
        game.chat(s.id, "dex", "hey")
    with pytest.raises(BudgetExceeded):
        game.chat(s.id, "dex", "one more")
    assert game.accuse(s.id, "tyler")["won"]  # can still accuse


def test_memory_summarises_and_trims(game, brain):
    s = game.new_session("gorbo")
    for i in range(25):
        game.chat(s.id, "dex", f"question {i}")
    assert brain.summaries == 2
    assert len(brain.calls[-1]["history"]) <= 20


def test_closed_case_rejects_chat(game):
    s = game.new_session("gorbo")
    game.accuse(s.id, "priya")
    with pytest.raises(GameError):
        game.chat(s.id, "dex", "hello?")


def test_usage_tracked(game):
    s = game.new_session("gorbo")
    game.chat(s.id, "dex", "hey")
    usage = game.debug_usage(s.id)
    assert usage["calls"] == 1 and usage["estimated_cost_usd"] > 0
