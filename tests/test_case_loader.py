import pytest

from app.case_loader import CaseError, list_cases, load_case, validate


def test_gorbo_loads(case):
    assert case.culprit == "tyler"
    assert {s.id for s in case.suspects} == {"tyler", "priya", "dex"}
    assert case.starting_clues() == ["gorbo_curls_reel"]


def test_list_cases_includes_gorbo():
    assert "gorbo" in list_cases()


def test_missing_case_raises():
    with pytest.raises(CaseError):
        load_case("does_not_exist")


def test_unknown_culprit_rejected(case):
    bad = case.model_copy(update={"culprit": "mia"})
    with pytest.raises(CaseError):
        validate(bad)


def test_confession_clue_must_exist(case):
    conf = case.confession.model_copy(update={"requires_any": ["nope"], "min_cards": 1})
    with pytest.raises(CaseError):
        validate(case.model_copy(update={"confession": conf}))


def test_will_reveal_must_match_clue_source(case):
    priya = case.suspect("priya")
    bad_priya = priya.model_copy(update={"will_reveal": {"locked_door": "anytime"}})
    suspects = [bad_priya if s.id == "priya" else s for s in case.suspects]
    with pytest.raises(CaseError):
        validate(case.model_copy(update={"suspects": suspects}))
