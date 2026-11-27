"""Session storage behind an interface (in-memory for the prototype)."""

from __future__ import annotations

import threading
from collections import OrderedDict
from typing import Protocol

from .models import SessionState


class SessionStore(Protocol):
    def get(self, session_id: str) -> SessionState | None: ...
    def save(self, state: SessionState) -> None: ...


class InMemorySessionStore:
    """Keeps the most recent `max_sessions` sessions; oldest are evicted."""

    def __init__(self, max_sessions: int = 5000) -> None:
        self.max_sessions = max_sessions
        self._data: OrderedDict[str, SessionState] = OrderedDict()
        self._lock = threading.Lock()

    def get(self, session_id: str) -> SessionState | None:
        with self._lock:
            state = self._data.get(session_id)
            if state is not None:
                self._data.move_to_end(session_id)
            return state

    def save(self, state: SessionState) -> None:
        with self._lock:
            self._data[state.id] = state
            self._data.move_to_end(state.id)
            while len(self._data) > self.max_sessions:
                self._data.popitem(last=False)
