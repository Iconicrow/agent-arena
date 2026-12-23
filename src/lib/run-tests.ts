/**
 * Real test execution for live matches, in the visitor's browser.
 *
 * The Builder's JavaScript module + test code run inside a dedicated
 * Web Worker (no DOM, no access to the page or the BYOK key, hard
 * timeout). This is a real execution of the generated code — the
 * pass/fail counts on the board come from here, never from a model.
 */

export interface TestOutcome {
  passed: number;
  failed: number;
  total: number;
  failures: string[];
  error?: string;
}

const HARNESS = `
const assert = {
  equal: (a, b, m) => { if (a !== b) throw new Error(m || ("expected " + JSON.stringify(b) + ", got " + JSON.stringify(a))); },
  deepEqual: (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(m || ("expected " + JSON.stringify(b) + ", got " + JSON.stringify(a))); },
  ok: (v, m) => { if (!v) throw new Error(m || "expected truthy value"); },
  throws: (fn, m) => { let threw = false; try { fn(); } catch { threw = true; } if (!threw) throw new Error(m || "expected function to throw"); },
};
self.onmessage = (e) => {
  const { code, testCode } = e.data;
  const tests = [];
  const test = (name, fn) => tests.push({ name, fn });
  try {
    const module = { exports: {} };
    const load = new Function("module", "exports", code + "\\n;return module.exports;");
    const exported = load(module, module.exports);
    const names = Object.keys(exported || {});
    const run = new Function("assert", "test", ...names, testCode);
    run(assert, test, ...names.map((n) => exported[n]));
  } catch (err) {
    self.postMessage({ passed: 0, failed: 0, total: 0, failures: [], error: String(err && err.message || err) });
    return;
  }
  let passed = 0; const failures = [];
  for (const t of tests) {
    try { t.fn(); passed++; }
    catch (err) { failures.push(t.name + ": " + String(err && err.message || err)); }
  }
  self.postMessage({ passed, failed: failures.length, total: tests.length, failures });
};
`;

export function runGeneratedTests(
  code: string,
  testCode: string,
  timeoutMs = 4000,
): Promise<TestOutcome> {
  return new Promise((resolve) => {
    const blob = new Blob([HARNESS], { type: "text/javascript" });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    const done = (outcome: TestOutcome) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve(outcome);
    };
    const timer = setTimeout(
      () =>
        done({
          passed: 0,
          failed: 0,
          total: 0,
          failures: [],
          error: `Test execution timed out after ${timeoutMs}ms (possible infinite loop)`,
        }),
      timeoutMs,
    );
    worker.onmessage = (e: MessageEvent<TestOutcome>) => done(e.data);
    worker.onerror = (e) =>
      done({ passed: 0, failed: 0, total: 0, failures: [], error: e.message });
    worker.postMessage({ code, testCode });
  });
}
