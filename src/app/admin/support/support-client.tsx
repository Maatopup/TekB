'use client';

import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, UsersRound } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useToast } from '@/components/toast';

interface Contact {
  id: string;
  label: string;
  department: string;
  name: string;
  whatsappNumber: string;
  phone: string | null;
  email: string | null;
  availability: string | null;
  isPrimary: boolean;
  isActive: boolean;
}

export function SupportContactsClient() {
  const { toast } = useToast();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Contact | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ label: '', department: 'SUPPORT', name: '', whatsappNumber: '', phone: '', email: '', availability: '', isPrimary: false });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ contacts: Contact[] }>('/api/admin/support-contacts');
      setContacts(data.contacts);
    } catch (err) {
      toast({ title: 'Could not load contacts', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  function open(contact: Contact | 'new') {
    setEditing(contact);
    setError(null);
    if (contact === 'new') {
      setForm({ label: '', department: 'SUPPORT', name: '', whatsappNumber: '', phone: '', email: '', availability: '', isPrimary: false });
    } else {
      setForm({
        label: contact.label,
        department: contact.department,
        name: contact.name,
        whatsappNumber: contact.whatsappNumber,
        phone: contact.phone ?? '',
        email: contact.email ?? '',
        availability: contact.availability ?? '',
        isPrimary: contact.isPrimary,
      });
    }
  }

  async function save() {
    if (editing === null) return;
    setBusy(true);
    setError(null);
    try {
      const payload = { ...form };
      if (editing === 'new') {
        await api('/api/admin/support-contacts', { method: 'POST', json: payload });
      } else {
        await api('/api/admin/support-contacts', { method: 'PATCH', json: { id: editing.id, ...payload } });
      }
      toast({ title: 'Contact saved', tone: 'success' });
      setEditing(null);
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not save contact');
    } finally {
      setBusy(false);
    }
  }

  async function remove(contact: Contact) {
    if (!confirm(`Remove ${contact.label}?`)) return;
    await api(`/api/admin/support-contacts?id=${contact.id}`, { method: 'DELETE' });
    toast({ title: 'Contact removed', tone: 'success' });
    void load();
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-[11.5px] text-ink-500">{contacts.filter((c) => c.isActive).length} active contact channels shown to customers.</p>
        <Button size="sm" onClick={() => open('new')}><Plus className="h-3.5 w-3.5" /> Add contact</Button>
      </div>

      {loading ? <div className="grid gap-3 md:grid-cols-2">{[0, 1].map((i) => <div key={i} className="skeleton h-32" />)}</div> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {contacts.map((contact) => (
            <div key={contact.id} className="card p-4">
              <div className="flex items-start justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><UsersRound className="h-4 w-4" /></span>
                <div className="flex gap-1">
                  {contact.isPrimary ? <span className="badge !text-[9px] badge-brand">primary</span> : null}
                  <span className={cn('badge !text-[9px]', contact.isActive ? 'badge-success' : 'badge-neutral')}>{contact.isActive ? 'active' : 'off'}</span>
                </div>
              </div>
              <p className="mt-2 font-display text-[13.5px] font-bold text-ink-900">{contact.label}</p>
              <p className="text-[10.5px] text-ink-400">{contact.name} · {contact.department}</p>
              <p className="mt-2 font-mono text-[11px] text-ink-700">{contact.whatsappNumber}</p>
              <p className="text-[10px] text-ink-400">{contact.availability ?? 'Always available'}</p>
              <div className="mt-3 flex gap-1.5">
                <Button size="sm" variant="outline" onClick={() => open(contact)}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                <Button size="sm" variant="ghost" onClick={() => remove(contact)}><Trash2 className="h-3.5 w-3.5" /> Remove</Button>
              </div>
            </div>
          ))}
          {contacts.length === 0 ? <p className="col-span-full py-8 text-center text-[12px] text-ink-500">No support contacts configured.</p> : null}
        </div>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add support contact' : 'Edit support contact'}
        description="Shown on the website and used for WhatsApp escalation."
        footer={<><Button variant="outline" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Save contact</Button></>}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Label" htmlFor="s-label"><Input id="s-label" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Customer support" /></Field>
          <Field label="Department" htmlFor="s-dept">
            <Select id="s-dept" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}>
              {['SUPPORT', 'SALES', 'TECHNICAL', 'BILLING'].map((dep) => <option key={dep} value={dep}>{dep.toLowerCase()}</option>)}
            </Select>
          </Field>
          <Field label="Agent name" htmlFor="s-name"><Input id="s-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="WhatsApp number" htmlFor="s-wa" hint="Include country code"><Input id="s-wa" value={form.whatsappNumber} onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })} placeholder="2348031234567" /></Field>
          <Field label="Phone" htmlFor="s-phone"><Input id="s-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Email" htmlFor="s-email"><Input id="s-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Availability" htmlFor="s-avail" className="sm:col-span-2"><Input id="s-avail" value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })} placeholder="Mon–Sat, 8am – 8pm WAT" /></Field>
          <label className="flex items-center gap-2 text-[12px] text-ink-700 sm:col-span-2"><input type="checkbox" checked={form.isPrimary} onChange={(e) => setForm({ ...form, isPrimary: e.target.checked })} className="h-4 w-4 rounded border-ink-300 text-brand-600" /> Show as primary support channel</label>
        </div>
        {error ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
      </Modal>
    </div>
  );
}
