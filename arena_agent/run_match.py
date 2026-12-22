"""Entry point for one real Agent Arena match (GitHub Actions).

Env:
  ARENA_PROVIDER / ARENA_MODEL / <PROVIDER>_API_KEY   see providers.py
  ARENA_BUDGET_USD       hard cost cap per run (default 0.50)
  ARENA_ANSWERS          maintainer answers to clarifying questions
  ARENA_RUN_ID           run id (default: UTC timestamp)
Writes arena-runs/latest.json in the Week 1 event schema. The workflow
commits that file plus arena-target/ on a branch and opens the PR; the
live board reads the run back from the PR branch. No key is ever printed.
"""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from .graph import SPEC_PATH, Match
from .providers import build_chat_model, load_config

DEFAULT_ANSWERS = (
    "Sliding (rolling) window, not fixed. Reject over-limit requests with "
    "429 + Retry-After; no queueing. Per API key only — no IP limiting."
)


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    try:
        config = load_config()
    except ValueError as exc:
        print(f"::error::{exc}", file=sys.stderr)
        return 2
    spec = (repo_root / SPEC_PATH).read_text()
    answers = os.environ.get("ARENA_ANSWERS") or DEFAULT_ANSWERS
    budget = float(os.environ.get("ARENA_BUDGET_USD") or "0.50")
    run_id = os.environ.get("ARENA_RUN_ID") or datetime.now(timezone.utc).strftime(
        "run-%Y%m%d-%H%M%S"
    )
    print(f"Agent Arena match {run_id}: provider={config.provider} model={config.model}")
    match = Match(build_chat_model(config), config, repo_root, budget_cap_usd=budget)
    run = match.run(spec, answers)
    run["id"] = run_id
    run["ranAt"] = datetime.now(timezone.utc).isoformat()
    out = repo_root / "arena-runs" / "latest.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(run, indent=2) + "\n")
    tests = [e for e in run["events"] if e["kind"] == "test"][-1]["tests"]
    print(f"Wrote {out.relative_to(repo_root)} — {len(run['events'])} events, "
          f"tests {tests['passed']}/{tests['total']} passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
