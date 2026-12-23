import Link from "next/link";

const agents = [
  {
    name: "Product",
    role: "Clarifies the spec",
    detail:
      "Reads the spec, flags ambiguities, and asks one-click questions before any code is written. No silent assumptions.",
    accent: "text-amber-300 border-amber-300/30 bg-amber-300/10",
  },
  {
    name: "Architect",
    role: "Designs the change",
    detail:
      "Posts a design with predicted failure modes and maps every acceptance criterion to a planned change and test.",
    accent: "text-sky-300 border-sky-300/30 bg-sky-300/10",
  },
  {
    name: "Builders ×2",
    role: "Write the code",
    detail:
      "Two builders work in parallel isolation. Status cards show exactly which files each one touches, live.",
    accent: "text-emerald-300 border-emerald-300/30 bg-emerald-300/10",
  },
  {
    name: "Tester / Reviewer",
    role: "Attacks the result",
    detail:
      "Generates adversarial cases from the acceptance criteria and flags spec drift — where the code quietly stopped matching the spec.",
    accent: "text-rose-300 border-rose-300/30 bg-rose-300/10",
  },
  {
    name: "Referee",
    role: "Scores the run",
    detail:
      "Requirement coverage computed from the traceability matrix — not self-reported — plus tests, tokens, cost and latency.",
    accent: "text-violet-300 border-violet-300/30 bg-violet-300/10",
  },
];

const roadmap = [
  {
    week: "Week 0",
    title: "Foundations",
    detail: "Repo, spec format, example specs, and this landing page — live before the product exists.",
    status: "Done",
  },
  {
    week: "Week 1",
    title: "The show before the brains",
    detail: "Event schema, arena board and timeline UI replaying a recorded run. Shareable replay links ship first.",
    status: "Live — watch it",
  },
  {
    week: "Week 2",
    title: "One real agent, end to end",
    detail: "Real LangGraph team (provider customisable: OpenAI, Anthropic or Gemini) runs in GitHub Actions: clarify → design → build → real tests → review → referee, output is a real PR. Built and offline-tested; first live run awaits the provider key secret.",
    status: "Built — awaiting first run",
  },
  {
    week: "Week 3",
    title: "MCP + evals",
    detail: "An MCP endpoint so Copilot or Claude can drive the arena, plus a golden-spec eval suite gated in CI.",
    status: "Planned",
  },
  {
    week: "Week 4",
    title: "Launch",
    detail: "60-second demo, architecture diagram, published eval results and cost-per-run. Then the weekly lab rhythm begins.",
    status: "Planned",
  },
];

const scoreboard = [
  { label: "Requirement coverage", value: "computed, not claimed" },
  { label: "Tests", value: "adversarial, from the spec" },
  { label: "Cost per run", value: "capped & displayed" },
  { label: "Latency", value: "per agent, per step" },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-500/20 font-mono text-sm font-bold text-violet-300 ring-1 ring-violet-400/40">
            AA
          </span>
          <span className="font-semibold tracking-tight">Agent Arena</span>
          <span className="hidden rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-xs text-zinc-400 sm:inline">
            Week 2 real-match runtime built · building in public
          </span>
        </div>
        <a
          href="https://github.com/Iconicrow/agent-arena"
          className="rounded-full border border-zinc-800 bg-zinc-900 px-4 py-2 text-sm text-zinc-200 transition hover:border-zinc-600 hover:text-white"
        >
          GitHub ↗
        </a>
      </header>

      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(139,92,246,0.18),transparent)]"
        />
        <div className="relative mx-auto w-full max-w-6xl px-6 pt-16 pb-20 text-center sm:pt-24">
          <p className="font-mono text-xs tracking-[0.25em] text-violet-300 uppercase">
            Spec-driven AI software team
          </p>
          <h1 className="mx-auto mt-5 max-w-3xl text-4xl font-bold tracking-tight text-balance sm:text-6xl">
            Give a spec to an AI team.
            <span className="bg-gradient-to-r from-violet-300 via-sky-300 to-emerald-300 bg-clip-text text-transparent">
              {" "}
              Watch them build it.
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
            Agent Arena turns a product spec into a visible match: agents clarify,
            design, build, test and review — and you get a real pull request plus a
            replay showing requirement coverage, cost and every decision they made.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/arena"
              className="rounded-full bg-violet-500 px-6 py-3 text-sm font-semibold text-white transition hover:bg-violet-400"
            >
              ▶ Watch a recorded match
            </Link>
            <Link
              href="/arena/live"
              className="rounded-full bg-emerald-500 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-400"
            >
              ▶ Run your own spec live
            </Link>
            <a
              href="#how-it-works"
              className="rounded-full border border-zinc-800 bg-zinc-900 px-6 py-3 text-sm font-semibold text-zinc-200 transition hover:border-zinc-600 hover:text-white"
            >
              See how a match works
            </a>
            <a
              href="https://github.com/Iconicrow/agent-arena/tree/main/specs"
              className="rounded-full border border-zinc-800 bg-zinc-900 px-6 py-3 text-sm font-semibold text-zinc-200 transition hover:border-zinc-600 hover:text-white"
            >
              Read the example specs
            </a>
          </div>

          <dl className="mx-auto mt-14 grid max-w-4xl grid-cols-2 gap-3 text-left lg:grid-cols-4">
            {scoreboard.map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-zinc-800 bg-zinc-900/60 px-4 py-3"
              >
                <dt className="text-xs tracking-wide text-zinc-500 uppercase">
                  {item.label}
                </dt>
                <dd className="mt-1 text-sm font-medium text-zinc-100">{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section id="how-it-works" className="mx-auto w-full max-w-6xl px-6 py-16">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Five agents. One spec. No silent assumptions.
        </h2>
        <p className="mt-3 max-w-2xl text-zinc-400">
          Most coding agents are a black box with a chat window. The arena makes the
          whole team visible — every clarification, design choice, file touched and
          drift caught lands on the replay timeline.
        </p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {agents.map((agent) => (
            <article
              key={agent.name}
              className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5"
            >
              <span
                className={`inline-block rounded-full border px-2.5 py-0.5 font-mono text-xs ${agent.accent}`}
              >
                {agent.name}
              </span>
              <h3 className="mt-3 font-semibold">{agent.role}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{agent.detail}</p>
            </article>
          ))}
          <article className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-950 p-5">
            <span className="inline-block rounded-full border border-zinc-700 px-2.5 py-0.5 font-mono text-xs text-zinc-300">
              You
            </span>
            <h3 className="mt-3 font-semibold">The human gate</h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              Agents never auto-merge. You answer clarifying questions, read the
              replay, and approve the PR — or send the team back in.
            </p>
          </article>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-6 py-16">
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              The spec is the rulebook
            </h2>
            <p className="mt-3 leading-relaxed text-zinc-400">
              Every match starts from a Markdown spec with YAML front-matter:
              acceptance criteria, constraints and explicit non-goals. The referee
              scores against that file — requirement by requirement — so &ldquo;the
              agent said it was done&rdquo; is never the evidence.
            </p>
            <ul className="mt-6 space-y-3 text-sm text-zinc-300">
              <li className="flex gap-3">
                <span className="text-emerald-300">✓</span>
                Traceability matrix: requirement → criterion → code change → test
              </li>
              <li className="flex gap-3">
                <span className="text-emerald-300">✓</span>
                Seeded spec-drift cases in the eval set — caught drift is the demo
              </li>
              <li className="flex gap-3">
                <span className="text-emerald-300">✓</span>
                Hard per-run budget cap; cost shown on every replay
              </li>
              <li className="flex gap-3">
                <span className="text-emerald-300">✓</span>
                MCP endpoint planned, so your own agent can enter the arena
              </li>
            </ul>
          </div>
          <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80">
            <div className="flex items-center gap-2 border-b border-zinc-800 px-4 py-3">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-400/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-300/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-300/70" />
              <span className="ml-2 font-mono text-xs text-zinc-500">
                specs/examples/01-rate-limiting.md
              </span>
            </div>
            <pre className="overflow-x-auto p-5 font-mono text-[13px] leading-relaxed text-zinc-300">
{`---
title: Rate-limit the public API
acceptance_criteria:
  - 100 requests/min per API key
  - 429 + Retry-After beyond the limit
  - limits are per-key, not global
constraints:
  - no new infrastructure
  - p95 latency overhead < 5ms
non_goals:
  - billing or quota tiers
---

# Rate-limit the public API

Protect the public API from a single
noisy key without punishing everyone
else. Tests must prove per-key
isolation, not just the happy path.`}
            </pre>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-6 py-16">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Built in public, week by week
        </h2>
        <p className="mt-3 max-w-2xl text-zinc-400">
          Weeks 0–1 are live and the Week 2 LangGraph runtime is built: the board now has a Real match tab beside the recorded replay, and the first real run lands as soon as the provider key secret is set —
          each week ends with something you can click, not a promise.
        </p>
        <ol className="mt-10 space-y-3">
          {roadmap.map((step) => (
            <li
              key={step.week}
              className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 sm:flex-row sm:items-center sm:gap-6"
            >
              <span className="w-20 shrink-0 font-mono text-sm text-violet-300">
                {step.week}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold">{step.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-zinc-400">{step.detail}</p>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs ${
                  step.status.startsWith("Live") || step.status === "Done"
                    ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-300"
                    : "border-zinc-800 text-zinc-500"
                }`}
              >
                {step.status}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <footer className="border-t border-zinc-900">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-3 px-6 py-8 text-sm text-zinc-500 sm:flex-row sm:items-center">
          <p>
            Agent Arena — a spec-driven AI showcase by{" "}
            <a
              href="https://github.com/Iconicrow"
              className="text-zinc-300 underline-offset-4 hover:underline"
            >
              Manish Kumar
            </a>
            . Synthetic specs and a sandbox repo only; failures shown honestly in
            every replay.
          </p>
          <a
            href="https://github.com/Iconicrow/agent-arena"
            className="shrink-0 text-zinc-300 underline-offset-4 hover:underline"
          >
            Source on GitHub ↗
          </a>
        </div>
      </footer>
    </main>
  );
}
