/**
 * Shown by Next.js while a dashboard page loads on navigation. Mirrors the layout of the
 * overview (stat cards, then two panels) so content does not jump when it arrives.
 * The pulse is motion-safe: reduced-motion users see static placeholders.
 */
export default function DashboardLoading() {
  return (
    <div aria-busy="true" aria-live="polite" className="space-y-6">
      <span className="sr-only">Loading your dashboard</span>
      <div className="h-8 w-56 rounded-lg bg-elevated motion-safe:animate-pulse" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="card-base p-5">
            <div className="h-10 w-10 rounded-xl bg-elevated motion-safe:animate-pulse" />
            <div className="mt-4 h-7 w-24 rounded bg-elevated motion-safe:animate-pulse" />
            <div className="mt-2 h-4 w-32 rounded bg-elevated motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {[0, 1].map((panel) => (
          <div key={panel} className="card-base space-y-3 p-5">
            <div className="h-5 w-40 rounded bg-elevated motion-safe:animate-pulse" />
            {[0, 1, 2].map((row) => (
              <div key={row} className="h-12 rounded-xl bg-elevated motion-safe:animate-pulse" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
