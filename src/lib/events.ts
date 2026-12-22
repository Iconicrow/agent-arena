/**
 * Agent Arena event schema (Week 1).
 *
 * Every agent step emits one structured event. The replay timeline,
 * scoreboard and (Week 3) evals are all views over this stream —
 * observability from day one, not bolted on. Failures are events too:
 * a failed test, a caught drift, a budget-cap stop. Replays never
 * edit them out.
 */

export type AgentRole =
  | "product"
  | "architect"
  | "builder-1"
  | "builder-2"
  | "tester-reviewer"
  | "referee"
  | "human";

export type EventKind =
  | "clarify"
  | "human-answer"
  | "design"
  | "build"
  | "test"
  | "review"
  | "score";

export interface ToolCall {
  name: string;
  detail: string;
}

export interface Artefact {
  label: string;
  href?: string;
}

export interface ArenaEvent {
  /** Stable id within the run, e.g. "evt-07". */
  id: string;
  /** Monotonic sequence number within the run, starting at 1. */
  seq: number;
  agent: AgentRole;
  kind: EventKind;
  /** Milliseconds from run start when this step began. */
  offsetMs: number;
  title: string;
  detail: string;
  toolCalls?: ToolCall[];
  /** Files touched by this step, when applicable. */
  files?: string[];
  tokens?: { input: number; output: number };
  costUsd?: number;
  latencyMs?: number;
  artefacts?: Artefact[];
  /** Acceptance-criterion ids (e.g. "R1") this event traces to. */
  requirementRefs?: string[];
  /** Test outcome for test events. */
  tests?: { passed: number; failed: number; total: number };
  /** Marks a caught failure / drift — shown honestly in the replay. */
  flagged?: boolean;
}

export interface Requirement {
  id: string;
  criterion: string;
  plannedChange: string;
  plannedTest: string;
  /** Seq of the event at which this requirement became covered. */
  coveredAtSeq: number;
}

export interface ArenaRun {
  id: string;
  specPath: string;
  specTitle: string;
  /**
   * Honesty label, always shown on the board: "recorded" is the Week 1
   * hand-built fixture; "real" is a LangGraph match that actually ran
   * (Week 2+, produced in GitHub Actions, read back from its PR branch).
   */
  kind: "recorded" | "real";
  recorded: boolean;
  note: string;
  /** Real runs only: provider/model that ran the match. */
  provider?: string;
  model?: string;
  /** Real runs only: pull request the run produced (human gate). */
  prUrl?: string;
  ranAt?: string;
  budgetCapUsd: number;
  requirements: Requirement[];
  events: ArenaEvent[];
}

export interface Scoreboard {
  coveredRequirements: number;
  totalRequirements: number;
  coveragePct: number;
  testsPassed: number;
  testsFailed: number;
  testsTotal: number;
  totalTokens: number;
  totalCostUsd: number;
  totalLatencyMs: number;
}

/**
 * Compute the scoreboard from events up to (and including) `uptoSeq`.
 * Coverage comes from the traceability matrix, never from an agent's
 * self-report; totals are summed from the events themselves.
 */
export function computeScoreboard(run: ArenaRun, uptoSeq: number): Scoreboard {
  const played = run.events.filter((e) => e.seq <= uptoSeq);
  const covered = run.requirements.filter((r) => r.coveredAtSeq <= uptoSeq);

  let testsPassed = 0;
  let testsFailed = 0;
  let testsTotal = 0;
  let totalTokens = 0;
  let totalCostUsd = 0;
  let totalLatencyMs = 0;

  for (const event of played) {
    if (event.tests) {
      testsPassed += event.tests.passed;
      testsFailed += event.tests.failed;
      testsTotal += event.tests.total;
    }
    if (event.tokens) totalTokens += event.tokens.input + event.tokens.output;
    if (event.costUsd) totalCostUsd += event.costUsd;
    if (event.latencyMs) totalLatencyMs += event.latencyMs;
  }

  return {
    coveredRequirements: covered.length,
    totalRequirements: run.requirements.length,
    coveragePct:
      run.requirements.length === 0
        ? 0
        : Math.round((covered.length / run.requirements.length) * 100),
    testsPassed,
    testsFailed,
    testsTotal,
    totalTokens,
    totalCostUsd,
    totalLatencyMs,
  };
}

export const AGENT_LABELS: Record<AgentRole, string> = {
  product: "Product",
  architect: "Architect",
  "builder-1": "Builder 1",
  "builder-2": "Builder 2",
  "tester-reviewer": "Tester / Reviewer",
  referee: "Referee",
  human: "You (human gate)",
};
