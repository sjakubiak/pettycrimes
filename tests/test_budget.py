import pytest

from app import budget
from app.models import SessionState, Usage


def test_spend_until_empty(case):
    state = SessionState(id="s", case_id=case.id)
    for _ in range(case.message_budget):
        budget.spend_message(case, state)
    assert budget.messages_left(case, state) == 0
    with pytest.raises(budget.BudgetExceeded):
        budget.spend_message(case, state)


def test_cost_estimate():
    usage = Usage(input_tokens=1_000_000, output_tokens=1_000_000)
    assert budget.estimate_cost_usd(usage) == pytest.approx(0.60)


def test_rate_limiter_window():
    now = [0.0]
    limiter = budget.RateLimiter(limit=2, window=60, clock=lambda: now[0])
    limiter.hit("ip")
    limiter.hit("ip")
    with pytest.raises(budget.RateLimited):
        limiter.hit("ip")
    limiter.hit("other-ip")  # separate bucket
    now[0] = 61
    limiter.hit("ip")  # window has passed
