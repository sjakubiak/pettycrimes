"""FastAPI app: JSON API plus the static web front end.

Run locally:  uvicorn app.main:app --reload
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .brain import make_brain
from .budget import BudgetExceeded, RateLimited, RateLimiter
from .case_loader import CaseError
from .game import GameError, GameService
from .guardrails import InputRejected
from .store import InMemorySessionStore

logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"))

WEB_DIR = Path(__file__).resolve().parent.parent / "web"

app = FastAPI(title="Petty Crimes")
game = GameService(brain=make_brain(), store=InMemorySessionStore())
limiter = RateLimiter(limit=int(os.environ.get("RATE_LIMIT_PER_MIN", "20")), window=60)
DEBUG = os.environ.get("PETTY_DEBUG", "0") == "1"


class NewSession(BaseModel):
    case_id: str = "gorbo"


class ChatIn(BaseModel):
    session_id: str
    suspect_id: str
    message: str = Field(default="", max_length=1000)
    evidence_id: str | None = None


class AccuseIn(BaseModel):
    session_id: str
    suspect_id: str


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    return forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "?")


@app.post("/api/session")
def new_session(body: NewSession) -> dict:
    try:
        state = game.new_session(body.case_id)
    except CaseError as exc:
        raise HTTPException(404, str(exc)) from exc
    return game.public_view(state.id)


@app.get("/api/session/{session_id}")
def get_session(session_id: str) -> dict:
    try:
        return game.public_view(session_id)
    except GameError as exc:
        raise HTTPException(404, str(exc)) from exc


@app.post("/api/chat")
def chat(body: ChatIn, request: Request) -> dict:
    try:
        limiter.hit(_client_ip(request))
        result = game.chat(body.session_id, body.suspect_id, body.message, body.evidence_id)
    except RateLimited as exc:
        raise HTTPException(429, str(exc)) from exc
    except (GameError, InputRejected, BudgetExceeded) as exc:
        raise HTTPException(400, str(exc)) from exc
    view = game.public_view(body.session_id)
    return {"reply": result.__dict__, "session": view}


@app.post("/api/accuse")
def accuse(body: AccuseIn) -> dict:
    try:
        result = game.accuse(body.session_id, body.suspect_id)
    except GameError as exc:
        raise HTTPException(400, str(exc)) from exc
    return {"result": result, "session": game.public_view(body.session_id)}


@app.get("/api/debug/usage/{session_id}")
def debug_usage(session_id: str) -> dict:
    if not DEBUG:
        raise HTTPException(404, "Not found")
    try:
        return game.debug_usage(session_id)
    except GameError as exc:
        raise HTTPException(404, str(exc)) from exc


@app.get("/")
def index() -> FileResponse:
    return FileResponse(WEB_DIR / "index.html")


app.mount("/static", StaticFiles(directory=WEB_DIR), name="static")
