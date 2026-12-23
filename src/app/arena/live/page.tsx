"use client";

/**
 * Live match (v2): the user defines the spec on the site — no git.
 *
 * Flow: Product clarifies (pause for your answers) → Architect design +
 * traceability → Builder code+tests → tests really execute in a
 * sandboxed browser worker → one fix loop if red → Reviewer drift
 * check → Referee scoreboard computed from events.
 *
 * Each agent step is one POST /api/step (Cloudflare Worker → Gemini);
 * events land on the board as they complete. BYOK: your key lives in
 * sessionStorage, is sent per-step, and is never stored server-side.
 * Caps in code: max 8 model calls, budget cap checked before each
 * call, spec size capped server-side.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AGENT_LABELS,
  computeScoreboard,
  type AgentRole,
  type ArenaEvent,
  type ArenaRun,
  type Requirement,
} from "@/lib/events";
import { runGeneratedTests, type TestOutcome } from "@/lib/run-tests";

const DEFAULT_SPEC = `Title: Rate-limit the public API

Acceptance criteria:
- Each API key may make at most 100 requests per rolling minute
- Requests beyond the limit receive HTTP 429 with a Retry-After header (positive seconds)
- Limits are per API key — one noisy key never blocks another
- Requests without an API key receive HTTP 401

Constraints: no new infrastructure; existing response shapes unchanged.
Non-goals: billing/tiers, IP-based limiting, admin UI.`;

const MAX_CALLS = 8;
type Phase = "idle" | "clarifying" | "awaiting-answers" | "running" | "done" | "error";

interface StepResponse {
  result: Record<string, unknown>;
  tokens: { input: number; output: number };
  costUsd: number;
  latencyMs: number;
  keySource: string;
}

export default function LiveArenaPage() {
  const [spec, setSpec] = useState(DEFAULT_SPEC);
  const [model, setModel] = useState("gemini-3.5-flash-lite");
  const [budget, setBudget] = useState(0.5);
  const [apiKey, setApiKey] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [questions, setQuestions] = useState<{ question: string; recommended: string }[]>([]);
  const [answers, setAnswers] = useState<string[]>([]);
  const [events, setEvents] = useState<ArenaEvent[]>([]);
  const [requirements, setRequirements] = useState<Requirement[]>([]);
  const [acting, setActing] = useState<AgentRole | null>(null);
  const [history, setHistory] = useState<ArenaRun[]>([]);
  const startedAt = useRef(0);
  const calls = useRef(0);
  const spent = useRef(0);

  useEffect(() => {
    // external systems = session/local storage; runs once after mount
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setApiKey(sessionStorage.getItem("arena-byok") ?? "");
    try {
      setHistory(JSON.parse(localStorage.getItem("arena-live-history") ?? "[]"));
    } catch { /* ignore */ }
  }, []);

  const run: ArenaRun = useMemo(
    () => ({
      id: "live",
      specPath: "(your spec, defined on this page)",
      specTitle: "Live match — your spec",
      kind: "real",
      recorded: false,
      note: "Live run in your browser: real model calls via the Arena Worker, tests executed in a sandboxed worker.",
      provider: "gemini",
      model,
      budgetCapUsd: budget,
      requirements,
      events,
    }),
    [events, requirements, model, budget],
  );
  const score = computeScoreboard(run, events.length);

  const push = (e: Omit<ArenaEvent, "id" | "seq" | "offsetMs">) =>
    setEvents((prev) => [
      ...prev,
      {
        ...e,
        id: `evt-${String(prev.length + 1).padStart(2, "0")}`,
        seq: prev.length + 1,
        offsetMs: Date.now() - startedAt.current,
      },
    ]);

  async function step(role: string, context: string): Promise<StepResponse> {
    if (calls.current >= MAX_CALLS) throw new Error(`Call cap reached (${MAX_CALLS})`);
    if (spent.current >= budget) throw new Error(`Budget cap reached ($${budget})`);
    calls.current += 1;
    const res = await fetch("/api/step", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(apiKey ? { "x-arena-key": apiKey } : {}),
      },
      body: JSON.stringify({ role, model, spec, context }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? `Step failed (${res.status})`);
    spent.current += data.costUsd ?? 0;
    return data as StepResponse;
  }

  async function start() {
    setError("");
    setEvents([]);
    setRequirements([]);
    calls.current = 0;
    spent.current = 0;
    startedAt.current = Date.now();
    if (apiKey) sessionStorage.setItem("arena-byok", apiKey);
    setPhase("clarifying");
    setActing("product");
    try {
      const s = await step("product", "");
      const qs = (s.result.questions as typeof questions) ?? [];
      push({
        agent: "product", kind: "clarify",
        title: qs.length ? `Spec read — ${qs.length} clarifying question(s)` : "Spec read — no ambiguities",
        detail: qs.map((q, i) => `${i + 1}. ${q.question}\n   Recommended: ${q.recommended}`).join("\n") || "The spec is unambiguous enough to build.",
        tokens: s.tokens, costUsd: s.costUsd, latencyMs: s.latencyMs,
      });
      setActing(null);
      if (qs.length) {
        setQuestions(qs);
        setAnswers(qs.map((q) => q.recommended));
        setPhase("awaiting-answers");
      } else {
        await build("");
      }
    } catch (e) {
      setActing(null);
      setPhase("error");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function build(answerText: string) {
    setPhase("running");
    try {
      if (answerText) {
        push({ agent: "human", kind: "human-answer", title: "You answered the clarifying questions", detail: answerText });
      }
      setActing("architect");
      const arch = await step("architect", `Human answers:\n${answerText || "(none needed)"}`);
      const reqs = ((arch.result.requirements as Requirement[]) ?? []).map((r) => ({
        ...r, coveredAtSeq: 999,
      }));
      setRequirements(reqs);
      push({
        agent: "architect", kind: "design",
        title: "Design + traceability matrix",
        detail: `${arch.result.design ?? ""}\n\n${reqs.map((r) => `${r.id}: ${r.criterion} → ${r.plannedChange} → test: ${r.plannedTest}`).join("\n")}`,
        requirementRefs: reqs.map((r) => r.id),
        tokens: arch.tokens, costUsd: arch.costUsd, latencyMs: arch.latencyMs,
      });

      let context = `Human answers:\n${answerText}\n\nDesign:\n${arch.result.design}\n\nRequirements:\n${JSON.stringify(reqs)}`;
      let outcome: TestOutcome | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        setActing("builder-1");
        const built = await step("builder", context);
        const code = String(built.result.code ?? "");
        const testCode = String(built.result.testCode ?? "");
        push({
          agent: "builder-1", kind: "build",
          title: attempt ? "Builder fix attempt" : "Builder: module + tests written",
          detail: `${built.result.summary ?? ""}\n\n\`\`\`js\n${code}\n\`\`\`\n\nTests:\n\`\`\`js\n${testCode}\n\`\`\``,
          files: ["sandbox/module.js", "sandbox/module.test.js"],
          tokens: built.tokens, costUsd: built.costUsd, latencyMs: built.latencyMs,
        });
        setActing("tester-reviewer");
        outcome = await runGeneratedTests(code, testCode);
        const testSeq = events.length + 1; // seq this event will get is approximate; coverage set below
        push({
          agent: "tester-reviewer", kind: "test",
          title: outcome.error
            ? "Test execution error"
            : outcome.failed === 0
              ? `Real test suite green (${outcome.passed}/${outcome.total})`
              : `Tests red (${outcome.passed}/${outcome.total} passed)`,
          detail: outcome.error ?? (outcome.failures.join("\n") || "All generated tests passed in the sandboxed browser worker."),
          tests: { passed: outcome.passed, failed: outcome.failed, total: outcome.total },
          flagged: Boolean(outcome.error) || outcome.failed > 0,
        });
        if (!outcome.error && outcome.failed === 0 && outcome.total > 0) {
          setRequirements((prev) => prev.map((r) => ({ ...r, coveredAtSeq: testSeq })));
          context += `\n\nCode:\n${code}\n\nTest results: ${outcome.passed}/${outcome.total} passed.`;
          break;
        }
        context += `\n\nPrevious code:\n${code}\n\nPrevious tests:\n${testCode}\n\nTest failures to fix:\n${outcome.error ?? outcome.failures.join("\n")}\nFix the code (or a wrong test) and return the full module + tests again.`;
        if (attempt === 1) context += `\n\nFinal test results: ${outcome.passed}/${outcome.total} passed.`;
      }

      setActing("tester-reviewer");
      const review = await step("reviewer", context);
      push({
        agent: "tester-reviewer", kind: "review",
        title: review.result.drift ? "Reviewer: spec drift found" : "Reviewer: no spec drift",
        detail: String(review.result.findings ?? ""),
        flagged: Boolean(review.result.drift),
        tokens: review.tokens, costUsd: review.costUsd, latencyMs: review.latencyMs,
      });
      setActing("referee");
      push({
        agent: "referee", kind: "score",
        title: "Referee scoreboard (computed, not claimed)",
        detail: `Coverage and totals below are computed from the traceability matrix, real test execution and provider-reported tokens. Model calls: ${calls.current}/${MAX_CALLS}. Estimated cost: $${spent.current.toFixed(4)} of $${budget} cap.`,
      });
      push({
        agent: "human", kind: "human-answer",
        title: "Human gate: your call",
        detail: "Nothing was merged or committed anywhere. Copy the code from the Builder step, or run a new spec. The GitHub Actions path remains available when you want a real PR.",
      });
      setActing(null);
      setPhase("done");
      setEvents((finalEvents) => {
        const finished: ArenaRun = { ...run, events: finalEvents, ranAt: new Date().toISOString() };
        setHistory((h) => {
          const next = [finished, ...h].slice(0, 10);
          localStorage.setItem("arena-live-history", JSON.stringify(next));
          return next;
        });
        return finalEvents;
      });
    } catch (e) {
      setActing(null);
      setPhase("error");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const inputCls = "w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-violet-400 focus:outline-none";

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6">
        <Link href="/" className="font-semibold tracking-tight">Agent Arena</Link>
        <nav className="flex gap-2 text-sm">
          <Link href="/arena" className="rounded-full border border-zinc-800 bg-zinc-900 px-4 py-2 hover:border-zinc-600">Recorded / Real replay</Link>
          <span className="rounded-full bg-violet-500 px-4 py-2 font-medium text-white">Live — your spec</span>
        </nav>
      </header>

      <section className="mx-auto w-full max-w-6xl px-6 pb-16">
        <p className="font-mono text-xs tracking-[0.25em] text-emerald-300 uppercase">Live match · you define the spec · no git</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Run the team on your spec</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-zinc-400">
          Real model calls, streamed step by step onto the board. Tests really execute in a
          sandboxed worker in your browser. Bring your own Gemini key — it stays in this tab
          (sessionStorage), is sent per step to the Arena Worker, and is never stored server-side.
          Caps: {MAX_CALLS} model calls, your budget cap checked before every call.
        </p>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_320px]">
          <div>
            <label className="text-sm font-medium" htmlFor="spec">Your spec</label>
            <textarea id="spec" value={spec} onChange={(e) => setSpec(e.target.value)} rows={14}
              className={`${inputCls} mt-2 font-mono`} maxLength={6000} />
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <label className="text-sm">Model
                <select value={model} onChange={(e) => setModel(e.target.value)} className={`${inputCls} mt-1`}>
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (cheap)</option>
                  <option value="gemini-3.8-flash">gemini-3.8-flash</option>
                </select>
              </label>
              <label className="text-sm">Budget cap (USD)
                <select value={budget} onChange={(e) => setBudget(Number(e.target.value))} className={`${inputCls} mt-1`}>
                  <option value={0.1}>$0.10</option><option value={0.5}>$0.50</option><option value={1}>$1.00</option>
                </select>
              </label>
              <label className="text-sm">Your Gemini key (BYOK)
                <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)}
                  placeholder="AIza… (this tab only)" autoComplete="off" className={`${inputCls} mt-1`} />
              </label>
            </div>
            <button type="button" onClick={start} disabled={phase === "clarifying" || phase === "running"}
              className="mt-5 rounded-full bg-violet-500 px-6 py-3 font-medium text-white transition hover:bg-violet-400 disabled:opacity-40">
              {phase === "clarifying" || phase === "running" ? "Match running…" : "▶ Run live match"}
            </button>
            {error && <p className="mt-4 rounded-xl border border-rose-400/40 bg-rose-400/10 p-4 text-sm text-rose-200">{error}</p>}

            {phase === "awaiting-answers" && (
              <div className="mt-6 rounded-2xl border border-amber-300/30 bg-amber-300/5 p-5">
                <h2 className="font-semibold">Product agent asks — your answers</h2>
                {questions.map((q, i) => (
                  <label key={i} className="mt-4 block text-sm">{q.question}
                    <input value={answers[i] ?? ""} onChange={(e) =>
                      setAnswers((a) => a.map((v, j) => (j === i ? e.target.value : v)))}
                      className={`${inputCls} mt-1`} />
                  </label>
                ))}
                <button type="button" className="mt-5 rounded-full bg-emerald-500 px-6 py-2.5 font-medium text-white hover:bg-emerald-400"
                  onClick={() => build(questions.map((q, i) => `Q: ${q.question}\nA: ${answers[i]}`).join("\n"))}>
                  Answer &amp; build →
                </button>
              </div>
            )}
          </div>

          <aside className="space-y-3">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {[
                ["Coverage", `${score.coveredRequirements}/${score.totalRequirements} · ${score.coveragePct}%`],
                ["Tests", score.testsTotal ? `${score.testsPassed} passed · ${score.testsFailed} failed` : "—"],
                ["Tokens", score.totalTokens.toLocaleString()],
                ["Cost", `$${score.totalCostUsd.toFixed(4)} / $${budget}`],
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                  <dt className="text-zinc-400">{label}</dt><dd className="mt-1 font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-sm">
              <h2 className="font-semibold">Team</h2>
              <ul className="mt-2 space-y-1 text-zinc-300">
                {(Object.keys(AGENT_LABELS) as AgentRole[]).filter((r) => r !== "builder-2").map((r) => (
                  <li key={r} className="flex justify-between">
                    <span>{AGENT_LABELS[r]}</span>
                    <span className={acting === r ? "text-emerald-300" : "text-zinc-500"}>
                      {acting === r ? "acting now…" : events.some((e) => e.agent === r) ? "done" : "waiting"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            {history.length > 0 && (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-sm">
                <h2 className="font-semibold">Your past live runs (this browser)</h2>
                <ul className="mt-2 space-y-1 text-zinc-400">
                  {history.map((h, i) => (
                    <li key={i}>{h.ranAt ? new Date(h.ranAt).toLocaleString() : "run"} · {h.events.length} steps · {h.model}</li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </div>

        <ol className="mt-10 space-y-4">
          {events.map((e) => (
            <li key={e.id} className={`rounded-2xl border p-5 ${e.flagged ? "border-rose-400/40 bg-rose-400/5" : "border-zinc-800 bg-zinc-900"}`}>
              <p className="font-mono text-xs text-zinc-400">
                #{e.seq} · {AGENT_LABELS[e.agent]} · {e.kind}
                {e.tokens ? ` · ${e.tokens.input + e.tokens.output} tokens` : ""}
                {e.costUsd ? ` · $${e.costUsd.toFixed(4)}` : ""}
                {e.latencyMs ? ` · ${(e.latencyMs / 1000).toFixed(1)}s` : ""}
              </p>
              <h3 className="mt-1 font-semibold">{e.title}</h3>
              <pre className="mt-2 overflow-x-auto text-sm whitespace-pre-wrap text-zinc-300">{e.detail}</pre>
            </li>
          ))}
        </ol>
        {acting && <p className="mt-6 animate-pulse text-sm text-emerald-300">{AGENT_LABELS[acting]} is working…</p>}
      </section>
    </main>
  );
}
