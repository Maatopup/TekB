'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, BellPlus, Eye, Mail, MailCheck, Megaphone, MessageSquare, Send, Smartphone } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useToast } from '@/components/toast';

interface LogRow {
  notification: {
    id: string;
    event: string;
    channel: string;
    status: string;
    title: string;
    body: string;
    createdAt: string;
    error: string | null;
  };
  firstName: string | null;
  lastName: string | null;
  email: string | null;
}

type ComposerMode = 'in-app' | 'email' | 'broadcast';

interface EmailStatus {
  provider: 'brevo' | 'smtp' | 'none';
  configured: boolean;
  senderEmail: string;
  senderName: string;
}

const CHANNEL_ICON: Record<string, React.ReactNode> = {
  IN_APP: <Bell className="h-3 w-3" />,
  EMAIL: <Mail className="h-3 w-3" />,
  SMS: <Smartphone className="h-3 w-3" />,
  PUSH: <Smartphone className="h-3 w-3" />,
  WHATSAPP: <MessageSquare className="h-3 w-3" />,
};

export function AdminNotificationsClient() {
  const { toast } = useToast();
  const [rows, setRows] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [channel, setChannel] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ComposerMode>('in-app');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ segment: 'all', title: '', body: '', push: true, email: false, inApp: true });
  const [emailStatus, setEmailStatus] = useState<EmailStatus | null>(null);
  const [emailPreview, setEmailPreview] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (channel) params.set('channel', channel);
      if (status) params.set('status', status);
      const data = await api<{ notifications: LogRow[] }>(`/api/admin/notifications?${params}`);
      setRows(data.notifications);
    } catch (err) {
      toast({ title: 'Could not load notifications', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, [channel, status, toast]);

  useEffect(() => { void load(); }, [load]);

  const loadEmailStatus = useCallback(async () => {
    try {
      setEmailStatus(await api<EmailStatus>('/api/admin/notifications/email'));
    } catch {
      // Delivery settings are informational; the log still works if this fails.
    }
  }, []);

  useEffect(() => { void loadEmailStatus(); }, [loadEmailStatus]);

  async function sendTestEmail() {
    setEmailBusy(true);
    try {
      const data = await api<{ result: { status: string; provider: string; error?: string } }>('/api/admin/notifications/email', {
        method: 'POST',
        json: {},
      });
      if (data.result.status === 'SENT') {
        toast({ title: `Test email sent via ${data.result.provider === 'brevo' ? 'Brevo' : 'SMTP'}`, tone: 'success' });
      } else if (data.result.status === 'SIMULATED') {
        toast({ title: 'Email simulated', description: 'Add BREVO_API_KEY and BREVO_SENDER_EMAIL to send real email.', tone: 'info' });
      } else {
        toast({ title: 'Test email failed', description: data.result.error, tone: 'error' });
      }
      void loadEmailStatus();
    } catch (err) {
      toast({ title: 'Could not send test email', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setEmailBusy(false);
    }
  }

  async function previewEmail() {
    setPreviewBusy(true);
    try {
      const data = await api<EmailStatus & { html: string }>('/api/admin/notifications/email?preview=1');
      setEmailPreview(data.html);
      setPreviewOpen(true);
    } catch (err) {
      toast({ title: 'Could not render email preview', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setPreviewBusy(false);
    }
  }

  function openComposer(nextMode: ComposerMode) {
    setMode(nextMode);
    setError(null);
    setForm({
      segment: 'all',
      title: '',
      body: '',
      inApp: nextMode !== 'email',
      email: nextMode !== 'in-app',
      push: false,
    });
    setOpen(true);
  }

  async function send() {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'email') {
        const data = await api<{ queued: number }>('/api/admin/notifications/email-broadcast', {
          method: 'POST',
          json: { segment: form.segment, subject: form.title, body: form.body },
        });
        toast({
          title: `Email broadcast queued for ${data.queued} customers`,
          description: 'Delivery is running in the background. The log updates as each email is sent.',
          tone: 'success',
        });
      } else {
        const channels = mode === 'in-app'
          ? ['IN_APP']
          : [
              ...(form.inApp ? ['IN_APP'] : []),
              ...(form.email ? ['EMAIL'] : []),
              ...(form.push ? ['PUSH'] : []),
            ];
        const data = await api<{ sent: number }>('/api/admin/notifications', {
          method: 'POST',
          json: { segment: form.segment, title: form.title, body: form.body, channels },
        });
        toast({
          title: mode === 'in-app' ? `In-app notification posted to ${data.sent} customers` : `Broadcast sent to ${data.sent} customers`,
          tone: 'success',
        });
      }
      setOpen(false);
      setForm((f) => ({ ...f, title: '', body: '' }));
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not send notification');
    } finally {
      setBusy(false);
    }
  }

  const providerLabel = emailStatus?.provider === 'brevo' ? 'Brevo' : emailStatus?.provider === 'smtp' ? 'SMTP fallback' : 'Simulated';
  const hasChannel = form.inApp || form.email || form.push;
  const canSend = form.title.trim().length >= 2 && form.body.trim().length >= 2 && (mode !== 'broadcast' || hasChannel);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-200 bg-white p-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600"><MailCheck className="h-4 w-4" /></span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[12.5px] font-bold text-ink-900">Email notifications</p>
              <span className={cn('badge !text-[9px]', emailStatus?.provider === 'brevo' ? 'badge-success' : emailStatus?.configured ? 'badge-warning' : 'badge-neutral')}>{providerLabel}</span>
            </div>
            <p className="mt-0.5 text-[10.5px] text-ink-500">
              {emailStatus?.configured
                ? `Branded template · ${emailStatus.senderName} <${emailStatus.senderEmail}>`
                : 'Branded template ready. Add BREVO_API_KEY and BREVO_SENDER_EMAIL to send real email.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={previewEmail} loading={previewBusy}><Eye className="h-3.5 w-3.5" /> Preview template</Button>
          <Button size="sm" onClick={sendTestEmail} loading={emailBusy}><Send className="h-3.5 w-3.5" /> Send test email</Button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <select value={channel} onChange={(e) => setChannel(e.target.value)} className="input h-9 w-[140px] text-[11.5px]">
            <option value="">All channels</option>
            {['IN_APP', 'EMAIL', 'SMS', 'PUSH', 'WHATSAPP'].map((value) => <option key={value} value={value}>{value.toLowerCase()}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="input h-9 w-[130px] text-[11.5px]">
            <option value="">All statuses</option>
            {['PENDING', 'QUEUED', 'SENDING', 'SENT', 'SIMULATED', 'FAILED'].map((value) => <option key={value} value={value}>{value.toLowerCase()}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => openComposer('email')}><Mail className="h-3.5 w-3.5" /> Broadcast email</Button>
          <Button size="sm" variant="outline" onClick={() => openComposer('broadcast')}><Megaphone className="h-3.5 w-3.5" /> Custom broadcast</Button>
          <Button size="sm" onClick={() => openComposer('in-app')}><BellPlus className="h-3.5 w-3.5" /> Post in-app</Button>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="border-b border-ink-100 px-4 py-3">
          <p className="text-[12.5px] font-bold text-ink-900">Delivery log</p>
          <p className="text-[10.5px] text-ink-500">In-app, email, SMS, push and WhatsApp</p>
        </div>
        {loading ? <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-12" />)}</div> : rows.length === 0 ? (
          <p className="p-8 text-center text-[12px] text-ink-500">No notifications logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Customer</th><th>Event</th><th>Channel</th><th>Title</th><th>Status</th><th>Sent</th></tr></thead>
              <tbody>
                {rows.map(({ notification, firstName, lastName, email }) => (
                  <tr key={notification.id}>
                    <td>
                      <p className="font-semibold text-ink-900">{firstName ? `${firstName} ${lastName}` : 'System'}</p>
                      <p className="text-[9.5px] text-ink-400">{email ?? '—'}</p>
                    </td>
                    <td className="text-[10.5px]">{notification.event}</td>
                    <td>
                      <span className="inline-flex items-center gap-1 rounded-md bg-ink-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-ink-600">
                        {CHANNEL_ICON[notification.channel]}{notification.channel.replace('_', '-').toLowerCase()}
                      </span>
                    </td>
                    <td className="max-w-[240px]">
                      <p className="truncate text-[11.5px] font-medium text-ink-800">{notification.title}</p>
                      <p className="truncate text-[10px] text-ink-400">{notification.body}</p>
                    </td>
                    <td>
                      <span className={cn('badge !text-[9px]', notification.status === 'SENT' ? 'badge-success' : notification.status === 'FAILED' ? 'badge-danger' : 'badge-warning')}>{notification.status.toLowerCase()}</span>
                      {notification.error ? <p className="mt-0.5 max-w-[120px] truncate text-[9px] text-rose-500">{notification.error}</p> : null}
                    </td>
                    <td className="whitespace-nowrap text-[10px] text-ink-500">{formatDateTime(notification.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={mode === 'email' ? 'Broadcast an email' : mode === 'in-app' ? 'Post an in-app notification' : 'Send a custom broadcast'}
        description={
          mode === 'email'
            ? 'Queues a branded email to every active customer who has email notifications enabled.'
            : mode === 'in-app'
              ? 'Posts an announcement to each customer’s notification bell and notifications page.'
              : 'Choose the exact channels for this announcement.'
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={send} loading={busy} disabled={!canSend}>
              {mode === 'email' ? <Mail className="h-3.5 w-3.5" /> : mode === 'in-app' ? <BellPlus className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
              {mode === 'email' ? 'Queue email broadcast' : mode === 'in-app' ? 'Post notification' : 'Send broadcast'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Audience" htmlFor="b-segment">
            <Select id="b-segment" value={form.segment} onChange={(e) => setForm({ ...form, segment: e.target.value })}>
              <option value="all">All active customers</option>
              <option value="verified">KYC verified</option>
              <option value="unverified">Unverified</option>
              <option value="admins">Admins only</option>
            </Select>
          </Field>
          <Field label={mode === 'email' ? 'Email subject' : 'Title'} htmlFor="b-title">
            <Input id="b-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={mode === 'email' ? 'Weekend data promo' : 'Scheduled maintenance'} />
          </Field>
          <Field label="Message" htmlFor="b-body"><textarea id="b-body" rows={5} className="input" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
          {mode === 'broadcast' ? (
            <div className="flex flex-wrap gap-3 text-[11.5px] text-ink-700">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={form.inApp} onChange={(e) => setForm({ ...form, inApp: e.target.checked })} className="h-3.5 w-3.5 rounded border-ink-300 text-brand-600" /> In-app</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={form.email} onChange={(e) => setForm({ ...form, email: e.target.checked })} className="h-3.5 w-3.5 rounded border-ink-300 text-brand-600" /> Email</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={form.push} onChange={(e) => setForm({ ...form, push: e.target.checked })} className="h-3.5 w-3.5 rounded border-ink-300 text-brand-600" /> Push</label>
            </div>
          ) : (
            <p className="rounded-lg bg-ink-50 px-3 py-2 text-[10.5px] leading-relaxed text-ink-600">
              {mode === 'email'
                ? 'Only customers with “Email notifications” enabled receive this. Delivery is queued and the log below shows the result for each recipient.'
                : 'Everyone selected receives this in their notification bell. No email is sent.'}
            </p>
          )}
          {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
        </div>
      </Modal>

      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Email template preview"
        description="This is the exact responsive HTML sent to customers."
        size="lg"
        footer={<Button variant="outline" onClick={() => setPreviewOpen(false)}>Close preview</Button>}
      >
        {emailPreview ? (
          <iframe
            title="Email template preview"
            srcDoc={emailPreview}
            sandbox=""
            className="h-[600px] w-full rounded-xl border border-ink-200 bg-white"
          />
        ) : null}
      </Modal>
    </div>
  );
}
