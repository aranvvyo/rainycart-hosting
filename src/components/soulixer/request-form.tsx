'use client';

import { useState } from 'react';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui';
import { Feedback } from '@/components/soulixer/ui';

/** Customer form to request a Soulixer service. The request is stored in the Swappy database for admin review. */
export function SoulixerRequestForm() {
  const [serviceName, setServiceName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/soulixer/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serviceName: serviceName.trim(), note: note.trim() || null }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) throw new Error(data?.error || 'Could not send the service request.');
      setServiceName('');
      setNote('');
      setFeedback({ ok: true, text: 'Request sent. Our team will review it and contact you.' });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Could not send the service request.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-line bg-elevated/30 p-4">
      <form
        className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div>
          <label htmlFor="soulixer-request-name" className="mb-1 block text-[11px] font-bold text-ink">Service you need</label>
          <input id="soulixer-request-name" className="input-base h-10 text-sm" value={serviceName} onChange={(event) => setServiceName(event.target.value)} placeholder="Minecraft Java server, 4 GB" maxLength={120} required />
        </div>
        <div>
          <label htmlFor="soulixer-request-note" className="mb-1 block text-[11px] font-bold text-ink">Details (optional)</label>
          <input id="soulixer-request-note" className="input-base h-10 text-sm" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Region, software, players" maxLength={500} />
        </div>
        <Button type="submit" size="md" disabled={busy || serviceName.trim().length < 2}>
          <Send className="h-4 w-4" aria-hidden="true" /> {busy ? 'Sending…' : 'Request a service'}
        </Button>
      </form>
      {feedback && <div className="mt-3"><Feedback message={feedback} /></div>}
    </div>
  );
}
