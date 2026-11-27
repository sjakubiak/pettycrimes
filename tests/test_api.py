"""HTTP API smoke test. Needs fastapi + httpx (requirements-dev.txt)."""

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")

from fastapi.testclient import TestClient  # noqa: E402

from app import main  # noqa: E402
from app.game import GameService  # noqa: E402
from app.store import InMemorySessionStore  # noqa: E402


@pytest.fixture
def client(brain, monkeypatch):
    monkeypatch.setattr(main, "game", GameService(brain=brain, store=InMemorySessionStore()))
    return TestClient(main.app)


def test_play_through_http(client, brain):
    view = client.post("/api/session", json={"case_id": "gorbo"}).json()
    assert view["messages_left"] == 60 and "truth" not in view
    sid = view["session_id"]

    brain.say("His hoodie was coated in fuzz.", type="reveal_clue", clue_id="purple_fuzz")
    data = client.post("/api/chat", json={"session_id": sid, "suspect_id": "priya", "message": "Tyler?"}).json()
    assert data["reply"]["new_clue"] == "purple_fuzz"
    assert data["session"]["messages_left"] == 59

    res = client.post("/api/accuse", json={"session_id": sid, "suspect_id": "tyler"}).json()
    assert res["result"]["won"]


def test_errors_are_400(client):
    sid = client.post("/api/session", json={}).json()["session_id"]
    r = client.post("/api/chat", json={"session_id": sid, "suspect_id": "nobody", "message": "hi"})
    assert r.status_code == 400


def test_index_served(client):
    assert client.get("/").status_code == 200
