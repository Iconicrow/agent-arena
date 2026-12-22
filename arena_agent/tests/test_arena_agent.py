"""Offline tests: provider config + full graph against a fake chat model.

No network, no keys. The fake model returns canned replies per node so
the graph wiring, event schema, allowlist, tester subprocess, fix loop
and referee scoring are all exercised for real.
"""

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from arena_agent.graph import Match, extract_files, parse_pytest_counts
from arena_agent.providers import load_config

GOOD_CODE = '''
import time
from collections import defaultdict, deque

class RateLimiter:
    def __init__(self, limit=100, window_seconds=60, clock=time.monotonic):
        self.limit = limit
        self.window = window_seconds
        self.clock = clock
        self.hits = defaultdict(deque)

    def check(self, api_key):
        if not api_key:
            return {"status": 401, "retry_after": None}
        now = self.clock()
        q = self.hits[api_key]
        while q and q[0] <= now - self.window:
            q.popleft()
        if len(q) >= self.limit:
            retry = max(1, int(q[0] + self.window - now) + 1)
            return {"status": 429, "retry_after": retry}
        q.append(now)
        return {"status": 200, "retry_after": None}
'''

GOOD_TESTS = '''
from rate_limit import RateLimiter

def make():
    now = [1000.0]
    return RateLimiter(clock=lambda: now[0]), now

def test_limit_and_429():
    limiter, _ = make()
    for _ in range(100):
        assert limiter.check("a")["status"] == 200
    rejected = limiter.check("a")
    assert rejected["status"] == 429
    assert isinstance(rejected["retry_after"], int) and rejected["retry_after"] > 0

def test_per_key_isolation():
    limiter, _ = make()
    for _ in range(100):
        limiter.check("a")
    assert limiter.check("a")["status"] == 429
    assert limiter.check("b")["status"] == 200

def test_missing_key_401():
    limiter, _ = make()
    assert limiter.check(None)["status"] == 401
    assert limiter.check("")["status"] == 401

def test_window_slides():
    limiter, now = make()
    for _ in range(100):
        limiter.check("a")
    now[0] += 61
    assert limiter.check("a")["status"] == 200
'''


class FakeResponse:
    def __init__(self, content):
        self.content = content
        self.usage_metadata = {"input_tokens": 100, "output_tokens": 50}
        self.response_metadata = {}


class FakeModel:
    """Replies keyed by the system prompt's agent name."""

    def __init__(self, builder_replies):
        self.builder_replies = list(builder_replies)
        self.calls = 0

    def invoke(self, messages):
        self.calls += 1
        system = messages[0][1]
        if "Product agent" in system:
            return FakeResponse("Q1 fixed or sliding? Recommend sliding. Q2 reject or queue? Recommend reject.")
        if "Architect agent" in system:
            return FakeResponse("Design: RateLimiter.check(api_key). R1-R4 traced.")
        if "Builder agent" in system:
            return FakeResponse(self.builder_replies.pop(0))
        if "Reviewer agent" in system:
            return FakeResponse("PASS no IP limiting. PASS no billing. PASS no admin UI.")
        raise AssertionError(system)


def builder_json(code=GOOD_CODE, tests=GOOD_TESTS):
    return json.dumps({"files": {
        "arena-target/rate_limit.py": code,
        "arena-target/test_rate_limit.py": tests,
    }})


def run_match(tmp_path, builder_replies):
    (tmp_path / "arena-target").mkdir()
    config = load_config({"OPENAI_API_KEY": "test-key-not-real"})
    match = Match(FakeModel(builder_replies), config, tmp_path)
    return match.run("spec text", "sliding; reject")


# -- provider config -------------------------------------------------------

def test_default_provider_is_openai():
    config = load_config({"OPENAI_API_KEY": "x"})
    assert (config.provider, config.model) == ("openai", "gpt-4o-mini")


@pytest.mark.parametrize("provider,key_env", [
    ("anthropic", "ANTHROPIC_API_KEY"),
    ("gemini", "GOOGLE_API_KEY"),
    ("google", "GOOGLE_API_KEY"),
    ("claude", "ANTHROPIC_API_KEY"),
])
def test_provider_switching_by_env_only(provider, key_env):
    config = load_config({"ARENA_PROVIDER": provider, "ARENA_MODEL": "custom-model",
                          key_env: "x"})
    assert config.model == "custom-model"
    assert config.key_env_name == key_env


def test_missing_key_names_the_secret():
    with pytest.raises(ValueError, match="ANTHROPIC_API_KEY"):
        load_config({"ARENA_PROVIDER": "anthropic"})


def test_unknown_provider_rejected():
    with pytest.raises(ValueError, match="Unknown ARENA_PROVIDER"):
        load_config({"ARENA_PROVIDER": "skynet", "OPENAI_API_KEY": "x"})


# -- builder output safety ---------------------------------------------------

def test_extract_files_enforces_allowlist():
    with pytest.raises(ValueError, match="disallowed path"):
        extract_files(json.dumps({"files": {"src/app/page.tsx": "x",
                                            "arena-target/rate_limit.py": "x",
                                            "arena-target/test_rate_limit.py": "x"}}))


def test_parse_pytest_counts():
    assert parse_pytest_counts("3 passed, 1 failed in 0.1s") == {
        "passed": 3, "failed": 1, "total": 4}


# -- full graph ---------------------------------------------------------------

def test_full_match_green(tmp_path):
    run = run_match(tmp_path, [builder_json()])
    kinds = [e["kind"] for e in run["events"]]
    assert kinds == ["clarify", "human-answer", "design", "build", "test",
                     "review", "score", "human-answer"]
    assert run["kind"] == "real" and run["recorded"] is False
    assert run["provider"] == "openai"
    test_event = run["events"][4]
    assert test_event["tests"] == {"passed": 4, "failed": 0, "total": 4}
    assert all(r["coveredAtSeq"] == 5 for r in run["requirements"])
    assert (tmp_path / "arena-target" / "rate_limit.py").exists()
    assert all(e["tokens"]["input"] == 100 for e in run["events"] if "tokens" in e)


def test_red_tests_trigger_one_fix_loop(tmp_path):
    broken = GOOD_CODE.replace("limit=100", "limit=1000")
    run = run_match(tmp_path, [builder_json(code=broken), builder_json()])
    kinds = [e["kind"] for e in run["events"]]
    assert kinds == ["clarify", "human-answer", "design", "build", "test",
                     "build", "test", "review", "score", "human-answer"]
    assert run["events"][4]["flagged"] is True
    assert run["events"][6]["tests"]["failed"] == 0
