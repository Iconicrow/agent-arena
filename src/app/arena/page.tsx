"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AGENT_LABELS,
  computeScoreboard,
  type AgentRole,
  type ArenaEvent,
} from "@/lib/events";
import { recordedRun } from "@/lib/recorded-run";
import { fetchLatestRealRun } from "@/lib/real-run";
import type { ArenaRun } from "@/lib/events";

type RunMode = "recorded" | "real";
const STEP_MS = 1800;

const AGENTS: { role: AgentRole; blurb: string; accent: string }[] = [
  { role: "product", blurb: "Clarifies the spec", accent: "text-amber-300 border-amber-300/30 bg-amber-300/10" },
  { role: "architect", blurb: "Designs the change", accent: "text-sky-300 border-sky-300/30 bg-sky-300/10" },
  { role: "builder-1", blurb: "Writes the code", accent: "text-emerald-300 border-emerald-300/30 bg-emerald-300/10" },
  { role: "builder-2", blurb: "Writes the code", accent: "text-emerald-300 border-emerald-300/30 bg-emerald-300/10" },
  { role: "tester-reviewer", blurb: "Attacks the result", accent: "text-rose-300 border-rose-300/30 bg-rose-300/10" },
  { role: "referee", blurb: "Scores the run", accent: "text-violet-300 border-violet-300/30 bg-violet-300/10" },
  { role: "human", blurb: "The human gate", accent: "text-zinc-200 border-zinc-600/40 bg-zinc-700/20" },
];

function formatMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function agentStatus(run: ArenaRun, role: AgentRole, step: number): string {
  const mine = run.events.filter((e) => e.agent === role);
  const played = mine.filter((e) => e.seq <= step);
  if (played.length === 0) return "waiting";
  if (played.length === mine.length) return "done";
  return step === played[played.length - 1].seq ? "acting now" : "done for now";
}

export default function ArenaPage() {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<RunMode>("recorded");
  const [realRun, setRealRun] = useState<ArenaRun | null>(null);
  const [realState, setRealState] = useState<"idle" | "loading" | "none" | "ready">("idle");
  const run = mode === "real" && realRun ? realRun : recordedRun;
  const totalSteps = run.events.length;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Restore step from a shared link: /arena#step=12
  // (external system = URL hash; runs once after mount)
  const loadReal = useCallback(async () => {
    setRealState("loading");
    try {
      const fetched = await fetchLatestRealRun();
      if (fetched) {
        setRealRun(fetched);
        setRealState("ready");
        return fetched;
      }
    } catch {
      // fall through to the honest empty state
    }
    setRealState("none");
    return null;
  }, []);

  useEffect(() => {
    const hash = window.location.hash;
    const stepMatch = hash.match(/step=(\d+)/);
    const wantsReal = /run=real/.test(hash);
    if (wantsReal) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMode("real");
      void loadReal().then((fetched) => {
        if (fetched && stepMatch) {
          const n = Math.min(fetched.events.length, Math.max(0, parseInt(stepMatch[1], 10)));
          setStep(n);
          if (n > 0) setSelectedSeq(n);
        }
      });
    } else if (stepMatch) {
      const n = Math.min(recordedRun.events.length, Math.max(0, parseInt(stepMatch[1], 10)));
      setStep(n);
      if (n > 0) setSelectedSeq(n);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goTo = useCallback(
    (n: number) => {
      const clamped = Math.min(totalSteps, Math.max(0, n));
      setStep(clamped);
      setSelectedSeq(clamped > 0 ? clamped : null);
      window.history.replaceState(
        null,
        "",
        mode === "real" ? `#run=real&step=${clamped}` : `#step=${clamped}`,
      );
    },
    [mode, totalSteps],
  );

  const switchMode = (next: RunMode) => {
    setPlaying(false);
    setMode(next);
    setStep(0);
    setSelectedSeq(null);
    window.history.replaceState(null, "", next === "real" ? "#run=real&step=0" : "#step=0");
    if (next === "real" && realState === "idle") void loadReal();
  };

  useEffect(() => {
    if (!playing) return;
    if (step >= totalSteps) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPlaying(false);
      return;
    }
    timer.current = setTimeout(() => goTo(step + 1), STEP_MS / speed);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [playing, step, speed, goTo, totalSteps]);

  const score = useMemo(() => computeScoreboard(run, step), [run, step]);
  const current: ArenaEvent | null = step > 0 ? run.events[step - 1] : null;
  const selected: ArenaEvent | null =
    selectedSeq !== null ? run.events[selectedSeq - 1] : current;

  const copyLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}${mode === "real" ? `#run=real&step=${step}` : `#step=${step}`}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this replay link:", url);
    }
  };

  const btn =
    "rounded-full border border-zinc-800 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-600 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400 disabled:opacity-40 disabled:hover:border-zinc-800";

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6">
        <Link href="/" className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-500/20 font-mono text-sm font-bold text-violet-300 ring-1 ring-violet-400/40">
            AA
          </span>
          <span className="font-semibold tracking-tight">Agent Arena</span>
        </Link>
        <a
          href="https://github.com/Iconicrow/agent-arena"
          className="rounded-full border border-zinc-800 bg-zinc-900 px-4 py-2 text-sm text-zinc-200 transition hover:border-zinc-600 hover:text-white"
        >
          GitHub ↗
        </a>
      </header>

      <section className="mx-auto w-full max-w-6xl px-6 pb-16">
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-mono text-xs tracking-[0.25em] text-violet-300 uppercase">
            {mode === "real"
              ? "Real LangGraph match · Week 2"
              : "Recorded match · Week 1 replay"}
          </p>
          <div className="flex rounded-full border border-zinc-800 bg-zinc-900 p-1" role="tablist" aria-label="Choose match">
            {(
              [
                ["recorded", "Recorded match"],
                ["real", "Real LangGraph match"],
              ] as [RunMode, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                onClick={() => switchMode(value)}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-violet-400 ${
                  mode === value ? "bg-violet-500 text-white" : "text-zinc-300 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <Link
            href="/arena/live"
            className="rounded-full bg-emerald-500 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-emerald-400"
          >
            ▶ Live — run your own spec
          </Link>
          {mode === "real" && realRun?.prUrl && (
            <a
              href={realRun.prUrl}
              className="rounded-full border border-emerald-300/40 bg-emerald-300/10 px-4 py-1.5 text-sm font-medium text-emerald-200 transition hover:border-emerald-300"
            >
              Pull request from this run ↗
            </a>
          )}
        </div>
        {mode === "real" && realState !== "ready" && (
          <div className="mt-6 rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/60 p-5 text-sm leading-relaxed text-zinc-300">
            {realState === "loading" ? (
              <p>Looking for the latest real match on GitHub…</p>
            ) : (
              <>
                <p className="font-semibold text-zinc-100">No real match has run yet — honestly.</p>
                <p className="mt-2 text-zinc-400">
                  The LangGraph team is built and tested; it runs in GitHub Actions
                  (provider customisable: OpenAI, Anthropic or Gemini) and opens a
                  pull request from its own branch. Add the provider key as a
                  GitHub Actions secret, trigger the{" "}
                  <a className="text-violet-300 underline-offset-4 hover:underline" href="https://github.com/Iconicrow/agent-arena/actions/workflows/arena-match.yml">
                    arena-match workflow
                  </a>
                  , and this tab will show that real run — labelled REAL, next to
                  the recorded replay, which stays available above.
                </p>
              </>
            )}
          </div>
        )}
        <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
          {run.specTitle}
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-zinc-400">
          Spec:{" "}
          <a
            className="font-mono text-zinc-300 underline-offset-4 hover:underline"
            href={`https://github.com/Iconicrow/agent-arena/blob/main/${run.specPath}`}
          >
            {run.specPath}
          </a>
          . {run.note}
        </p>

        {!(mode === "real" && !realRun) && (
          <>
        {/* Scoreboard */}
        <dl
          aria-label="Scoreboard"
          className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-5"
        >
          {[
            {
              label: "Requirement coverage",
              value: `${score.coveredRequirements}/${score.totalRequirements} · ${score.coveragePct}%`,
            },
            {
              label: "Tests (latest runs)",
              value:
                score.testsTotal === 0
                  ? "—"
                  : `${score.testsPassed} passed · ${score.testsFailed} failed`,
            },
            { label: "Tokens", value: score.totalTokens.toLocaleString() },
            {
              label: "Cost so far",
              value: `$${score.totalCostUsd.toFixed(4)} / $${run.budgetCapUsd.toFixed(2)} cap`,
            },
            { label: "Agent latency", value: formatMs(score.totalLatencyMs) },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-2xl border border-zinc-800 bg-zinc-900/60 px-4 py-3"
            >
              <dt className="text-xs tracking-wide text-zinc-500 uppercase">
                {item.label}
              </dt>
              <dd className="mt-1 font-mono text-sm font-medium text-zinc-100">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>

        {/* Controls */}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="rounded-full bg-violet-500 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
            onClick={() => {
              if (!playing && step >= totalSteps) goTo(0);
              setPlaying((p) => !p);
            }}
            aria-label={playing ? "Pause replay" : "Play replay"}
          >
            {playing ? "❚❚ Pause" : step >= totalSteps ? "↺ Replay" : "▶ Play"}
          </button>
          <button type="button" className={btn} onClick={() => { setPlaying(false); goTo(step - 1); }} disabled={step === 0} aria-label="Previous step">
            ← Step
          </button>
          <button type="button" className={btn} onClick={() => { setPlaying(false); goTo(step + 1); }} disabled={step >= totalSteps} aria-label="Next step">
            Step →
          </button>
          <label className="flex items-center gap-2 text-sm text-zinc-400">
            Speed
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="rounded-full border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-200 focus-visible:outline-2 focus-visible:outline-violet-400"
              aria-label="Playback speed"
            >
              {[0.5, 1, 2, 4].map((s) => (
                <option key={s} value={s}>
                  {s}×
                </option>
              ))}
            </select>
          </label>
          <button type="button" className={btn} onClick={copyLink}>
            {copied ? "Link copied ✓" : "Copy link to this step"}
          </button>
          <span className="font-mono text-sm text-zinc-500" aria-live="polite">
            step {step} / {totalSteps}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={totalSteps}
          step={1}
          value={step}
          onChange={(e) => {
            setPlaying(false);
            goTo(Number(e.target.value));
          }}
          aria-label="Scrub replay"
          className="mt-4 w-full accent-violet-400"
        />

        {/* Agent board */}
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {AGENTS.map(({ role, blurb, accent }) => {
            const status = agentStatus(run, role, step);
            const acting = current?.agent === role;
            return (
              <article
                key={role}
                className={`rounded-2xl border bg-zinc-900/60 p-4 transition ${
                  acting
                    ? "border-violet-400/60 ring-1 ring-violet-400/40"
                    : "border-zinc-800"
                }`}
              >
                <span className={`inline-block rounded-full border px-2.5 py-0.5 font-mono text-xs ${accent}`}>
                  {AGENT_LABELS[role]}
                </span>
                <p className="mt-2 text-sm text-zinc-400">{blurb}</p>
                <p className="mt-2 font-mono text-xs text-zinc-500">
                  {acting ? "● acting now" : status}
                </p>
              </article>
            );
          })}
          <article className="rounded-2xl border border-dashed border-zinc-800 p-4">
            <p className="font-mono text-xs text-zinc-500">TRACEABILITY</p>
            <ul className="mt-2 space-y-1 text-xs text-zinc-400">
              {run.requirements.map((r) => (
                <li key={r.id} className="flex gap-2">
                  <span className={r.coveredAtSeq <= step ? "text-emerald-300" : "text-zinc-600"}>
                    {r.coveredAtSeq <= step ? "✓" : "○"}
                  </span>
                  <span>
                    <span className="font-mono text-zinc-300">{r.id}</span> {r.criterion}
                  </span>
                </li>
              ))}
            </ul>
          </article>
        </div>

        <div className="mt-8 grid items-start gap-6 lg:grid-cols-2">
          {/* Timeline */}
          <ol aria-label="Event timeline" className="space-y-2">
            {run.events.map((event) => {
              const played = event.seq <= step;
              const isCurrent = event.seq === step;
              return (
                <li key={event.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      goTo(event.seq);
                    }}
                    aria-current={isCurrent ? "step" : undefined}
                    className={`w-full rounded-2xl border p-4 text-left transition focus-visible:outline-2 focus-visible:outline-violet-400 ${
                      isCurrent
                        ? "border-violet-400/60 bg-violet-500/10"
                        : played
                          ? "border-zinc-800 bg-zinc-900/60 hover:border-zinc-600"
                          : "border-zinc-900 bg-zinc-950 opacity-50 hover:opacity-80"
                    }`}
                  >
                    <span className="flex flex-wrap items-center gap-2 font-mono text-xs text-zinc-500">
                      <span>#{event.seq}</span>
                      <span>{AGENT_LABELS[event.agent]}</span>
                      <span>· {event.kind}</span>
                      <span>· +{formatMs(event.offsetMs)}</span>
                      {event.flagged && (
                        <span className="rounded-full border border-rose-300/40 bg-rose-300/10 px-2 py-0.5 text-rose-300">
                          flagged
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block font-medium text-zinc-100">
                      {event.title}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          {/* Inspector */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 lg:sticky lg:top-6">
            {selected ? (
              <>
                <p className="font-mono text-xs text-zinc-500">
                  #{selected.seq} · {AGENT_LABELS[selected.agent]} · {selected.kind} · +
                  {formatMs(selected.offsetMs)}
                </p>
                <h2 className="mt-2 text-lg font-semibold">{selected.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  {selected.detail}
                </p>
                {selected.files && (
                  <div className="mt-4">
                    <h3 className="text-xs tracking-wide text-zinc-500 uppercase">Files touched</h3>
                    <ul className="mt-1 space-y-1 font-mono text-xs text-zinc-300">
                      {selected.files.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {selected.toolCalls && (
                  <div className="mt-4">
                    <h3 className="text-xs tracking-wide text-zinc-500 uppercase">Tool calls</h3>
                    <ul className="mt-1 space-y-1 font-mono text-xs text-zinc-300">
                      {selected.toolCalls.map((t) => (
                        <li key={t.name}>
                          {t.name} <span className="text-zinc-500">— {t.detail}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  {selected.tokens && (
                    <div>
                      <dt className="text-xs text-zinc-500 uppercase">Tokens</dt>
                      <dd className="font-mono">
                        {selected.tokens.input.toLocaleString()} in ·{" "}
                        {selected.tokens.output.toLocaleString()} out
                      </dd>
                    </div>
                  )}
                  {selected.costUsd !== undefined && (
                    <div>
                      <dt className="text-xs text-zinc-500 uppercase">Cost</dt>
                      <dd className="font-mono">${selected.costUsd.toFixed(4)}</dd>
                    </div>
                  )}
                  {selected.latencyMs !== undefined && selected.latencyMs > 0 && (
                    <div>
                      <dt className="text-xs text-zinc-500 uppercase">Latency</dt>
                      <dd className="font-mono">{formatMs(selected.latencyMs)}</dd>
                    </div>
                  )}
                  {selected.tests && (
                    <div>
                      <dt className="text-xs text-zinc-500 uppercase">Tests</dt>
                      <dd className="font-mono">
                        {selected.tests.passed}/{selected.tests.total} passed
                        {selected.tests.failed > 0 && ` · ${selected.tests.failed} failed`}
                      </dd>
                    </div>
                  )}
                </dl>
                {selected.requirementRefs && (
                  <p className="mt-4 text-xs text-zinc-500">
                    Traces to:{" "}
                    {selected.requirementRefs.map((r) => (
                      <span
                        key={r}
                        className="mr-1 rounded-full border border-zinc-700 px-2 py-0.5 font-mono text-zinc-300"
                      >
                        {r}
                      </span>
                    ))}
                  </p>
                )}
              </>
            ) : (
              <>
                <h2 className="text-lg font-semibold">Press play</h2>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  {mode === "real"
                    ? "A real LangGraph match: clarify, design, build, real tests, review and a computed scoreboard — ending at the human gate with its pull request. Scrub, step, or click any event to inspect it."
                    : "Sixteen recorded steps: two clarifying questions, a design with a traceability matrix, two builders, adversarial tests, one caught spec drift, and a computed scoreboard. Scrub, step, or click any event to inspect it — then copy a link straight to that step."}
                </p>
              </>
            )}
          </div>
        </div>
          </>
        )}
      </section>
    </main>
  );
}
