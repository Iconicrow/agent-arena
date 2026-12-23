/**
 * Agent Arena live API (v2 slice).
 *
 * One Cloudflare Worker serves the static site (ASSETS binding) and
 * /api/* . The live match is orchestrated step-by-step by the browser:
 * each POST /api/step runs exactly one agent (one model call) and
 * returns one structured result, which the board renders immediately —
 * so events stream onto the board as the team works, and the browser
 * can pause for clarifying answers and run the generated tests in a
 * sandboxed Web Worker between Builder and Reviewer.
 *
 * Keys: bring-your-own-key. The visitor's Gemini key arrives in the
 * `x-arena-key` header for that single request, is forwarded to Google,
 * and is never stored or logged. If the maintainer sets a
 * GOOGLE_API_KEY Worker secret, runs without a visitor key use it
 * (rate-limited harder). The static assets never contain a key.
 *
 * Caps are code: spec size, output tokens per call, model allowlist,
 * and a per-IP hourly step limit (best-effort, per isolate). The
 * client additionally enforces max calls / budget before each step.
 */

interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  GOOGLE_API_KEY?: string;
}

const MODELS: Record<string, { inputPerM: number; outputPerM: number }> = {
  "gemini-3.5-flash-lite": { inputPerM: 0.3, outputPerM: 2.5 },
  "gemini-3.8-flash": { inputPerM: 0.75, outputPerM: 3.75 },
};
const MAX_SPEC_CHARS = 6000;
const MAX_CONTEXT_CHARS = 24000;
const MAX_OUTPUT_TOKENS = 2048;

const hits = new Map<string, number[]>();
function rateLimited(ip: string, limit: number): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= limit) return true;
  recent.push(now);
  hits.set(ip, recent);
  return false;
}

const ROLE_PROMPTS: Record<string, string> = {
  product: `You are the Product agent in Agent Arena, a spec-driven AI software team.
Read the user's spec. Return ONLY JSON: {"questions":[{"question":"...","recommended":"..."}]}
Ask at most 2 clarifying questions about genuine ambiguities that change the implementation, each with your recommended interpretation. If the spec is unambiguous, return {"questions":[]}.`,
  architect: `You are the Architect agent in Agent Arena.
Given the spec and the human's clarifying answers, return ONLY JSON:
{"title":"short spec title","design":"markdown design summary, max 250 words","requirements":[{"id":"R1","criterion":"...","plannedChange":"...","plannedTest":"..."}]}
Derive 2-5 requirements (R1..Rn) directly from the spec's acceptance criteria. The implementation target is a single self-contained JavaScript module (CommonJS, no imports, no network) plus tests — design for that sandbox and say so.`,
  builder: `You are the Builder agent in Agent Arena.
Given the spec, answers, design and requirements, implement a single self-contained JavaScript module.
Return ONLY JSON: {"summary":"what you built, max 120 words","code":"...","testCode":"..."}
Rules for code: CommonJS — assign the public API to module.exports. No require/import, no network, no filesystem, no Date.now dependence that breaks tests (inject time if needed).
Rules for testCode: plain JavaScript run after the module loads, with these in scope: assert (node-style: assert.equal, assert.deepEqual, assert.ok, assert.throws), test(name, fn) to register a test, and every exported name also destructured into scope. Write one test per requirement plus edge cases. Tests must be deterministic and synchronous.`,
  reviewer: `You are the Reviewer agent in Agent Arena.
Given the spec (including non-goals), the built code and the real test results, check for spec drift: behaviour the spec did not ask for, non-goals violated, criteria not actually implemented.
Return ONLY JSON: {"drift":true|false,"findings":"markdown, max 150 words. If no drift, say what you checked."}`,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function handleStep(req: Request, env: Env): Promise<Response> {
  let payload: {
    role?: string;
    model?: string;
    spec?: string;
    context?: string;
  };
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }
  const role = payload.role ?? "";
  const model = payload.model ?? "gemini-3.5-flash-lite";
  const spec = (payload.spec ?? "").slice(0, MAX_SPEC_CHARS);
  const context = (payload.context ?? "").slice(0, MAX_CONTEXT_CHARS);
  if (!ROLE_PROMPTS[role]) return json({ error: `Unknown role: ${role}` }, 400);
  if (!MODELS[model]) return json({ error: `Model not allowed: ${model}` }, 400);
  if (spec.trim().length < 20) return json({ error: "Spec is too short" }, 400);

  const visitorKey = req.headers.get("x-arena-key")?.trim();
  const key = visitorKey || env.GOOGLE_API_KEY;
  if (!key) {
    return json(
      {
        error:
          "No API key: paste your own Gemini key (BYOK — used for this run only, never stored), or the maintainer can set a GOOGLE_API_KEY Worker secret.",
      },
      401,
    );
  }
  const ip = req.headers.get("cf-connecting-ip") ?? "unknown";
  // Server-key runs are the maintainer's money: limit harder.
  if (rateLimited(ip, visitorKey ? 120 : 24)) {
    return json({ error: "Rate limit: too many live steps this hour. Try later." }, 429);
  }

  const started = Date.now();
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: ROLE_PROMPTS[role] }] },
        contents: [
          {
            role: "user",
            parts: [{ text: `SPEC:\n${spec}\n\nCONTEXT:\n${context || "(none yet)"}` }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          maxOutputTokens: MAX_OUTPUT_TOKENS,
        },
      }),
    },
  );
  const data = (await res.json().catch(() => ({}))) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    error?: { message?: string };
  };
  if (!res.ok) {
    return json(
      { error: `Gemini error (${res.status}): ${data.error?.message ?? "unknown"}` },
      502,
    );
  }
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  let result: unknown;
  try {
    result = JSON.parse(text);
  } catch {
    return json({ error: "Model returned non-JSON output; try the run again." }, 502);
  }
  const input = data.usageMetadata?.promptTokenCount ?? 0;
  const output = data.usageMetadata?.candidatesTokenCount ?? 0;
  const price = MODELS[model];
  const costUsd = (input * price.inputPerM + output * price.outputPerM) / 1_000_000;
  return json({
    role,
    model,
    result,
    tokens: { input, output },
    costUsd,
    latencyMs: Date.now() - started,
    keySource: visitorKey ? "byok" : "server",
  });
}

const worker = {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/api/health") {
      return json({ ok: true, live: true, serverKey: Boolean(env.GOOGLE_API_KEY) });
    }
    if (url.pathname === "/api/step" && req.method === "POST") {
      return handleStep(req, env);
    }
    if (url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
    return env.ASSETS.fetch(req);
  },
};

export default worker;
