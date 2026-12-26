'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CheckCircle2, Loader2, Lock, Send } from 'lucide-react';
import { Button } from '@/components/ui';
import { TICKET_DEPARTMENTS, TICKET_PRIORITIES } from '@/lib/ticket-constants';
import { cn } from '@/lib/utils';

async function post(url: string, body: unknown) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) throw new Error(data?.error || 'The request failed.');
  return data.data;
}

async function readAttachment(file: File | null): Promise<{ name: string; mime: string; dataBase64: string } | undefined> {
  if (!file) return undefined;
  if (file.size > 2 * 1024 * 1024) throw new Error('Attachment is too large. Maximum size is 2 MB.');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
  return { name: file.name, mime: file.type, dataBase64: dataUrl.split(',')[1] ?? '' };
}

export function NewTicketForm({ services, defaults }: { services: { id: string; name: string }[]; defaults: { subject?: string; department?: string; serviceId?: string } }) {
  const router = useRouter();
  const [form, setForm] = useState({
    subject: defaults.subject ?? '',
    department: TICKET_DEPARTMENTS.includes(defaults.department as (typeof TICKET_DEPARTMENTS)[number]) ? (defaults.department as string) : 'Technical Support',
    priority: 'MEDIUM',
    serviceId: defaults.serviceId && services.some((service) => service.id === defaults.serviceId) ? defaults.serviceId : '',
    message: '',
  });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const attachment = await readAttachment(file);
      const data = await post('/api/tickets', { ...form, serviceId: form.serviceId || null, attachment });
      router.push(`/dashboard/tickets/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the ticket.');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="card-base p-5 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label htmlFor="ticket-subject" className="mb-1.5 block text-xs font-bold text-ink">Subject</label><input id="ticket-subject" className="input-base" value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} required minLength={5} maxLength={150} placeholder="Brief summary of the issue" /></div>
        <div><label htmlFor="ticket-department" className="mb-1.5 block text-xs font-bold text-ink">Department</label><select id="ticket-department" className="input-base" value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })}>{TICKET_DEPARTMENTS.map((department) => <option key={department} value={department}>{department}</option>)}</select></div>
        <div><label htmlFor="ticket-priority" className="mb-1.5 block text-xs font-bold text-ink">Priority</label><select id="ticket-priority" className="input-base" value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>{TICKET_PRIORITIES.map((priority) => <option key={priority} value={priority}>{priority.charAt(0) + priority.slice(1).toLowerCase()}</option>)}</select></div>
        <div className="sm:col-span-2"><label htmlFor="ticket-service" className="mb-1.5 block text-xs font-bold text-ink">Related service (optional)</label><select id="ticket-service" className="input-base" value={form.serviceId} onChange={(event) => setForm({ ...form, serviceId: event.target.value })}><option value="">Not related to a specific service</option>{services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select></div>
        <div className="sm:col-span-2"><label htmlFor="ticket-message" className="mb-1.5 block text-xs font-bold text-ink">How can we help?</label><textarea id="ticket-message" className="input-base min-h-[150px] resize-y py-3" value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} required minLength={10} maxLength={5000} placeholder="Include error messages, timestamps, IP addresses or steps you already tried. Never include passwords, API keys or payment secrets." /></div>
        <div className="sm:col-span-2"><label htmlFor="ticket-file" className="mb-1.5 block text-xs font-bold text-ink">Attachment (optional, max 2 MB)</label><input id="ticket-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,text/csv,application/zip" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="block w-full cursor-pointer rounded-xl border border-line bg-elevated/40 px-3 py-2 text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-brand-soft file:px-2.5 file:py-1.5 file:text-xs file:font-bold file:text-brand" /><p className="mt-1 text-[11px] text-muted">Allowed: PNG, JPEG, WebP, GIF, PDF, TXT, CSV or ZIP.</p></div>
      </div>
      {error && <p className="mt-4 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs font-semibold text-danger" role="alert">{error}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button type="submit" size="md" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {busy ? 'Submitting…' : 'Open ticket'}</Button>
        <p className="text-[11px] text-muted">Staff receive a notification immediately. Replies appear on the ticket page.</p>
      </div>
    </form>
  );
}

export function TicketReplyForm({ ticketId, closed }: { ticketId: string; closed: boolean }) {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!message.trim()) return;
    setBusy('reply');
    setError(null);
    try {
      const attachment = await readAttachment(file);
      await post(`/api/tickets/${ticketId}`, { action: 'reply', message, attachment });
      setMessage('');
      setFile(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reply.');
    } finally {
      setBusy(null);
    }
  };

  const close = async () => {
    if (!window.confirm('Close this ticket? You will not be able to reply after closing it.')) return;
    setBusy('close');
    setError(null);
    try {
      await post(`/api/tickets/${ticketId}`, { action: 'close' });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not close the ticket.');
    } finally {
      setBusy(null);
    }
  };

  if (closed) {
    return <div className="flex items-center gap-2 rounded-2xl border border-line bg-elevated/50 px-4 py-3.5 text-xs text-muted"><Lock className="h-4 w-4" /> This ticket is closed. Open a new ticket if you need more help.</div>;
  }

  return (
    <form onSubmit={(event) => void reply(event)} className="card-base p-5 sm:p-6">
      <label htmlFor="ticket-reply" className="mb-1.5 block text-xs font-bold text-ink">Reply to support</label>
      <textarea id="ticket-reply" className="input-base min-h-[120px] resize-y py-3" value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Add more details or answer the team's questions…" maxLength={5000} />
      <div className="mt-3">
        <label htmlFor="ticket-reply-file" className="mb-1.5 block text-xs font-bold text-ink">Attachment (optional, max 2 MB)</label>
        <input id="ticket-reply-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,text/csv,application/zip" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="block w-full cursor-pointer rounded-xl border border-line bg-elevated/40 px-3 py-2 text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-brand-soft file:px-2.5 file:py-1.5 file:text-xs file:font-bold file:text-brand" />
      </div>
      {error && <p className={cn('mt-3 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs font-semibold text-danger')} role="alert">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button type="submit" size="md" disabled={busy !== null || !message.trim()}>{busy === 'reply' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {busy === 'reply' ? 'Sending…' : 'Send reply'}</Button>
        <Button type="button" variant="ghost" size="md" onClick={() => void close()} disabled={busy !== null}>{busy === 'close' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Close ticket</Button>
      </div>
    </form>
  );
}
