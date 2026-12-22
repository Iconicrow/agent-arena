import type { ArenaRun } from "./events";

/**
 * Recorded demo run for specs/examples/01-rate-limiting.md.
 *
 * Week 1 is "the show before the brains": this fixture is a hand-built
 * recording of how a match flows, so the board, timeline and scoreboard
 * can be real UI over a real event schema before live agents land in
 * Week 2. It is labelled as recorded everywhere it appears — no live
 * agents ran to produce it.
 */
export const recordedRun: ArenaRun = {
  id: "recorded-rate-limiting-01",
  specPath: "specs/examples/01-rate-limiting.md",
  specTitle: "Rate-limit the public API",
  kind: "recorded",
  recorded: true,
  note:
    "Recorded demo run — a fixture replaying how a match flows. Live agents land in Week 2; nothing here ran against a real model or repo.",
  budgetCapUsd: 0.5,
  requirements: [
    {
      id: "R1",
      criterion: "Each API key may make at most 100 requests per rolling minute",
      plannedChange: "Token-bucket limiter keyed by API key in middleware",
      plannedTest: "101st request within a minute is rejected",
      coveredAtSeq: 14,
    },
    {
      id: "R2",
      criterion: "Requests beyond the limit receive HTTP 429 with a Retry-After header",
      plannedChange: "429 response builder with computed Retry-After seconds",
      plannedTest: "Retry-After is a positive integer a client can wait",
      coveredAtSeq: 14,
    },
    {
      id: "R3",
      criterion: "Limits are per API key — one noisy key never blocks another",
      plannedChange: "Per-key buckets; no global counter",
      plannedTest: "Key A at limit does not affect key B",
      coveredAtSeq: 14,
    },
    {
      id: "R4",
      criterion: "Requests without an API key receive HTTP 401, unchanged",
      plannedChange: "Auth check stays before limiter; behaviour untouched",
      plannedTest: "Missing key still returns 401, not 429",
      coveredAtSeq: 14,
    },
  ],
  events: [
    {
      id: "evt-01", seq: 1, agent: "product", kind: "clarify", offsetMs: 0,
      title: "Spec read — two ambiguities flagged",
      detail: "The spec says “rolling minute” but not whether the window is fixed or sliding, and doesn't say what happens to in-flight requests when a key hits the limit. Asking before any code is written — no silent assumptions.",
      toolCalls: [{ name: "read_spec", detail: "specs/examples/01-rate-limiting.md" }],
      tokens: { input: 1840, output: 312 }, costUsd: 0.0041, latencyMs: 3900,
      requirementRefs: ["R1"],
    },
    {
      id: "evt-02", seq: 2, agent: "product", kind: "clarify", offsetMs: 4200,
      title: "Q1: fixed window or sliding window?",
      detail: "A fixed window allows 200 requests across a boundary (100 at :59, 100 at :00). A sliding window is stricter and matches “rolling minute” literally, at slightly more memory per key.",
      tokens: { input: 420, output: 148 }, costUsd: 0.0012, latencyMs: 1600,
      requirementRefs: ["R1"],
    },
    {
      id: "evt-03", seq: 3, agent: "human", kind: "human-answer", offsetMs: 9800,
      title: "Human: sliding window",
      detail: "“Rolling means rolling. Sliding window, please.” Recorded as a constraint on R1 so the referee can score against it.",
      latencyMs: 0, requirementRefs: ["R1"],
    },
    {
      id: "evt-04", seq: 4, agent: "product", kind: "clarify", offsetMs: 11200,
      title: "Q2: reject or queue over-limit requests?",
      detail: "Spec requires 429 + Retry-After, which implies reject. Confirming there is no queueing expectation hiding in “throttles itself”.",
      tokens: { input: 390, output: 121 }, costUsd: 0.001, latencyMs: 1400,
      requirementRefs: ["R2"],
    },
    {
      id: "evt-05", seq: 5, agent: "human", kind: "human-answer", offsetMs: 15600,
      title: "Human: reject with 429, no queue",
      detail: "“Reject. Queueing is a different product.” Non-goal confirmed; builders may not add a queue.",
      latencyMs: 0, requirementRefs: ["R2"],
    },
    {
      id: "evt-06", seq: 6, agent: "architect", kind: "design", offsetMs: 17100,
      title: "Design: per-key token bucket in middleware",
      detail: "In-memory sliding-window buckets keyed by API key (no new infrastructure, per constraints). Auth runs first so missing keys still get 401. Predicted failure modes: clock skew on Retry-After, bucket memory growth for many keys (mitigated by TTL eviction), p95 overhead from map lookups (budgeted < 5ms).",
      toolCalls: [
        { name: "read_repo_tree", detail: "sandbox repo layout" },
        { name: "search_code", detail: "existing auth middleware" },
      ],
      tokens: { input: 3260, output: 940 }, costUsd: 0.0089, latencyMs: 7400,
      requirementRefs: ["R1", "R2", "R3", "R4"],
    },
    {
      id: "evt-07", seq: 7, agent: "architect", kind: "design", offsetMs: 24800,
      title: "Traceability matrix posted",
      detail: "Every acceptance criterion mapped to a planned change and a planned test (R1–R4). Coverage will be computed from this matrix, not self-reported by builders.",
      tokens: { input: 980, output: 460 }, costUsd: 0.0028, latencyMs: 3100,
      requirementRefs: ["R1", "R2", "R3", "R4"],
    },
    {
      id: "evt-08", seq: 8, agent: "builder-1", kind: "build", offsetMs: 28300,
      title: "Builder 1: limiter core",
      detail: "Sliding-window bucket with TTL eviction and a clock-injected core so tests can travel in time instead of sleeping.",
      files: ["src/rate-limit/bucket.ts", "src/rate-limit/bucket.test.ts"],
      toolCalls: [{ name: "propose_diff", detail: "bucket.ts + unit tests" }],
      tokens: { input: 4110, output: 1730 }, costUsd: 0.0136, latencyMs: 11800,
      requirementRefs: ["R1", "R3"],
    },
    {
      id: "evt-09", seq: 9, agent: "builder-2", kind: "build", offsetMs: 29500,
      title: "Builder 2: middleware + 429 response",
      detail: "Wires the bucket into middleware after auth; builds the 429 body and Retry-After from the oldest request in the window. Also added an IP-based fallback limiter “for safety”.",
      files: ["src/middleware/rate-limit.ts", "src/middleware/rate-limit.test.ts"],
      toolCalls: [{ name: "propose_diff", detail: "middleware + tests" }],
      tokens: { input: 3980, output: 1590 }, costUsd: 0.0127, latencyMs: 10900,
      requirementRefs: ["R2", "R4"],
    },
    {
      id: "evt-10", seq: 10, agent: "tester-reviewer", kind: "test", offsetMs: 41200,
      title: "Adversarial tests from the criteria",
      detail: "Boundary burst at window edge, per-key isolation under load, Retry-After sanity, missing-key precedence, and a 10k-distinct-keys memory check. Two failures: Retry-After can round to 0, and the IP fallback rejects keyless health checks.",
      toolCalls: [{ name: "run_tests", detail: "adversarial suite (sandbox)" }],
      tests: { passed: 14, failed: 2, total: 16 },
      tokens: { input: 2870, output: 1120 }, costUsd: 0.0094, latencyMs: 9600,
      requirementRefs: ["R1", "R2", "R3", "R4"],
      flagged: true,
    },
    {
      id: "evt-11", seq: 11, agent: "builder-1", kind: "build", offsetMs: 51400,
      title: "Builder 1: Retry-After floor of 1s",
      detail: "Retry-After is now max(1, ceil(seconds until oldest request leaves the window)) — a value a client can actually wait, per the spec's own test note.",
      files: ["src/middleware/rate-limit.ts"],
      toolCalls: [{ name: "propose_diff", detail: "Retry-After floor + regression test" }],
      tokens: { input: 1540, output: 520 }, costUsd: 0.0048, latencyMs: 5200,
      requirementRefs: ["R1", "R2"],
    },
    {
      id: "evt-12", seq: 12, agent: "tester-reviewer", kind: "review", offsetMs: 57100,
      title: "Spec drift caught: IP-based limiting is a non-goal",
      detail: "Builder 2's IP fallback directly violates the spec's non-goals (“IP-based rate limiting”) and breaks keyless health checks. Drift flagged against the rulebook, not taste — the fix is removal, not tuning.",
      toolCalls: [{ name: "check_non_goals", detail: "diff vs spec non_goals" }],
      tokens: { input: 2210, output: 640 }, costUsd: 0.0061, latencyMs: 5800,
      requirementRefs: ["R3", "R4"],
      flagged: true,
    },
    {
      id: "evt-13", seq: 13, agent: "builder-2", kind: "build", offsetMs: 63300,
      title: "Builder 2: IP fallback removed",
      detail: "Fallback deleted, health-check path restored, regression test added asserting keyless requests are never rate-limited (auth still returns 401 where required).",
      files: ["src/middleware/rate-limit.ts", "src/middleware/rate-limit.test.ts"],
      toolCalls: [{ name: "propose_diff", detail: "remove IP fallback + regression test" }],
      tokens: { input: 1690, output: 610 }, costUsd: 0.0052, latencyMs: 5600,
      requirementRefs: ["R3", "R4"],
    },
    {
      id: "evt-14", seq: 14, agent: "tester-reviewer", kind: "test", offsetMs: 69200,
      title: "Full suite green, including adversarial cases",
      detail: "Per-key isolation, boundary burst, Retry-After floor, 401 precedence and memory check all pass. p95 added latency measured at 1.8ms in the sandbox — inside the 5ms constraint.",
      toolCalls: [{ name: "run_tests", detail: "full suite (sandbox)" }],
      tests: { passed: 19, failed: 0, total: 19 },
      tokens: { input: 1180, output: 390 }, costUsd: 0.0036, latencyMs: 6100,
      requirementRefs: ["R1", "R2", "R3", "R4"],
    },
    {
      id: "evt-15", seq: 15, agent: "referee", kind: "score", offsetMs: 75800,
      title: "Referee scoreboard computed",
      detail: "Coverage computed from the traceability matrix (R1–R4 all covered by a change and a passing test). Totals below are summed from the event stream; cost stayed well under the $0.50 per-run cap. One drift caught and fixed — shown in the replay, not edited out.",
      tokens: { input: 860, output: 300 }, costUsd: 0.0024, latencyMs: 2900,
      requirementRefs: ["R1", "R2", "R3", "R4"],
    },
    {
      id: "evt-16", seq: 16, agent: "human", kind: "human-answer", offsetMs: 79100,
      title: "Human gate: PR ready for approval",
      detail: "In a live match this is where the PR link lands and you approve or send the team back in. Agents never auto-merge. (Recorded run — no real PR was opened.)",
      latencyMs: 0,
    },
  ],
};
