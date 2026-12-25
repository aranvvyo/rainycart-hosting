'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Loader2, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui';

export function AffiliateApplyButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/affiliate/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(body?.error || 'Could not submit the application.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit the application.');
      setBusy(false);
    }
  };

  return (
    <div>
      <Button type="button" size="lg" onClick={() => void apply()} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} {busy ? 'Submitting…' : 'Apply to the affiliate program'}</Button>
      {error && <p className="mt-3 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs font-semibold text-danger" role="alert">{error}</p>}
    </div>
  );
}
