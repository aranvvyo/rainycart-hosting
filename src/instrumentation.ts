/**
 * OpenTelemetry bootstrap for Next.js (Node.js runtime).
 * Traces are exported when standard OTEL_EXPORTER_OTLP_* env vars are set; otherwise
 * @vercel/otel runs without an external collector and the app remains fully functional.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.OTEL_ENABLED === 'false') return;
  try {
    const { registerOTel } = await import('@vercel/otel');
    registerOTel({ serviceName: process.env.OTEL_SERVICE_NAME || 'swappy' });
  } catch {
    // Observability must never prevent the application from starting.
  }
}
