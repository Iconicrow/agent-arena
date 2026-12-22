"""Agent Arena Week 2 — the real LangGraph match.

A small, honest agent team runs one seeded spec end to end:

    product (clarify) -> architect (design + traceability)
      -> builder (writes code + tests, allowlisted paths only)
      -> tester (runs the real test suite in a subprocess)
      -> [tests red? builder fixes once -> tester again]
      -> reviewer (checks the diff against spec non-goals)
      -> referee (deterministic scoreboard, computed not claimed)
      -> human gate (PR opened by the workflow; never auto-merged)

Every node emits one event in the Week 1 arena schema
(src/lib/events.ts), with real token usage when the provider reports it.
Budget caps are code: max model calls, max total tokens and a USD cap
abort the run as a flagged event instead of spending past them.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph

from .providers import ProviderConfig, estimate_cost_usd

SPEC_PATH = "specs/examples/01-rate-limiting.md"
ALLOWED_FILES = ("arena-target/rate_limit.py", "arena-target/test_rate_limit.py")

REQUIREMENTS = [
    {
        "id": "R1",
        "criterion": "Each API key may make at most 100 requests per rolling minute",
        "plannedChange": "Sliding-window limiter keyed by API key (arena-target/rate_limit.py)",
        "plannedTest": "101st request within a minute is rejected; window slides",
    },
    {
        "id": "R2",
        "criterion": "Requests beyond the limit receive HTTP 429 with a Retry-After header",
        "plannedChange": "Decision object carrying status 429 and positive Retry-After seconds",
        "plannedTest": "Retry-After is a positive integer a client can wait",
    },
    {
        "id": "R3",
        "criterion": "Limits are per API key — one noisy key never blocks another",
        "plannedChange": "Per-key windows; no global counter, no IP limiting",
        "plannedTest": "Key A at limit does not affect key B",
    },
    {
        "id": "R4",
        "criterion": "Requests without an API key receive HTTP 401, unchanged",
        "plannedChange": "Missing key short-circuits to 401 before limiting",
        "plannedTest": "Missing key returns 401, not 429",
    },
]


class ArenaState(TypedDict, total=False):
    spec: str
    answers: str
    clarification: str
    design: str
    files: dict[str, str]
    test_output: str
    tests: dict[str, int]
    fix_attempts: int
    review: str
    events: list[dict[str, Any]]
    started_at: float
    calls: int
    total_tokens: int
    total_cost: float


class BudgetExceeded(RuntimeError):
    pass


def _usage(response: Any) -> tuple[int, int]:
    usage = getattr(response, "usage_metadata", None) or {}
    if isinstance(usage, dict) and usage:
        return int(usage.get("input_tokens") or 0), int(usage.get("output_tokens") or 0)
    meta = getattr(response, "response_metadata", None) or {}
    token_usage = meta.get("token_usage") or meta.get("usage") or {}
    return (
        int(token_usage.get("prompt_tokens") or token_usage.get("input_tokens") or 0),
        int(token_usage.get("completion_tokens") or token_usage.get("output_tokens") or 0),
    )


def _text(response: Any) -> str:
    content = getattr(response, "content", response)
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for block in content:
            if isinstance(block, dict) and block.get("type") == "text":
                parts.append(str(block.get("text", "")))
            elif isinstance(block, str):
                parts.append(block)
        return "\n".join(parts)
    return str(content)


def extract_files(text: str) -> dict[str, str]:
    """Parse the builder's JSON file map; enforce the path allowlist."""
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if not match:
        raise ValueError("Builder did not return a JSON file map.")
    raw = json.loads(match.group(0))
    files = raw.get("files", raw)
    if not isinstance(files, dict):
        raise ValueError("Builder JSON has no 'files' object.")
    cleaned: dict[str, str] = {}
    for path, content in files.items():
        if path not in ALLOWED_FILES:
            raise ValueError(f"Builder tried to write disallowed path {path!r}.")
        if not isinstance(content, str) or not content.strip():
            raise ValueError(f"Builder returned empty content for {path}.")
        cleaned[path] = content
    missing = [p for p in ALLOWED_FILES if p not in cleaned]
    if missing:
        raise ValueError(f"Builder omitted required files: {', '.join(missing)}")
    return cleaned


def parse_pytest_counts(output: str) -> dict[str, int]:
    passed = failed = 0
    m = re.search(r"(\d+) passed", output)
    if m:
        passed = int(m.group(1))
    m = re.search(r"(\d+) failed", output)
    if m:
        failed = int(m.group(1))
    m = re.search(r"(\d+) error", output)
    if m:
        failed += int(m.group(1))
    return {"passed": passed, "failed": failed, "total": passed + failed}


class Match:
    def __init__(
        self,
        model: Any,
        config: ProviderConfig,
        repo_root: Path,
        budget_cap_usd: float = 0.50,
        max_calls: int = 8,
        max_total_tokens: int = 60_000,
    ) -> None:
        self.model = model
        self.config = config
        self.repo_root = repo_root
        self.budget_cap_usd = budget_cap_usd
        self.max_calls = max_calls
        self.max_total_tokens = max_total_tokens

    # -- event + model plumbing -------------------------------------------
    def _event(self, state: ArenaState, agent: str, kind: str, title: str,
               detail: str, **extra: Any) -> dict[str, Any]:
        seq = len(state.get("events", [])) + 1
        event: dict[str, Any] = {
            "id": f"evt-{seq:02d}",
            "seq": seq,
            "agent": agent,
            "kind": kind,
            "offsetMs": int((time.monotonic() - state["started_at"]) * 1000),
            "title": title,
            "detail": detail.strip()[:2000],
        }
        event.update({k: v for k, v in extra.items() if v is not None})
        return event

    def _ask(self, state: ArenaState, system: str, user: str) -> tuple[str, dict[str, Any]]:
        if state.get("calls", 0) >= self.max_calls:
            raise BudgetExceeded(f"Model-call cap ({self.max_calls}) reached.")
        started = time.monotonic()
        response = self.model.invoke(
            [("system", system), ("human", user)]
        )
        latency_ms = int((time.monotonic() - started) * 1000)
        in_tok, out_tok = _usage(response)
        cost = estimate_cost_usd(self.config, in_tok, out_tok)
        state["calls"] = state.get("calls", 0) + 1
        state["total_tokens"] = state.get("total_tokens", 0) + in_tok + out_tok
        state["total_cost"] = round(state.get("total_cost", 0.0) + cost, 6)
        if state["total_tokens"] > self.max_total_tokens:
            raise BudgetExceeded(
                f"Token cap ({self.max_total_tokens}) exceeded at {state['total_tokens']}."
            )
        if state["total_cost"] > self.budget_cap_usd:
            raise BudgetExceeded(
                f"Budget cap (${self.budget_cap_usd:.2f}) exceeded at ${state['total_cost']:.4f}."
            )
        meta = {
            "tokens": {"input": in_tok, "output": out_tok},
            "costUsd": cost,
            "latencyMs": latency_ms,
        }
        return _text(response), meta

    # -- nodes -------------------------------------------------------------
    def product(self, state: ArenaState) -> ArenaState:
        text, meta = self._ask(
            state,
            "You are the Product agent in Agent Arena. Be concise and concrete.",
            "Read this spec. List at most two genuine ambiguities as questions, "
            "then state the interpretation you recommend for each. Do not invent "
            f"requirements.\n\n{state['spec']}",
        )
        event = self._event(
            state, "product", "clarify",
            "Spec read — ambiguities flagged before any code",
            text, toolCalls=[{"name": "read_spec", "detail": SPEC_PATH}],
            requirementRefs=["R1", "R2"], **meta,
        )
        human = self._event(
            {**state, "events": [*state["events"], event]},
            "human", "human-answer",
            "Human gate: maintainer answers (workflow inputs)",
            state["answers"], latencyMs=0, requirementRefs=["R1", "R2"],
        )
        return {"clarification": text, "events": [*state["events"], event, human],
                "calls": state["calls"], "total_tokens": state["total_tokens"],
                "total_cost": state["total_cost"]}

    def architect(self, state: ArenaState) -> ArenaState:
        text, meta = self._ask(
            state,
            "You are the Architect agent in Agent Arena. Be concise and concrete.",
            "Design the smallest implementation of this spec as a self-contained "
            "Python module arena-target/rate_limit.py with tests in "
            "arena-target/test_rate_limit.py (pytest, stdlib only, no new "
            "infrastructure). Cover: per-key sliding window, 429 + positive "
            "Retry-After, per-key isolation, missing key -> 401, and the "
            "non-goals (no IP limiting, no billing, no admin UI). Give the "
            "public API you want the builder to implement and a traceability "
            f"line per requirement R1-R4.\n\nSpec:\n{state['spec']}\n\n"
            f"Clarifications:\n{state['clarification']}\n\nHuman answers:\n{state['answers']}",
        )
        event = self._event(
            state, "architect", "design",
            "Design + traceability matrix (R1–R4)",
            text, requirementRefs=["R1", "R2", "R3", "R4"], **meta,
        )
        return {"design": text, "events": [*state["events"], event],
                "calls": state["calls"], "total_tokens": state["total_tokens"],
                "total_cost": state["total_cost"]}

    def builder(self, state: ArenaState) -> ArenaState:
        fixing = bool(state.get("test_output")) and state.get("tests", {}).get("failed", 0) > 0
        prompt = (
            "Implement the design. Reply with ONLY a JSON object: "
            '{"files": {"arena-target/rate_limit.py": "...", '
            '"arena-target/test_rate_limit.py": "..."}}. '
            "Stdlib only. The limiter must be clock-injectable for tests. "
            "Tests must prove: 100 allowed then 101st rejected in a rolling "
            "minute, sliding-window recovery, 429 with positive integer "
            "Retry-After, per-key isolation, missing key -> 401. "
            "No IP-based limiting or other non-goals.\n\n"
            f"Spec:\n{state['spec']}\n\nDesign:\n{state['design']}\n\n"
            f"Human answers:\n{state['answers']}"
        )
        if fixing:
            prompt += (
                "\n\nYour previous attempt failed its tests. Fix it. Previous "
                f"files:\n{json.dumps(state['files'])}\n\nPytest output:\n"
                f"{state['test_output'][-3000:]}"
            )
        text, meta = self._ask(
            state,
            "You are a Builder agent in Agent Arena. Output valid JSON only.",
            prompt,
        )
        files = extract_files(text)
        for path, content in files.items():
            target = self.repo_root / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content if content.endswith("\n") else content + "\n")
        event = self._event(
            state, "builder-1", "build",
            "Builder: fix applied after red tests" if fixing else "Builder: limiter + tests written",
            "Wrote the allowlisted sandbox files only; nothing outside "
            "arena-target/ can be touched by a match.",
            files=list(files),
            toolCalls=[{"name": "write_files", "detail": ", ".join(files)}],
            requirementRefs=["R1", "R2", "R3", "R4"], **meta,
        )
        return {"files": files, "events": [*state["events"], event],
                "fix_attempts": state.get("fix_attempts", 0) + (1 if fixing else 0),
                "calls": state["calls"], "total_tokens": state["total_tokens"],
                "total_cost": state["total_cost"]}

    def tester(self, state: ArenaState) -> ArenaState:
        started = time.monotonic()
        proc = subprocess.run(
            [sys.executable, "-m", "pytest", "arena-target/test_rate_limit.py", "-q"],
            cwd=self.repo_root, capture_output=True, text=True, timeout=120,
        )
        output = (proc.stdout + "\n" + proc.stderr).strip()
        counts = parse_pytest_counts(output)
        if counts["total"] == 0:  # collection error etc. — count as one failure
            counts = {"passed": 0, "failed": 1, "total": 1}
        green = counts["failed"] == 0 and counts["passed"] > 0
        event = self._event(
            state, "tester-reviewer", "test",
            "Real test suite green" if green else "Real test suite red — failure shown, not hidden",
            output[-1500:],
            toolCalls=[{"name": "run_tests",
                        "detail": "python -m pytest arena-target/test_rate_limit.py -q"}],
            tests=counts, flagged=not green,
            latencyMs=int((time.monotonic() - started) * 1000),
            requirementRefs=["R1", "R2", "R3", "R4"],
        )
        return {"tests": counts, "test_output": output,
                "events": [*state["events"], event]}

    def reviewer(self, state: ArenaState) -> ArenaState:
        text, meta = self._ask(
            state,
            "You are the Tester/Reviewer agent in Agent Arena. Be strict and brief.",
            "Review these files against the spec, especially the non-goals "
            "(no IP-based limiting, no billing/tiers, no admin UI) and "
            "constraints. State PASS or FLAG per non-goal with one line of "
            f"evidence each.\n\nSpec:\n{state['spec']}\n\nFiles:\n"
            f"{json.dumps(state['files'])[:8000]}",
        )
        flagged = "FLAG" in text.upper()
        event = self._event(
            state, "tester-reviewer", "review",
            "Reviewer: spec-drift check" + (" — drift flagged" if flagged else " — no drift found"),
            text, toolCalls=[{"name": "check_non_goals", "detail": "diff vs spec non_goals"}],
            flagged=flagged, requirementRefs=["R3", "R4"], **meta,
        )
        return {"review": text, "events": [*state["events"], event],
                "calls": state["calls"], "total_tokens": state["total_tokens"],
                "total_cost": state["total_cost"]}

    def referee(self, state: ArenaState) -> ArenaState:
        counts = state.get("tests", {"passed": 0, "failed": 0, "total": 0})
        green = counts["failed"] == 0 and counts["passed"] > 0
        covered = len(REQUIREMENTS) if green else 0
        detail = (
            f"Computed, not claimed: tests {counts['passed']}/{counts['total']} passed; "
            f"requirement coverage {covered}/{len(REQUIREMENTS)} "
            f"({'all criteria traced to a change and a passing suite' if green else 'suite not green, so coverage is scored 0'}). "
            f"Provider {self.config.provider}, model {self.config.model}; "
            f"{state.get('calls', 0)} model calls, {state.get('total_tokens', 0)} tokens, "
            f"estimated ${state.get('total_cost', 0):.4f} of the ${self.budget_cap_usd:.2f} cap. "
            "The pull request from this run waits at the human gate — agents never auto-merge."
        )
        event = self._event(
            state, "referee", "score", "Referee scoreboard computed", detail,
            requirementRefs=["R1", "R2", "R3", "R4"],
        )
        human = self._event(
            {**state, "events": [*state["events"], event]},
            "human", "human-answer", "Human gate: pull request ready for approval",
            "This run's pull request is linked from the board header. "
            "Approve, request changes, or close it — nothing merges itself.",
            latencyMs=0,
        )
        return {"events": [*state["events"], event, human]}

    # -- graph ---------------------------------------------------------------
    def build_graph(self):
        graph = StateGraph(ArenaState)
        graph.add_node("product", self.product)
        graph.add_node("architect", self.architect)
        graph.add_node("builder", self.builder)
        graph.add_node("tester", self.tester)
        graph.add_node("reviewer", self.reviewer)
        graph.add_node("referee", self.referee)
        graph.add_edge(START, "product")
        graph.add_edge("product", "architect")
        graph.add_edge("architect", "builder")
        graph.add_edge("builder", "tester")
        graph.add_conditional_edges(
            "tester",
            lambda s: (
                "builder"
                if s.get("tests", {}).get("failed", 0) > 0
                and s.get("fix_attempts", 0) < 1
                else "reviewer"
            ),
            {"builder": "builder", "reviewer": "reviewer"},
        )
        graph.add_edge("reviewer", "referee")
        graph.add_edge("referee", END)
        return graph.compile()

    def run(self, spec: str, answers: str) -> dict[str, Any]:
        initial: ArenaState = {
            "spec": spec,
            "answers": answers,
            "events": [],
            "started_at": time.monotonic(),
            "calls": 0,
            "total_tokens": 0,
            "total_cost": 0.0,
            "fix_attempts": 0,
        }
        final = self.build_graph().invoke(initial)
        events = final["events"]
        counts = final.get("tests", {"passed": 0, "failed": 0, "total": 0})
        green = counts["failed"] == 0 and counts["passed"] > 0
        # Coverage lands at the green test event, computed from the stream.
        covered_at = next(
            (e["seq"] for e in reversed(events)
             if e["kind"] == "test" and not e.get("flagged")),
            len(events) + 1,
        )
        requirements = [
            {**r, "coveredAtSeq": covered_at if green else len(events) + 1}
            for r in REQUIREMENTS
        ]
        return {
            "specPath": SPEC_PATH,
            "specTitle": "Rate-limit the public API",
            "kind": "real",
            "recorded": False,
            "note": (
                f"Real LangGraph match — provider {self.config.provider}, "
                f"model {self.config.model}, run in GitHub Actions. "
                "Cost is estimated from provider-reported tokens."
            ),
            "provider": self.config.provider,
            "model": self.config.model,
            "budgetCapUsd": self.budget_cap_usd,
            "requirements": requirements,
            "events": events,
        }
