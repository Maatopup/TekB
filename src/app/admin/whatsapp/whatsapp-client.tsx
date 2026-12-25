'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, Clock, Copy, Loader2, MessageCircle, Phone, Save, Send, ShieldCheck, Smartphone, UsersRound, Wallet, Webhook } from 'lucide-react';
import { api, ApiClientError, copyToClipboard, formatNairaClient } from '@/lib/client';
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
    canSend: boolean;
    canReceive: boolean;
  } | null;
  webhookPath: string;
  publicUrl: string;
  contact: {
    whatsappNumber: string;
    supportPhone: string;
    supportEmail: string;
    supportHours: string;
  };
  admin: { name: string; phone: string; walletBalance: number };
  sessions: Array<{ id: string; waId: string; userId: string | null; state: string; lastMessageAt: string | null }>;
  messages: Array<{
    id: string;
    waId: string;
    direction: string;
    body: string;
    status: string;
    payloadJson?: {
      error?: string;
      errorHint?: string;
      errorCode?: number;
      errorSubcode?: number;
      errorType?: string;
      traceId?: string;
      httpStatus?: number;
    } | null;
    createdAt: string;
  }>;
}

interface SimMessage { direction: 'INBOUND' | 'OUTBOUND'; body: string }

export function WhatsappClient() {
  const { toast } = useToast();
  const [data, setData] = useState<Config | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; detail?: string } | null>(null);
  const [sendPhone, setSendPhone] = useState('');
  const [sendBusy, setSendBusy] = useState(false);
  const [sendResult, setSendResult] = useState<{ ok: boolean; message: string; detail?: string; hint?: string } | null>(null);
  const [form, setForm] = useState({ enabled: false, phoneNumberId: '', businessAccountId: '', accessToken: '', verifyToken: '', appSecret: '', welcome: '' });
  const [contactForm, setContactForm] = useState({ whatsappNumber: '', supportPhone: '', supportEmail: '', supportHours: '' });
  const [contactBusy, setContactBusy] = useState(false);
  const [simPhone, setSimPhone] = useState('');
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
      setContactForm({ ...res.contact });
      setSimPhone((current) => current || res.admin.phone);
      setSendPhone((current) => current || res.admin.phone);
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

  async function testConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api<{
        connected: boolean;
        displayPhoneNumber: string | null;
        verifiedName: string | null;
        webhookUrl: string;
      }>('/api/admin/whatsapp/test', { method: 'POST' });
      setTestResult({
        ok: true,
        message: 'Meta read access accepted.',
        detail: `${[res.verifiedName, res.displayPhoneNumber].filter(Boolean).join(' · ') || res.webhookUrl} — this proves the token can read the number, not that it has send permission. Use Send test message below.`,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof ApiClientError ? err.message : 'Could not reach Meta. Check the credentials and try again.',
      });
    } finally {
      setTesting(false);
    }
  }

  async function sendTestMessage() {
    setSendBusy(true);
    setSendResult(null);
    try {
      const res = await api<{
        result: {
          ok: boolean;
          messageId?: string;
          error?: string;
          errorHint?: string;
          errorTitle?: string;
          errorDetail?: string;
          errorCode?: number;
          errorSubcode?: number;
          errorType?: string;
          traceId?: string;
          httpStatus?: number;
        };
        to: string;
      }>('/api/admin/whatsapp/test-send', { method: 'POST', json: { phone: sendPhone } });
      if (res.result.ok) {
        setSendResult({
          ok: true,
          message: 'Meta accepted the test message.',
          detail: `Sent to +${res.to}${res.result.messageId ? ` · ${res.result.messageId}` : ''}`,
        });
      } else {
        const meta = [
          res.result.httpStatus ? `HTTP ${res.result.httpStatus}` : null,
          res.result.errorCode ? `code ${res.result.errorCode}` : null,
          res.result.errorSubcode ? `subcode ${res.result.errorSubcode}` : null,
          res.result.errorType ?? null,
          res.result.traceId ? `trace ${res.result.traceId}` : null,
        ].filter(Boolean).join(' · ');
        setSendResult({
          ok: false,
          message: res.result.error ?? 'Meta rejected the test message.',
          detail: [res.result.errorTitle, res.result.errorDetail, meta].filter(Boolean).join(' — '),
          hint: res.result.errorHint,
        });
      }
      void load();
    } catch (err) {
      setSendResult({
        ok: false,
        message: err instanceof ApiClientError ? err.message : 'Could not send the test message.',
      });
    } finally {
      setSendBusy(false);
    }
  }

  async function saveContacts() {
    setContactBusy(true);
    try {
      await api('/api/admin/whatsapp/contact', { method: 'PATCH', json: contactForm });
      toast({ title: 'Bot contact details saved', tone: 'success' });
      void load();
    } catch (err) {
      toast({ title: 'Could not save contact details', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setContactBusy(false);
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
  const notReady = data?.enabled && (!data.provider || !data.provider.canSend || !data.provider.canReceive);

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

          {webhookUrl.includes('localhost') || webhookUrl.includes('127.0.0.1') ? (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[10.5px] text-amber-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <p>Meta cannot reach a localhost URL. Set the brand&apos;s public domain in Settings so this webhook becomes reachable from the internet.</p>
            </div>
          ) : null}

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Button onClick={save} loading={busy}>
              {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />} {saved ? 'Saved' : 'Save configuration'}
            </Button>
            <Button variant="outline" onClick={testConnection} loading={testing}>
              <ShieldCheck className="h-4 w-4" /> Test Meta connection
            </Button>
          </div>

          {testResult ? (
            <div className={cn('mt-3 rounded-xl border p-3 text-[11px]', testResult.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800')}>
              <p className="font-bold">{testResult.message}</p>
              {testResult.detail ? <p className="mt-0.5 break-all opacity-80">{testResult.detail}</p> : null}
            </div>
          ) : null}

          <div className="mt-3 rounded-xl border border-ink-200 p-3">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-ink-500">Send a real test message</p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-500">
              Calls Meta&apos;s <span className="font-mono">/messages</span> endpoint with the saved token. This is the
              only check that proves the token has <span className="font-mono">whatsapp_business_messaging</span>{' '}
              permission. A standard conversation charge may apply.
            </p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <Input
                value={sendPhone}
                onChange={(event) => setSendPhone(event.target.value)}
                placeholder="08031234567"
                aria-label="Phone number for the WhatsApp test message"
              />
              <Button type="button" variant="outline" onClick={sendTestMessage} loading={sendBusy} className="shrink-0">
                <Send className="h-3.5 w-3.5" /> Send test message
              </Button>
            </div>
            {sendResult ? (
              <div className={cn('mt-2 rounded-lg border p-2.5 text-[10.5px]', sendResult.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800')}>
                <p className="font-bold">{sendResult.message}</p>
                {sendResult.detail ? <p className="mt-0.5 break-all opacity-80">{sendResult.detail}</p> : null}
                {sendResult.hint ? <p className="mt-1 font-semibold">{sendResult.hint}</p> : null}
              </div>
            ) : null}
          </div>

          <div className="mt-3 rounded-xl border border-ink-200 bg-ink-50 p-3">
            <p className="text-[9.5px] font-bold uppercase tracking-wider text-ink-400">Meta setup checklist</p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[10.5px] leading-relaxed text-ink-600">
              <li>Paste the webhook URL above into Meta → WhatsApp → Configuration, with the same verify token.</li>
              <li>Subscribe the app to the <span className="font-mono">messages</span> field so incoming chats reach this bot.</li>
              <li>Enter the Phone number ID, permanent access token and app secret from Meta, then save.</li>
              <li>Press <span className="font-semibold">Test Meta connection</span> to confirm the token can read the phone number, then <span className="font-semibold">Send test message</span> to prove outbound permission.</li>
            </ol>
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-display text-[15px] font-bold text-ink-900">Bot contact details</p>
              <p className="text-[11px] text-ink-500">Shown in the bot menu, support replies and this admin dashboard.</p>
            </div>
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-sky-50 text-sky-600"><Phone className="h-4 w-4" /></span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Bot WhatsApp number" htmlFor="wa-contact-number" hint="The line customers message">
              <Input id="wa-contact-number" value={contactForm.whatsappNumber} onChange={(e) => setContactForm({ ...contactForm, whatsappNumber: e.target.value })} placeholder="2348031234567" />
            </Field>
            <Field label="Support phone" htmlFor="wa-contact-phone" hint="For calls and escalation">
              <Input id="wa-contact-phone" value={contactForm.supportPhone} onChange={(e) => setContactForm({ ...contactForm, supportPhone: e.target.value })} placeholder="08031234567" />
            </Field>
            <Field label="Support email" htmlFor="wa-contact-email">
              <Input id="wa-contact-email" type="email" value={contactForm.supportEmail} onChange={(e) => setContactForm({ ...contactForm, supportEmail: e.target.value })} placeholder="support@yourbrand.ng" />
            </Field>
            <Field label="Support hours" htmlFor="wa-contact-hours">
              <Input id="wa-contact-hours" value={contactForm.supportHours} onChange={(e) => setContactForm({ ...contactForm, supportHours: e.target.value })} placeholder="Mon–Sat, 8am – 8pm WAT" />
            </Field>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-[10.5px] text-ink-400"><Clock className="h-3 w-3" /> Added to every menu and support reply.</p>
            <div className="flex items-center gap-2">
              <Link href="/admin/support" className="inline-flex items-center gap-1 text-[10.5px] font-bold text-brand-700 hover:underline"><UsersRound className="h-3.5 w-3.5" /> More agents</Link>
              <Button onClick={saveContacts} loading={contactBusy} size="sm"><Save className="h-3.5 w-3.5" /> Save contact details</Button>
            </div>
          </div>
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
        <div id="console" className="card scroll-mt-24 p-5">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-50 text-emerald-600"><MessageCircle className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[13px] font-bold text-ink-900">Transaction console</p>
                <span className="badge !text-[8.5px] badge-success">live wallet</span>
              </div>
              <p className="text-[10.5px] text-ink-500">Drive the real bot logic and complete a purchase without leaving this dashboard.</p>
            </div>
          </div>

          <div className="mt-3 rounded-xl border border-ink-200 bg-ink-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[9px] font-bold uppercase tracking-wider text-ink-400">Transacting as</p>
                <p className="truncate text-[12px] font-bold text-ink-900">{data?.admin.name}</p>
                <p className="text-[10.5px] text-ink-500">{data?.admin.phone} · <span className="font-semibold">{formatNairaClient(data?.admin.walletBalance ?? 0)}</span> wallet</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setSimPhone(data?.admin.phone ?? '')} className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-ink-700 shadow-sm ring-1 ring-ink-200 hover:bg-ink-100">My number</button>
                <button type="button" onClick={() => setSimPhone('08031234567')} className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-ink-700 shadow-sm ring-1 ring-ink-200 hover:bg-ink-100">Demo customer</button>
              </div>
            </div>
            {(data?.admin.walletBalance ?? 0) <= 0 ? (
              <p className="mt-2 flex items-center gap-1.5 text-[10px] text-amber-700">
                <Wallet className="h-3 w-3" /> Your admin wallet is empty. <Link href="/dashboard/wallet" className="font-bold underline">Fund it</Link> to complete a live transaction, or use the demo customer.
              </p>
            ) : null}
          </div>

          <Field label="Phone the bot should use" htmlFor="sim-phone" hint="Use your own number to transact directly from this console." className="mt-3">
            <Input id="sim-phone" value={simPhone} onChange={(e) => setSimPhone(e.target.value)} placeholder="08031234567" />
          </Field>
          <div className="mt-3 h-[340px] overflow-y-auto rounded-xl bg-[#ECE5DD] p-3">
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
          <p className="mt-2 text-[10px] leading-snug text-amber-700">
            This runs the real bot. Confirming a purchase debits the selected account&apos;s wallet immediately.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {['hi', '1', '2', '3', '4', '5', '7', 'contact'].map((text) => (
              <button key={text} type="button" onClick={() => { setSimText(text); }} className="rounded-full bg-ink-100 px-2.5 py-1 text-[10px] font-semibold text-ink-600 hover:bg-ink-200">{text === 'hi' ? 'Hi' : text === 'contact' ? 'Contact' : `Menu ${text}`}</button>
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
                    <div className="flex items-center gap-1.5">
                      <span className={cn('badge !px-1.5 !py-0 !text-[8.5px]', message.status === 'FAILED' ? 'badge-danger' : message.status === 'SENT' ? 'badge-success' : 'badge-warning')}>{message.status.toLowerCase()}</span>
                      <span className="text-[9px] text-ink-400">{formatDateTime(message.createdAt)}</span>
                    </div>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[10.5px] text-ink-600">{message.body}</p>
                  {message.status === 'FAILED' && message.payloadJson?.error ? (
                    <div className="mt-0.5">
                      <p className="line-clamp-2 text-[9px] font-semibold text-rose-600">{message.payloadJson.error}</p>
                      {message.payloadJson.errorHint ? (
                        <p className="text-[8.5px] font-semibold text-rose-600">{message.payloadJson.errorHint}</p>
                      ) : null}
                      {message.payloadJson.errorCode || message.payloadJson.httpStatus ? (
                        <p className="text-[8.5px] text-rose-500">
                          {[
                            message.payloadJson.httpStatus ? `HTTP ${message.payloadJson.httpStatus}` : null,
                            message.payloadJson.errorCode ? `code ${message.payloadJson.errorCode}` : null,
                            message.payloadJson.errorSubcode ? `subcode ${message.payloadJson.errorSubcode}` : null,
                            message.payloadJson.errorType ?? null,
                            message.payloadJson.traceId ? `trace ${message.payloadJson.traceId}` : null,
                          ].filter(Boolean).join(' · ')}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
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
