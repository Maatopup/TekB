'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Loader2, MessageCircle, Play, Save, Send, Smartphone, Webhook } from 'lucide-react';
import { api, ApiClientError, copyToClipboard } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, Field, Input } from '@/components/ui';
import { useToast } from '@/components/toast';

interface Config {
  enabled: boolean;
  provider: {
    id: string;
    status: string;
    baseUrl: string | null;
    phoneNumberId: string;
    businessAccountId: string;
    hasAccessToken: boolean;
    hasAppSecret: boolean;
    verifyToken: string;
    accessTokenLastFour: string | null;
  } | null;
  webhookPath: string;
  publicUrl: string;
  sessions: Array<{ id: string; waId: string; userId: string | null; state: string; lastMessageAt: string | null }>;
  messages: Array<{ id: string; waId: string; direction: string; body: string; status: string; createdAt: string }>;
}

interface SimMessage { direction: 'INBOUND' | 'OUTBOUND'; body: string }

export function WhatsappClient() {
  const { toast } = useToast();
  const [data, setData] = useState<Config | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({ enabled: false, phoneNumberId: '', businessAccountId: '', accessToken: '', verifyToken: '', appSecret: '', welcome: '' });
  const [simPhone, setSimPhone] = useState('08031234567');
  const [simText, setSimText] = useState('hi');
  const [chat, setChat] = useState<SimMessage[]>([]);
  const [simBusy, setSimBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<Config>('/api/admin/whatsapp');
      setData(res);
      setForm((current) => ({
        ...current,
        enabled: res.enabled,
        phoneNumberId: res.provider?.phoneNumberId ?? '',
        businessAccountId: res.provider?.businessAccountId ?? '',
        verifyToken: res.provider?.verifyToken ?? '',
      }));
    } catch (err) {
      toast({ title: 'Could not load WhatsApp settings', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  async function save() {
    setBusy(true);
    try {
      await api('/api/admin/whatsapp', {
        method: 'PATCH',
        json: {
          enabled: form.enabled,
          phoneNumberId: form.phoneNumberId,
          businessAccountId: form.businessAccountId,
          ...(form.accessToken ? { accessToken: form.accessToken } : {}),
          ...(form.verifyToken ? { verifyToken: form.verifyToken } : {}),
          ...(form.appSecret ? { appSecret: form.appSecret } : {}),
        },
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
      toast({ title: 'WhatsApp settings saved', tone: 'success' });
      setForm((f) => ({ ...f, accessToken: '', appSecret: '' }));
      void load();
    } catch (err) {
      toast({ title: 'Could not save settings', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function simulate() {
    if (!simText.trim()) return;
    const text = simText.trim();
    setChat((current) => [...current, { direction: 'INBOUND', body: text }]);
    setSimText('');
    setSimBusy(true);
    try {
      const res = await api<{ result: { replies: string[] } }>('/api/admin/whatsapp', { method: 'POST', json: { phone: simPhone, text } });
      setChat((current) => [...current, ...res.result.replies.map((body) => ({ direction: 'OUTBOUND' as const, body }))]);
    } catch (err) {
      setChat((current) => [...current, { direction: 'OUTBOUND', body: err instanceof ApiClientError ? `Error: ${err.message}` : 'Simulator failed' }]);
    } finally {
      setSimBusy(false);
    }
  }

  if (loading) return <div className="space-y-3">{[0, 1].map((i) => <div key={i} className="skeleton h-40" />)}</div>;

  const webhookUrl = `${data?.publicUrl ?? ''}${data?.webhookPath ?? '/api/webhooks/whatsapp'}`;

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
      <div className="space-y-4">
        <div className="card p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-display text-[15px] font-bold text-ink-900">WhatsApp Cloud API</p>
              <p className="text-[11px] text-ink-500">Customers can transact with their existing wallet over WhatsApp.</p>
            </div>
            <button type="button" onClick={() => setForm({ ...form, enabled: !form.enabled })} className={cn('relative h-6 w-11 rounded-full transition', form.enabled ? 'bg-emerald-500' : 'bg-ink-200')} aria-label="Toggle WhatsApp bot">
              <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', form.enabled ? 'left-[22px]' : 'left-0.5')} />
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Phone number ID" htmlFor="wa-phone"><Input id="wa-phone" value={form.phoneNumberId} onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })} placeholder="109876543210987" /></Field>
            <Field label="Business account ID" htmlFor="wa-business"><Input id="wa-business" value={form.businessAccountId} onChange={(e) => setForm({ ...form, businessAccountId: e.target.value })} /></Field>
            <Field label="Access token" htmlFor="wa-token" hint={data?.provider?.hasAccessToken ? `Saved ••••${data.provider.accessTokenLastFour}` : 'Not set'}>
              <Input id="wa-token" type="password" value={form.accessToken} onChange={(e) => setForm({ ...form, accessToken: e.target.value })} placeholder="Leave blank to keep" />
            </Field>
            <Field label="App secret" htmlFor="wa-secret" hint={data?.provider?.hasAppSecret ? 'Saved' : 'Used to verify webhook signatures'}>
              <Input id="wa-secret" type="password" value={form.appSecret} onChange={(e) => setForm({ ...form, appSecret: e.target.value })} placeholder="Leave blank to keep" />
            </Field>
            <Field label="Webhook verify token" htmlFor="wa-verify"><Input id="wa-verify" value={form.verifyToken} onChange={(e) => setForm({ ...form, verifyToken: e.target.value })} /></Field>
            <Field label="Provider status" htmlFor="wa-status"><Input id="wa-status" value={data?.provider?.status ?? 'Not configured'} disabled /></Field>
          </div>

          <div className="mt-3 flex items-center gap-2 rounded-xl bg-ink-50 p-3">
            <Webhook className="h-4 w-4 shrink-0 text-brand-600" />
            <div className="min-w-0 flex-1">
              <p className="text-[9.5px] font-bold uppercase tracking-wider text-ink-400">Webhook callback URL</p>
              <p className="truncate font-mono text-[10.5px] text-ink-700">{webhookUrl}</p>
            </div>
            <button type="button" onClick={async () => { await copyToClipboard(webhookUrl); toast({ title: 'Webhook URL copied', tone: 'success' }); }} className="text-ink-400 hover:text-ink-700" aria-label="Copy webhook URL"><Copy className="h-3.5 w-3.5" /></button>
          </div>

          <Button onClick={save} loading={busy} className="mt-4 w-full">
            {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />} {saved ? 'Saved' : 'Save configuration'}
          </Button>
        </div>

        <div className="card overflow-hidden">
          <div className="border-b border-ink-100 px-4 py-3">
            <p className="text-[12.5px] font-bold text-ink-900">Active bot sessions</p>
            <p className="text-[10.5px] text-ink-500">Numbers mid-conversation right now</p>
          </div>
          {!data?.sessions.length ? <p className="p-4 text-[11.5px] text-ink-500">No active sessions.</p> : (
            <div className="divide-y divide-ink-100">
              {data.sessions.slice(0, 8).map((session) => (
                <div key={session.id} className="flex items-center gap-2 px-4 py-2.5">
                  <Smartphone className="h-3.5 w-3.5 text-ink-300" />
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[11px] font-semibold text-ink-900">{session.waId}</p>
                    <p className="text-[9.5px] text-ink-400">{session.userId ? 'linked to account' : 'unlinked'} · {session.state}</p>
                  </div>
                  <p className="text-[9.5px] text-ink-400">{session.lastMessageAt ? formatDateTime(session.lastMessageAt) : '—'}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-4">
        <div className="card p-5">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-50 text-emerald-600"><MessageCircle className="h-4 w-4" /></span>
            <div>
              <p className="text-[13px] font-bold text-ink-900">Bot simulator</p>
              <p className="text-[10.5px] text-ink-500">Drive the real bot logic without WhatsApp credentials.</p>
            </div>
          </div>
          <Field label="Customer phone" htmlFor="sim-phone" className="mt-3"><Input id="sim-phone" value={simPhone} onChange={(e) => setSimPhone(e.target.value)} /></Field>
          <div className="mt-3 h-[300px] overflow-y-auto rounded-xl bg-[#ECE5DD] p-3">
            {chat.length === 0 ? (
              <p className="mt-16 text-center text-[11px] text-ink-500">Send “hi” to start the conversation.</p>
            ) : (
              <div className="space-y-2">
                {chat.map((message, index) => (
                  <div key={index} className={cn('max-w-[85%] whitespace-pre-wrap rounded-xl px-3 py-2 text-[11.5px] shadow-sm', message.direction === 'INBOUND' ? 'ml-auto bg-[#DCF8C6] text-ink-900' : 'bg-white text-ink-800')}>
                    {message.body}
                  </div>
                ))}
                {simBusy ? <div className="flex w-12 items-center justify-center rounded-xl bg-white px-3 py-2 shadow-sm"><Loader2 className="h-3 w-3 animate-spin text-ink-400" /></div> : null}
              </div>
            )}
          </div>
          <form onSubmit={(event) => { event.preventDefault(); void simulate(); }} className="mt-2 flex gap-2">
            <Input value={simText} onChange={(e) => setSimText(e.target.value)} placeholder="Type a message…" />
            <Button type="submit" loading={simBusy}><Send className="h-3.5 w-3.5" /></Button>
          </form>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {['hi', '1', '2', '3', '4', '7'].map((text) => (
              <button key={text} type="button" onClick={() => { setSimText(text); }} className="rounded-full bg-ink-100 px-2.5 py-1 text-[10px] font-semibold text-ink-600 hover:bg-ink-200">{text === 'hi' ? 'Hi' : `Menu ${text}`}</button>
            ))}
          </div>
        </div>

        <div className="card overflow-hidden">
          <div className="border-b border-ink-100 px-4 py-3"><p className="text-[12.5px] font-bold text-ink-900">Recent messages</p></div>
          {!data?.messages.length ? <p className="p-4 text-[11.5px] text-ink-500">No messages yet.</p> : (
            <div className="max-h-[280px] divide-y divide-ink-100 overflow-y-auto">
              {data.messages.slice(0, 14).map((message) => (
                <div key={message.id} className="px-4 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn('badge !px-1.5 !py-0 !text-[8.5px]', message.direction === 'INBOUND' ? 'badge-brand' : 'badge-neutral')}>{message.direction.toLowerCase()}</span>
                    <span className="text-[9px] text-ink-400">{formatDateTime(message.createdAt)}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[10.5px] text-ink-600">{message.body}</p>
                  <p className="text-[9px] text-ink-400">{message.waId}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
