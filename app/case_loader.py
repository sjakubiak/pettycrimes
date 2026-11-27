"""Load and validate case files from cases/*.json."""

from __future__ import annotations

import json
from pathlib import Path

from .models import Case

CASES_DIR = Path(__file__).resolve().parent.parent / "cases"


class CaseError(ValueError):
    """Raised when a case file is internally inconsistent."""


def validate(case: Case) -> Case:
    suspect_ids = {s.id for s in case.suspects}
    clue_ids = {c.id for c in case.clues}

    if case.culprit not in suspect_ids:
        raise CaseError(f"culprit '{case.culprit}' is not a suspect")
    if case.confession.suspect != case.culprit:
        raise CaseError("confession.suspect must be the culprit")
    for clue_id in case.confession.requires_any:
        if clue_id not in clue_ids:
            raise CaseError(f"confession requires unknown clue '{clue_id}'")
    if case.confession.min_cards > len(case.confession.requires_any):
        raise CaseError("confession.min_cards is larger than requires_any")
    for clue in case.clues:
        for source in clue.source:
            if source != "start" and source not in suspect_ids:
                raise CaseError(f"clue '{clue.id}' has unknown source '{source}'")
    for suspect in case.suspects:
        for clue_id in suspect.will_reveal:
            if clue_id not in clue_ids:
                raise CaseError(f"{suspect.id}.will_reveal names unknown clue '{clue_id}'")
            if suspect.id not in case.clue(clue_id).source:
                raise CaseError(f"{suspect.id} reveals '{clue_id}' but is not its source")
    if "win" not in case.endings:
        raise CaseError("endings must include 'win'")
    if not case.ranks:
        raise CaseError("case needs at least one rank")
    return case


def load_case(case_id: str, cases_dir: Path = CASES_DIR) -> Case:
    path = cases_dir / f"{case_id}.json"
    if not path.is_file():
        raise CaseError(f"no case file named {path.name}")
    case = Case.model_validate(json.loads(path.read_text(encoding="utf-8")))
    return validate(case)


def list_cases(cases_dir: Path = CASES_DIR) -> list[str]:
    return sorted(p.stem for p in cases_dir.glob("*.json"))
