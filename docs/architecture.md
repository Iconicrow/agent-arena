# Agent Arena architecture

Status: Week 1 shipped. The landing page and the arena board/replay (`/arena`,
recorded demo run over the event schema in `src/lib/events.ts`) are live code;
live agents, MCP and evals land across Weeks 2–3. This document records the decisions so
each weekly slice builds on the same shape.

## One-line design

**Cloudflare hosts and orchestrates, GitHub Actions executes.** Cloudflare Pages hosts the UI; Workers will host the API/MCP layer; the
agent graph and the MCP endpoint; anything that needs a real filesystem,
test runner or git worktree happens in GitHub Actions against a sandbox
repo. State lives in Postgres, never in a serverless function's memory.

## Components

| Piece | Choice | Why |
| --- | --- | --- |
| Web app | Next.js (App Router) + TypeScript + Tailwind, static export on Cloudflare Pages | Free tier, unlimited static requests, deploy on push, preview per PR |
| API / MCP | Cloudflare Workers (Week 3) | Orchestration only; heavy agent work is queued to GitHub Actions |
| Streaming UI | Vercel AI SDK | Streams agent status/tool calls into React without hand-rolled SSE plumbing |
| Agent orchestration | LangGraph.js | Stateful graph, checkpoints, `interrupt()` for human clarifying answers |
| Tool surface | MCP server at `/api/mcp` (mcp-handler, Streamable HTTP) | Copilot/Claude/your agent can drive a match; tools are inspectable |
| State | Postgres (Neon) or Cloudflare D1 | Runs, events, traces, scores, traceability matrix |
| Queue / limits | Upstash Redis + QStash | Rate limiting, per-run budget counters, queued agent steps |
| Execution | GitHub Actions on a sandbox repo | Applies builder diffs in isolation, runs tests, opens the PR |
| Traces | Langfuse (or LangSmith) | Per-step prompts, tool calls, tokens, cost — linked from each replay |
| Evals | Golden spec set + CI gate | Coverage and cost-per-run must not regress silently |

## Hosting constraints that shape the design

- **Functions are stateless and time-capped.** A whole match never runs in
  one request. Each agent step is its own queued job; the UI polls/subscribes
  to events from Postgres.
- **No persistent filesystem.** Builders propose diffs as data; a GitHub
  Action materialises them in a worktree, tests them and opens the PR.
- **Public demo safety.** Anonymous = seeded specs, IP rate limit, cheap
  model, hard per-run budget cap, daily spend ceiling with a graceful
  “demo paused” state. Arbitrary repos require GitHub OAuth.

## Match flow

```text
spec (Markdown + YAML front-matter)
  → Product      clarifies ambiguities (human-in-the-loop interrupt)
  → Architect    design + traceability matrix (criterion → change → test)
  → Builders ×2  parallel diffs against the sandbox repo
  → GitHub Action applies diff, runs tests, opens PR (no auto-merge)
  → Tester/Reviewer  adversarial cases from criteria; drift check vs non-goals
  → Referee      coverage from matrix + tests + tokens/cost + latency
  → Replay       shareable timeline: every event, prompt, tool call, score
```

## Event schema

Every agent step emits one structured event. The replay, scoreboard and
evals are all views over this stream — observability from day one, not
bolted on.

Implemented in `src/lib/events.ts` (Week 1):

```ts
type AgentRole = "product" | "architect" | "builder-1" | "builder-2"
  | "tester-reviewer" | "referee" | "human";
type EventKind = "clarify" | "human-answer" | "design" | "build"
  | "test" | "review" | "score";

type ArenaEvent = {
  id: string; seq: number;            // monotonic within a run
  agent: AgentRole; kind: EventKind;
  offsetMs: number;                    // ms from run start
  title: string; detail: string;
  toolCalls?: { name: string; detail: string }[];
  files?: string[];
  tokens?: { input: number; output: number };
  costUsd?: number; latencyMs?: number;
  artefacts?: { label: string; href?: string }[];
  requirementRefs?: string[];          // criterion ids, e.g. "R1"
  tests?: { passed: number; failed: number; total: number };
  flagged?: boolean;                   // caught failure / drift
};
```

A run (`ArenaRun`) carries its spec, budget cap, traceability matrix
(requirements with `coveredAtSeq`) and events. `computeScoreboard(run, uptoSeq)`
derives coverage, tests, tokens, cost and latency from the events up to any
replay step — totals are never hardcoded. Week 1's run is a recorded fixture
(`src/lib/recorded-run.ts`), labelled as such in the UI.

Failures are events too: a failed test, a caught drift, a budget-cap stop.
Replays never edit them out.

## MCP endpoint plan (Week 3)

`src/app/api/mcp/route.ts` via `mcp-handler`, Streamable HTTP, so clients
connect to `https://<deployment>/api/mcp`. Initial tools:

- `list_specs` — the seeded spec catalogue
- `run_arena` — start a match from a spec id (budget-capped, rate-limited)
- `get_replay` — events + scoreboard for a run
- `get_scoreboard` — coverage, tests, cost, latency for a run

Tested with MCP Inspector; demoed driving a match from Copilot/Claude.

## Eval plan (Week 3)

- Golden set of 8–12 specs, including the three in `specs/examples/`
  (clean, ambiguous, seeded drift) plus generated variants.
- Per spec, expected behaviour: clarifying questions asked (ambiguous),
  drift caught (seeded), criteria covered (clean).
- CI runs the set on changes to agents/prompts; gates on coverage and
  cost-per-run. Results table is published in the README and updated by CI,
  not by hand.
- A regression is explained in the PR or fixed — gates are never quietly
  weakened.

## Cost guardrails

- Hard per-run token/cost cap enforced in the harness, checked before each
  model call, not after.
- Cheaper model for referee/judge steps; cache spec analysis across steps.
- Daily spend ceiling for the public demo; BYOK for signed-in real runs.
- Cost-per-run is displayed on every replay — it's a feature, not a leak.


## Week 2 as built (Dec 2026)

The first real runtime is deliberately smaller than the sketch above —
no Postgres, queue or streaming yet:

- `arena_agent/` — a Python LangGraph graph (Product → Architect →
  Builder → Tester → Reviewer → Referee, with one builder fix loop when
  tests are red). Every node emits a Week 1-schema event with real
  provider-reported token usage; coverage is computed from the test
  outcome and traceability matrix, never self-reported.
- Provider is configuration (`arena_agent/providers.py`): `ARENA_PROVIDER`
  (`openai` default, `anthropic`, `gemini`), `ARENA_MODEL`, and the
  matching key secret. Switching provider is a settings change only.
- Execution is a manually triggered GitHub Actions workflow
  (`.github/workflows/arena-match.yml`). The builder may write only
  allowlisted sandbox paths (`arena-target/rate_limit.py`,
  `arena-target/test_rate_limit.py`); the tester runs that suite for
  real. Caps in code: 8 model calls, 60k tokens, $0.50 estimated cost.
- The workflow commits the sandbox code plus `arena-runs/latest.json`
  on an `arena/run-<id>` branch and opens a PR (human gate, no
  auto-merge, no direct commits to `main` from a run). The static board
  reads the latest real run back from that PR branch via GitHub's
  public API and labels it REAL beside the recorded replay; with no
  run yet it shows an honest empty state.
- Keys live in GitHub Actions secrets only. The Cloudflare site is a
  static export and must never hold a model key.

## v2 live slice as built (23 Dec 2026)

User feedback: the Actions flow was too static/git-controlled. The
live slice moves spec definition and execution onto the site:

- `/arena/live` — spec box (prefilled rate-limiting), model + budget
  cap select, BYOK Gemini key field. Product clarifies and the run
  pauses for inline answers; events stream onto the board as each
  agent step completes; run history in localStorage.
- `worker/index.ts` — one Cloudflare Worker serves the static export
  (ASSETS binding) and `/api/*` (`run_worker_first`). `POST /api/step`
  runs exactly one agent = one Gemini call with a role prompt and
  JSON output; `GET /api/health` reports whether a server key exists.
- Keys: BYOK key arrives in `x-arena-key` per request, forwarded to
  Google, never stored/logged; kept client-side in sessionStorage
  only. Optional maintainer `GOOGLE_API_KEY` Worker secret funds
  keyless runs (rate-limited harder). Static assets hold no key.
- Test execution is real and client-side: Builder emits a single-file
  CommonJS JS module + tests; `src/lib/run-tests.ts` executes them in
  a sandboxed Web Worker (no DOM/key access, hard timeout). Pass/fail
  counts come from execution, never the model. One Builder fix loop
  on red. Coverage computed from traceability + green suite.
- Caps in code: max 8 model calls and budget cap checked client-side
  before each step; server caps spec/context size, output tokens,
  model allowlist, per-IP hourly step limit (best-effort per isolate).
- Honest limits: live sandbox is single-file JS (not arbitrary repos);
  no PR from live runs yet — the Actions/LangGraph path remains the
  PR-producing route, and recorded/real replays stay labelled.
