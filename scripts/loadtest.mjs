#!/usr/bin/env node
/**
 * Controlled local load test. Uses built-in fetch only.
 * Env:
 *   LOADTEST_BASE_URL=http://127.0.0.1:3000
 *   LOADTEST_REQUESTS=200
 *   LOADTEST_CONCURRENCY=20
 *   LOADTEST_PATHS=/,/products,/pricing,/api/health
 *   LOADTEST_TIMEOUT_MS=15000
 * Prints p50/p95/p99 latency, requests/second, error rate and per-path counts as JSON.
 * Never run this against production without permission; run only in a controlled environment.
 */
const baseUrl = (process.env.LOADTEST_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const total = Math.max(1, Number(process.env.LOADTEST_REQUESTS || 200));
const concurrency = Math.max(1, Math.min(total, Number(process.env.LOADTEST_CONCURRENCY || 20)));
const timeoutMs = Math.max(1000, Number(process.env.LOADTEST_TIMEOUT_MS || 15000));
const paths = (process.env.LOADTEST_PATHS || '/,/products,/pricing,/api/health').split(',').map((p) => p.trim()).filter(Boolean);

const results = [];
let index = 0;
const startedAll = performance.now();

async function worker() {
  while (true) {
    const current = index;
    index += 1;
    if (current >= total) return;
    const pathName = paths[current % paths.length];
    const started = performance.now();
    let status = 0;
    let ok = false;
    let error;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${baseUrl}${pathName}`, { signal: controller.signal, redirect: 'manual', headers: { 'User-Agent': 'swappy-loadtest/1.0' } });
      status = response.status;
      ok = status >= 200 && status < 500;
      await response.arrayBuffer();
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      clearTimeout(timer);
    }
    results.push({ pathName, status, ok, durationMs: performance.now() - started, error });
  }
}

await Promise.all(Array.from({ length: concurrency }, () => worker()));
const elapsedMs = performance.now() - startedAll;
const durations = results.map((r) => r.durationMs).sort((a, b) => a - b);
function pct(p) {
  if (durations.length === 0) return 0;
  return Math.round(durations[Math.min(durations.length - 1, Math.ceil((p / 100) * durations.length) - 1)] * 100) / 100;
}
const byPath = {};
for (const r of results) {
  byPath[r.pathName] ??= { requests: 0, errors: 0, statuses: {} };
  byPath[r.pathName].requests += 1;
  if (!r.ok) byPath[r.pathName].errors += 1;
  const key = String(r.status || 'ERR');
  byPath[r.pathName].statuses[key] = (byPath[r.pathName].statuses[key] || 0) + 1;
}
const errors = results.filter((r) => !r.ok).length;
const summary = {
  baseUrl,
  requests: results.length,
  concurrency,
  elapsedMs: Math.round(elapsedMs),
  requestsPerSecond: Math.round((results.length / (elapsedMs / 1000)) * 100) / 100,
  errorRate: results.length ? Math.round((errors / results.length) * 10000) / 10000 : 0,
  latencyMs: { min: Math.round((durations[0] ?? 0) * 100) / 100, p50: pct(50), p95: pct(95), p99: pct(99), max: Math.round((durations[durations.length - 1] ?? 0) * 100) / 100 },
  byPath,
  errors: results.filter((r) => !r.ok).slice(0, 10),
};
console.log(JSON.stringify(summary, null, 2));
if (errors > 0) process.exitCode = 1;
