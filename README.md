# Agent Arena

**Give a product spec to a visible AI software team; watch them clarify, design, build, test and review it — and get a real pull request plus a replay that shows requirement coverage, cost and every decision.**

> **Live:** https://agent-arena.manishboya01.workers.dev
>
> **Status: Week 1 — arena board + replay live.** [Watch the recorded match](https://agent-arena.manishboya01.workers.dev/arena): agent cards, event timeline, playback/scrub controls, shareable step links (`/arena#step=12`) and a scoreboard computed from the event stream. **Honesty note:** Week 1 replays a *recorded demo run* (a fixture in `src/lib/recorded-run.ts`) — no live agents yet; the real LangGraph runtime lands in Week 2. The repo also contains the landing page, spec format and example specs. Nothing here claims to work before it does — failures will be shown honestly in every replay, because a caught spec-drift plus a fix is a better demo than a flawless fake run.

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
- **Vercel AI SDK** streams agent status and tool calls into the UI; **LangGraph.js** runs the agent graph with checkpoints and human-in-the-loop interrupts for clarifying questions.
- **MCP server in the same app** (`/api/mcp`, Streamable HTTP) exposing arena tools so Copilot/Claude can drive a match.
- **Postgres (Neon)** for runs, events, traces and scores; **Upstash** for rate limiting and queueing. Each agent step is its own queued job — a whole match never runs inside one serverless request.
- Builders propose diffs; a **GitHub Action** applies them in isolation, runs tests and opens the PR. Nothing executes on the host's filesystem.

Details: [`docs/architecture.md`](docs/architecture.md).

## Roadmap

| Week | Milestone |
| --- | --- |
| **0 — Foundations** ✅ | Public repo, `AGENTS.md`, spec format + 3 example specs, landing page |
| **1 — The show before the brains** ✅ | Event schema, arena board + timeline UI replaying a recorded run; shareable replay links |
| **2 — One real agent, end to end** | LangGraph flow (clarify → design → build → test → referee), diff → GitHub Action → tests → PR, computed coverage |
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

No API keys are needed for the landing page or the recorded replay at `/arena`. When the arena runtime lands, model keys will be read from environment variables only — never committed.

## Deploy on Cloudflare Pages (free)

1. In the [Cloudflare dashboard](https://dash.cloudflare.com) go to **Workers & Pages → Create → Import a repository** and pick `Iconicrow/agent-arena`.
2. Build command `npm run build`, deploy command `npx wrangler deploy`. The committed `wrangler.jsonc` serves the static export in `out/` as Workers static assets — no OpenNext adapter needed.
3. Deploy — you get an `agent-arena.<your-subdomain>.workers.dev` URL. Every push to `main` then ships to production.

No environment variables are needed for Weeks 0–1. The site is a static export (`output: "export"` in `next.config.ts`); Week 3's API/MCP endpoint runs on Cloudflare Workers alongside it.

## Cost guardrails

A public demo that can spend money needs brakes, designed in from day one:

- Anonymous visitors get seeded specs only, IP rate limits and a cheap model.
- Every run has a hard token/budget cap enforced in code; cost-per-run is displayed on the replay.
- A daily spend ceiling degrades gracefully to a “demo paused” state instead of a surprise bill.
- Bring-your-own-key mode is planned for signed-in users who want real runs on their own keys.

## Built by

[Manish Kumar](https://github.com/Iconicrow) — SDE-2 working on AI-native SDLC and agentic workflows. Agent Arena is that day-job specialism turned into a public, playable showcase, built in the open one week at a time.
