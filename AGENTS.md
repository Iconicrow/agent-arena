# AGENTS.md — working in Agent Arena

Conventions for AI coding agents (and humans) contributing to this repo. Read this before writing code.

## What this project is

Agent Arena: a spec-driven AI software team you can watch. A Markdown spec goes in; agents clarify, design, build, test and review; a real PR and a scored replay come out. It is a public showcase built in weekly slices — each week ends with something clickable. See `README.md` for the pitch and roadmap, `docs/architecture.md` for the system design.

## Stack

- **Next.js (App Router) + TypeScript + Tailwind CSS**, static-exported to Cloudflare Pages (API/MCP on Cloudflare Workers from Week 3). Source in `src/`.
- **LangGraph (Python)** for agent orchestration (Week 2+), in `arena_agent/`, executed by GitHub Actions (`.github/workflows/arena-match.yml`). Provider is env-configured via `arena_agent/providers.py` (OpenAI default; Anthropic/Gemini by settings change only).
- **MCP server** inside the same app at `src/app/api/mcp/route.ts` (Week 3+), Streamable HTTP.
- **Postgres (Neon)** for runs/events/traces/scores; **Upstash** for rate limiting and queues (Week 1+).
- Package manager: **npm**. Scripts: `npm run dev`, `npm run build`, `npm run lint`.

## Spec format

Arena specs are Markdown with YAML front-matter — `title`, `acceptance_criteria`, `constraints`, `non_goals`. The full format is defined in `specs/README.md`; examples in `specs/examples/`. When you change the format, update the format doc, all examples, and any parser/tests in the same change.

## Guardrails (non-negotiable)

1. **No auto-merge.** Agents open PRs; a human approves. Never add autonomous merging, force-pushes to `main`, or direct commits to `main` from arena runs.
2. **Budget caps are code, not vibes.** Every agent run enforces a hard token/cost cap. Never remove or bypass a cap to make a demo work; shrink the demo instead.
3. **Synthetic specs and sandbox repos only.** No employer-internal code, tickets, data or credentials — ever, in specs, fixtures, prompts or screenshots.
4. **Honest failure replay.** Replays show failures, drift and retries as they happened. Never edit a recorded run to look cleaner; a caught failure is a feature.
5. **Coverage is computed, not claimed.** Requirement coverage comes from the traceability matrix (requirement → criterion → change → test). Never let an agent self-report a score.
6. **Secrets stay out of the repo.** Model/API keys come from GitHub Actions secrets, a `GOOGLE_API_KEY` Worker secret, or BYOK per-request headers (never stored/logged) — static assets must never hold a key. Never commit keys, tokens or `.env*` files, and never ask for a key in chat.
7. **Public-demo safety.** Anonymous users get seeded specs, rate limits and a cheap model. No arbitrary repo access without GitHub OAuth sign-in.
8. **No fake claims.** README/landing copy must match what actually works today. Label planned features as planned with their week.

## Working conventions

- Small, reviewable changes. One roadmap slice per PR where possible; link the week/milestone in the PR description.
- Every agent step emits a structured event (see event schema in `docs/architecture.md`) — observability is not a later add-on.
- Keep the agent roster small: Product, Architect, Builder (×2), Tester/Reviewer, Referee. Adding an agent needs a written reason in the PR.
- Tests: `arena_agent/tests/` (offline, fake chat model) gates the agent runtime in CI; eval specs live with the golden set (Week 3+). Don't weaken a gate to pass — fix the run or explain the regression.
- Arena matches write only to the allowlist in `arena_agent/graph.py` (`arena-target/` + `arena-runs/latest.json`) on their own branch and open a PR. The board reads real runs from the PR branch; recorded and real runs are always labelled distinctly.
- UI: dark, polished, no lorem ipsum, no placeholder copy shipped to production.
- Verify before claiming: run `npm run build` and `npm run lint` for app changes, and say plainly if something couldn't be verified.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
