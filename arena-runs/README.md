# arena-runs

`latest.json` is written by a real LangGraph match (see
`.github/workflows/arena-match.yml`) on the match's own branch and
committed with its pull request. The live arena board reads it back
from that PR branch and labels it REAL, distinct from the recorded
Week 1 replay. No `latest.json` on `main` means no real run has been
merged yet — the board says so honestly instead of faking one.
