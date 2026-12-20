# Arena spec format

Every Agent Arena match starts from one spec file: **Markdown with YAML front-matter**. The front-matter is the machine-readable rulebook the Referee scores against; the Markdown body is the human context the agents read.

## Format

```markdown
---
title: Short imperative title of the change
acceptance_criteria:
  - Observable behaviour that must be true when done
  - Each criterion should be testable on its own
constraints:
  - Hard limits the solution must respect
non_goals:
  - Things explicitly out of scope for this match
---

# Title

Why this change exists, who it affects, and any context an agent
needs that doesn't fit in the front-matter. Keep it short — if a
requirement matters for scoring, it belongs in acceptance_criteria,
not buried in prose.
```

## Field rules

| Field | Required | Rules |
| --- | --- | --- |
| `title` | yes | One line, imperative (“Rate-limit the public API”, not “Rate limiting stuff”). |
| `acceptance_criteria` | yes | 2–6 items. Each must be independently testable — a Tester agent generates cases from these, and the Referee scores coverage per criterion. Vague criteria (“works well”, “is fast”) are spec bugs; the Product agent should flag them. |
| `constraints` | yes | Hard limits: performance budgets, “no new infrastructure”, compatibility, security rules. A solution that violates a constraint fails even if criteria pass. |
| `non_goals` | yes | Explicit exclusions. This is the drift fence: work that wanders into a non-goal is spec drift, and the Reviewer flags it. |

## How a spec flows through a match

1. **Product** reads the spec and flags ambiguities — missing numbers, undefined terms, criteria that can't be tested — as one-click clarifying questions. Answers are appended to the run record, never silently assumed.
2. **Architect** maps each acceptance criterion to a planned change and a planned test (the traceability matrix).
3. **Builders** implement against the matrix; **Tester/Reviewer** generates adversarial cases from the criteria and checks the diff against constraints and non-goals.
4. **Referee** computes coverage from the matrix: a criterion counts as covered only when a change and a passing test both trace back to it.

## Writing good specs

- Numbers beat adjectives: “100 requests/min per key” is testable; “reasonable limits” is a clarifying question waiting to happen.
- Say what must *not* happen (non-goals) — that's where agents drift.
- One match, one change. If the spec needs two PRs, split it into two specs.
- Synthetic only: specs in this repo describe invented systems. No real employer code, tickets or data.

## Examples

- [`examples/01-rate-limiting.md`](examples/01-rate-limiting.md) — clean spec: precise criteria, clear non-goals. The demo happy path.
- [`examples/02-notifications.md`](examples/02-notifications.md) — ambiguous spec: undefined terms and missing numbers. The Product agent should ask questions before anyone codes.
- [`examples/03-search-drift.md`](examples/03-search-drift.md) — seeded-drift spec: the body quietly asks for things the front-matter excludes. The Reviewer should catch a builder who follows the body.
