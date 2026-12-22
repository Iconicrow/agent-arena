import type { ArenaRun } from "./events";

/**
 * Real-match loader (Week 2).
 *
 * The site is a static export, so a real LangGraph run cannot be baked
 * in at build time — and arena runs never commit to main (human gate).
 * Instead the match workflow opens a PR from `arena/run-<id>` containing
 * arena-runs/latest.json, and the board reads that run back from the PR
 * branch via GitHub's public API. No run yet -> null, and the board
 * says so honestly rather than faking one.
 */

const REPO = "Iconicrow/agent-arena";

interface PullSummary {
  html_url: string;
  state: string;
  created_at: string;
  head: { ref: string };
}

export async function fetchLatestRealRun(): Promise<ArenaRun | null> {
  const pullsRes = await fetch(
    `https://api.github.com/repos/${REPO}/pulls?state=all&per_page=30&sort=created&direction=desc`,
    { headers: { Accept: "application/vnd.github+json" } },
  );
  if (!pullsRes.ok) return null;
  const pulls = (await pullsRes.json()) as PullSummary[];
  const match = pulls.find((p) => p.head.ref.startsWith("arena/run-"));
  if (!match) return null;

  const runRes = await fetch(
    `https://raw.githubusercontent.com/${REPO}/${encodeURIComponent(match.head.ref)}/arena-runs/latest.json`,
  );
  if (!runRes.ok) return null;
  const run = (await runRes.json()) as ArenaRun;
  if (run.kind !== "real" || !Array.isArray(run.events) || run.events.length === 0) {
    return null;
  }
  return { ...run, prUrl: match.html_url };
}
