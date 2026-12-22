'use client';

import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, ShoppingBag, Tag, Trash2 } from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useToast } from '@/components/toast';

interface Item {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  category: string;
  price: number;
  compareAtPrice: number | null;
  badge: string | null;
  planCode: string | null;
  isActive: boolean;
}

export function StorefrontClient() {
  const { toast } = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Item | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ title: '', description: '', category: 'DATA', price: '', compareAtPrice: '', badge: '', planCode: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ items: Item[] }>('/api/admin/storefront');
      setItems(data.items);
    } catch (err) {
      toast({ title: 'Could not load storefront', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  function open(item: Item | 'new') {
    setEditing(item);
    setError(null);
    if (item === 'new') {
      setForm({ title: '', description: '', category: 'DATA', price: '', compareAtPrice: '', badge: '', planCode: '' });
    } else {
      setForm({
        title: item.title,
        description: item.description ?? '',
        category: item.category,
        price: (item.price / 100).toFixed(2),
        compareAtPrice: item.compareAtPrice ? (item.compareAtPrice / 100).toFixed(2) : '',
        badge: item.badge ?? '',
        planCode: item.planCode ?? '',
      });
    }
  }

  async function save() {
    if (editing === null) return;
    setBusy(true);
    setError(null);
    try {
      const payload = {
        title: form.title,
        description: form.description || undefined,
        category: form.category,
        price: Math.round(Number(form.price || 0) * 100),
        compareAtPrice: form.compareAtPrice ? Math.round(Number(form.compareAtPrice) * 100) : undefined,
        badge: form.badge || undefined,
        planCode: form.planCode || undefined,
      };
      if (editing === 'new') {
        await api('/api/admin/storefront', { method: 'POST', json: payload });
      } else {
        await api('/api/admin/storefront', { method: 'PATCH', json: { id: editing.id, ...payload } });
      }
      toast({ title: 'Store item saved', tone: 'success' });
      setEditing(null);
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not save item');
    } finally {
      setBusy(false);
    }
  }

  async function archive(item: Item) {
    if (!confirm(`Archive ${item.title}?`)) return;
    await api(`/api/admin/storefront?id=${item.id}`, { method: 'DELETE' });
    toast({ title: 'Item archived', tone: 'success' });
    void load();
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-[11.5px] text-ink-500">{items.filter((item) => item.isActive).length} live deals shown on the storefront.</p>
        <Button size="sm" onClick={() => open('new')}><Plus className="h-3.5 w-3.5" /> Add deal</Button>
      </div>

      {loading ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-36" />)}</div> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <div key={item.id} className="card overflow-hidden">
              <div className="relative flex h-20 items-center justify-center bg-gradient-to-br from-brand-50 to-accent/10">
                <ShoppingBag className="h-7 w-7 text-brand-400" />
                {item.badge ? <span className="absolute left-2 top-2 badge badge-brand !text-[9px]">{item.badge}</span> : null}
                <span className={cn('absolute right-2 top-2 badge !text-[9px]', item.isActive ? 'badge-success' : 'badge-neutral')}>{item.isActive ? 'live' : 'off'}</span>
              </div>
              <div className="p-3.5">
                <p className="text-[9.5px] font-semibold uppercase tracking-wider text-ink-400">{item.category}</p>
                <p className="font-display text-[13px] font-bold text-ink-900">{item.title}</p>
                <p className="line-clamp-1 text-[10.5px] text-ink-500">{item.description ?? '—'}</p>
                <div className="mt-2 flex items-center justify-between">
                  <div>
                    <p className="text-[13px] font-extrabold text-brand-700">{formatNairaClient(item.price)}</p>
                    {item.compareAtPrice ? <p className="text-[9.5px] text-ink-400 line-through">{formatNairaClient(item.compareAtPrice)}</p> : null}
                  </div>
                  <div className="flex gap-1">
                    <button type="button" onClick={() => open(item)} className="grid h-7 w-7 place-items-center rounded-lg text-ink-500 hover:bg-ink-100"><Pencil className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => archive(item)} className="grid h-7 w-7 place-items-center rounded-lg text-rose-500 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              </div>
            </div>
          ))}
          {items.length === 0 ? <p className="col-span-full py-8 text-center text-[12px] text-ink-500">No storefront deals yet.</p> : null}
        </div>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add storefront deal' : 'Edit storefront deal'}
        description="Deals override the normal plan price at checkout."
        footer={<><Button variant="outline" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Save deal</Button></>}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title" htmlFor="sf-title" className="sm:col-span-2"><Input id="sf-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="2GB data for ₦900" /></Field>
          <Field label="Description" htmlFor="sf-desc" className="sm:col-span-2"><Input id="sf-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label="Category" htmlFor="sf-cat">
            <Select id="sf-cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="DATA">Data</option>
              <option value="CABLE">Cable TV</option>
            </Select>
          </Field>
          <Field label="Linked plan code" htmlFor="sf-plan" hint="Must match a catalogue plan"><Input id="sf-plan" value={form.planCode} onChange={(e) => setForm({ ...form, planCode: e.target.value })} /></Field>
          <Field label="Deal price (₦)" htmlFor="sf-price"><Input id="sf-price" inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
          <Field label="Compare-at price (₦)" htmlFor="sf-compare"><Input id="sf-compare" inputMode="decimal" value={form.compareAtPrice} onChange={(e) => setForm({ ...form, compareAtPrice: e.target.value })} /></Field>
          <Field label="Badge" htmlFor="sf-badge" className="sm:col-span-2"><Input id="sf-badge" value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })} placeholder="Hot deal" /></Field>
        </div>
        {error ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
      </Modal>
    </div>
  );
}
