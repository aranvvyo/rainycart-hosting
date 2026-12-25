/**
 * RainyCart background worker.
 * Processes the DB-backed job queue (Pterodactyl provisioning retries, etc.) in a loop.
 * Run with: npm run worker   (or via the Docker "worker" service)
 * The same queue is safe to process from multiple workers; rows are locked with FOR UPDATE SKIP LOCKED.
 */
try {
  // Node 20.12+ can load .env files without a dependency. Ignore when the file is absent (Docker injects env vars).
  (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile?.('.env');
} catch {
  /* no local .env */
}

async function main() {
  const { ensurePeriodicJobs, runJobs } = await import('../src/lib/jobs');
  const { prisma } = await import('../src/lib/prisma');
  const intervalMs = Math.max(2000, Number(process.env.WORKER_INTERVAL_MS || 5000));
  let stopping = false;
  let timer: NodeJS.Timeout | null = null;

  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`[worker] ${signal} received, finishing current cycle…`);
    if (timer) clearTimeout(timer);
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));

  console.log(`[worker] RainyCart worker started. Polling every ${intervalMs} ms.`);
  while (!stopping) {
    try {
      await ensurePeriodicJobs().catch((error) => console.error('[worker] periodic schedule error', error));
      const result = await runJobs({ limit: 5 });
      if (result.processed > 0 || result.failed > 0) {
        console.log(`[worker] processed=${result.processed} failed=${result.failed}`);
        for (const item of result.results as { jobId?: string; ok?: boolean; error?: string; willRetry?: boolean }[]) {
          if (item && item.ok === false) console.warn(`[worker] job ${item.jobId} failed: ${item.error} (willRetry=${Boolean(item.willRetry)})`);
        }
      }
    } catch (error) {
      console.error('[worker] cycle error', error);
    }
    if (stopping) break;
    await new Promise<void>((resolve) => {
      timer = setTimeout(resolve, intervalMs);
    });
  }
  await prisma.$disconnect().catch(() => null);
  console.log('[worker] stopped.');
  process.exit(0);
}

void main();
