import pytest

from app import rules
from app.models import Action, SessionState, SuspectState


@pytest.fixture
def state(case):
    return SessionState(
        id="s1",
        case_id=case.id,
        evidence=case.starting_clues(),
        suspects={s.id: SuspectState() for s in case.suspects},
    )


def test_reveal_own_clue(case, state):
    out = rules.apply_action(case, state, "priya", Action(type="reveal_clue", clue_id="purple_fuzz"))
    assert out.new_clue == "purple_fuzz"
    assert "purple_fuzz" in state.evidence


def test_cannot_reveal_other_suspects_clue(case, state):
    out = rules.apply_action(case, state, "priya", Action(type="reveal_clue", clue_id="locked_door"))
    assert out.new_clue is None and out.rejected
    assert "locked_door" not in state.evidence


def test_unknown_clue_rejected(case, state):
    out = rules.apply_action(case, state, "dex", Action(type="reveal_clue", clue_id="made_up"))
    assert out.rejected and out.action.type == "none"


def test_clue_unlocks_once(case, state):
    rules.apply_action(case, state, "dex", Action(type="reveal_clue", clue_id="viral_post"))
    out = rules.apply_action(case, state, "tyler", Action(type="reveal_clue", clue_id="viral_post"))
    assert out.rejected
    assert state.evidence.count("viral_post") == 1


def test_mood_change(case, state):
    rules.apply_action(case, state, "dex", Action(type="mood_change", mood="annoyed"))
    assert state.suspects["dex"].mood == "annoyed"


def test_innocent_cannot_confess(case, state):
    out = rules.apply_action(case, state, "priya", Action(type="confess"))
    assert not out.confessed and out.rejected


def test_culprit_needs_key_cards_to_confess(case, state):
    out = rules.apply_action(case, state, "tyler", Action(type="confess"))
    assert not out.confessed
    assert out.action.type == "mood_change" and state.suspects["tyler"].mood == "panicking"


def test_culprit_confesses_with_two_key_cards(case, state):
    state.evidence += ["purple_fuzz", "locked_door"]
    rules.show_evidence(state, "tyler", "purple_fuzz")
    rules.show_evidence(state, "tyler", "locked_door")
    out = rules.apply_action(case, state, "tyler", Action(type="confess"))
    assert out.confessed and state.suspects["tyler"].confessed


def test_non_key_cards_do_not_count(case, state):
    state.evidence += ["viral_post", "purple_fuzz"]
    rules.show_evidence(state, "tyler", "viral_post")
    rules.show_evidence(state, "tyler", "gorbo_curls_reel")
    rules.show_evidence(state, "tyler", "purple_fuzz")
    assert rules.key_cards_shown(case, state, "tyler") == 1
    assert not rules.can_confess(case, state, "tyler")


def test_cannot_show_evidence_you_lack(state):
    with pytest.raises(ValueError):
        rules.show_evidence(state, "tyler", "locked_door")


def test_accuse_right_and_only_once(case, state):
    assert rules.accuse(case, state, "tyler") == "win"
    with pytest.raises(ValueError):
        rules.accuse(case, state, "dex")


def test_accuse_wrong(case, state):
    assert rules.accuse(case, state, "priya") == "accuse_priya"
    assert state.finished


def test_ranks(case):
    assert rules.rank_for(case, 12) == "Gorbo Whisperer"
    assert rules.rank_for(case, 25) == "Certified Snoop"
    assert rules.rank_for(case, 60) == "Lucky Guess"
