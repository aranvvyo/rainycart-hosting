/**
 * Lightweight in-process latency metrics for API provider calls and background work.
 * Samples are bounded and per-instance, so they are useful for dashboards and alert probes,
 * not as a billing or audit source. Persistent API logs remain in Postgres (ApiLog).
 */

type Sample = { source: string; durationMs: number; ok: boolean; at: number };

const globalState = globalThis as unknown as { swappyMetrics?: { samples: Sample[] } };
const store = (globalState.swappyMetrics ??= { samples: [] });
const MAX_SAMPLES = 5000;

export function recordMetric(source: string, durationMs: number, ok: boolean): void {
  if (!Number.isFinite(durationMs) || durationMs < 0) return;
  store.samples.push({ source, durationMs, ok, at: Date.now() });
  if (store.samples.length > MAX_SAMPLES) store.samples.splice(0, store.samples.length - MAX_SAMPLES);
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[index] * 100) / 100;
}

export function summarizeSamples(samples: Sample[], windowMs = 60 * 60 * 1000) {
  const since = Date.now() - windowMs;
  const recent = samples.filter((sample) => sample.at >= since);
  const durations = recent.map((sample) => sample.durationMs).sort((a, b) => a - b);
  const errors = recent.filter((sample) => !sample.ok).length;
  return {
    count: recent.length,
    p50Ms: percentile(durations, 50),
    p95Ms: percentile(durations, 95),
    p99Ms: percentile(durations, 99),
    errorRate: recent.length > 0 ? Math.round((errors / recent.length) * 10000) / 10000 : 0,
    errors,
  };
}

export function metricsSnapshot(windowMs = 60 * 60 * 1000) {
  const bySource: Record<string, ReturnType<typeof summarizeSamples>> = {};
  const sources = new Set(store.samples.map((sample) => sample.source));
  for (const source of sources) {
    bySource[source] = summarizeSamples(
      store.samples.filter((sample) => sample.source === source),
      windowMs
    );
  }
  return {
    windowMs,
    source: 'in-process provider and worker samples (bounded to last 5000)',
    all: summarizeSamples(store.samples, windowMs),
    bySource,
  };
}

export function resetMetrics(): void {
  store.samples = [];
}
