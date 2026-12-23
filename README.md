# Agent Arena

**Give a product spec to a visible AI software team; watch them clarify, design, build, test and review it — and get a real pull request plus a replay that shows requirement coverage, cost and every decision.**

> **Live:** https://agent-arena.manishboya01.workers.dev
>
> **Status: v2 live slice — run your own spec on the site.** At [/arena/live](https://agent-arena.manishboya01.workers.dev/arena/live) you define the spec in a box (no git), answer the Product agent's clarifying questions inline, and watch events stream onto the board; tests really execute in a sandboxed browser worker. Bring your own Gemini key (kept in your tab, never stored server-side). The Week 2 LangGraph/Actions path below remains the PR-producing route; its first real match ran 23 Dec 2026 (Gemini, PR #1). The [arena board](https://agent-arena.manishboya01.workers.dev/arena) now has two clearly labelled matches: the Week 1 **recorded** replay (`/arena#step=12`) and a **real** LangGraph match tab (`/arena#run=real&step=1`). The agent team (Product → Architect → Builder → Tester → Reviewer → Referee) is implemented in [`arena_agent/`](arena_agent/) as a LangGraph graph, runs in GitHub Actions, writes only to the allowlisted sandbox in `arena-target/`, runs its real test suite, and opens a pull request at the human gate — never auto-merged. **Honesty note:** the runtime is built and offline-tested (fake chat model, 11 tests); the first live Actions run completed 23 Dec 2026 and produced PR #1.

## Run a real match (customisable provider)

The provider is configuration, not code. Defaults to OpenAI; switch by changing settings only:

| Provider | `ARENA_PROVIDER` | Default model (`ARENA_MODEL` to override) | Secret to add |
| --- | --- | --- | --- |
| OpenAI | `openai` | `gpt-4o-mini` | `OPENAI_API_KEY` |
| Anthropic | `anthropic` | `claude-haiku-4-5` | `ANTHROPIC_API_KEY` |
| Google Gemini | `gemini` | `gemini-3.5-flash-lite` | `GOOGLE_API_KEY` |

1. Repo **Settings → Secrets and variables → Actions**: add the secret for your provider (e.g. `OPENAI_API_KEY`). Optionally add variables `ARENA_PROVIDER` / `ARENA_MODEL` to change the defaults permanently.
2. **Actions → "Agent Arena — real LangGraph match" → Run workflow** (provider/model inputs override the variables for that run).
3. The workflow runs the match, commits the sandbox code + `arena-runs/latest.json` on an `arena/run-<id>` branch, and opens a PR with the trace, test result and estimated cost. The live board reads the run back from that PR branch and links the PR.

Why GitHub Actions secrets and not Cloudflare? The site is a static export — a key shipped to it would leak to every visitor. Actions is the executor (see architecture), so the key lives there; Cloudflare only serves the board. Per-run caps are enforced in code: max 8 model calls, 60k tokens, $0.50 estimated cost (`ARENA_BUDGET_USD`).

## The 60-second demo (what we're building towards)

1. Paste a small spec (e.g. “Add rate-limiting to this API, 100 req/min per key, with tests”).
2. The **Product** agent flags two ambiguities; you answer with one click each.
3. The **Architect** posts a design plus predicted failure modes.
4. Two **Builder** agents work in parallel isolation; status cards show files touched.
5. The **Tester** generates adversarial cases from the acceptance criteria.
6. The **Reviewer** flags one spec-drift item; a builder fixes it.
7. The **Referee** scoreboard shows requirement coverage, tests passed, tokens/cost and latency — with a PR link and a step-through replay.

## Why

Most coding agents are a black box with a chat window. Agent Arena is built on the opposite bet: **spec-driven development with total visibility**. The spec is the rulebook, coverage is computed from a traceability matrix (requirement → criterion → code change → test) rather than self-reported by an agent, and cost/latency are first-class scores, not logs you add later.

Scope is deliberately honest: small, well-specified tasks in a sandbox repo, synthetic specs only, human approval gate, **no auto-merge — ever**.

## Architecture sketch

**Cloudflare hosts and orchestrates, GitHub Actions executes.**

- **Next.js + TypeScript on Cloudflare Pages** (static export) — arena board, replay, scoreboard; deploys on git push, preview URL per PR. Dynamic API/MCP routes land on **Cloudflare Workers** in Week 3.
- **LangGraph (Python)** runs the agent graph in GitHub Actions (`arena_agent/`); the board reads the finished run back from the match PR branch. Provider is env-configured (OpenAI default; Anthropic/Gemini by settings change).
- **MCP server in the same app** (`/api/mcp`, Streamable HTTP) exposing arena tools so Copilot/Claude can drive a match.
- **Postgres (Neon)** for runs, events, traces and scores; **Upstash** for rate limiting and queueing. Each agent step is its own queued job — a whole match never runs inside one serverless request.
- Builders propose diffs; a **GitHub Action** applies them in isolation, runs tests and opens the PR. Nothing executes on the host's filesystem.

Details: [`docs/architecture.md`](docs/architecture.md).

## Roadmap

| Week | Milestone |
| --- | --- |
| **0 — Foundations** ✅ | Public repo, `AGENTS.md`, spec format + 3 example specs, landing page |
| **1 — The show before the brains** ✅ | Event schema, arena board + timeline UI replaying a recorded run; shareable replay links |
| **2 — One real agent, end to end** 🔨 | LangGraph flow (clarify → design → build → test → referee), customisable provider (OpenAI/Anthropic/Gemini), GitHub Action → real tests → PR, computed coverage. Built + offline-tested; first live run pending provider key secret |
| **3 — MCP + evals** | `/api/mcp` endpoint (`run_arena`, `get_replay`, `get_scoreboard`, `list_specs`); golden-spec eval suite gated in CI; traces linked from replays |
| **4 — Launch** | 60-second demo, architecture diagram, published eval results + cost-per-run; then a weekly lab rhythm of small AI experiments |

## Specs

Every match starts from a Markdown spec with YAML front-matter. Format and examples live in [`specs/`](specs/):

- [`specs/README.md`](specs/README.md) — the spec format
- [`specs/examples/01-rate-limiting.md`](specs/examples/01-rate-limiting.md) — a clean spec
- [`specs/examples/02-notifications.md`](specs/examples/02-notifications.md) — an ambiguous spec (the Product agent should ask questions)
- [`specs/examples/03-search-drift.md`](specs/examples/03-search-drift.md) — a spec with seeded drift (the Reviewer should catch it)

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Production build: `npm run build && npm start`. Lint: `npm run lint`.

No API keys are needed for the landing page or the recorded replay at `/arena`. Real matches read the provider key from GitHub Actions secrets only — never committed, never shipped to the static site.

## Deploy on Cloudflare Pages (free)

1. In the [Cloudflare dashboard](https://dash.cloudflare.com) go to **Workers & Pages → Create → Import a repository** and pick `Iconicrow/agent-arena`.
2. Build command `npm run build`, deploy command `npx wrangler deploy`. The committed `wrangler.jsonc` serves the static export in `out/` as Workers static assets — no OpenNext adapter needed.
3. Deploy — you get an `agent-arena.<your-subdomain>.workers.dev` URL. Every push to `main` then ships to production.

No Cloudflare environment variables are needed: the site is a static export (`output: "export"` in `next.config.ts`) and holds no secrets. Model keys live in GitHub Actions secrets (see "Run a real match" above).

## Cost guardrails

A public demo that can spend money needs brakes, designed in from day one:

- Anonymous visitors get seeded specs only, IP rate limits and a cheap model.
- Every run has a hard token/budget cap enforced in code; cost-per-run is displayed on the replay.
- A daily spend ceiling degrades gracefully to a “demo paused” state instead of a surprise bill.
- Bring-your-own-key mode is planned for signed-in users who want real runs on their own keys.

## Built by

[Manish Kumar](https://github.com/Iconicrow) — SDE-2 working on AI-native SDLC and agentic workflows. Agent Arena is that day-job specialism turned into a public, playable showcase, built in the open one week at a time.
