'use client';

import { useCallback, useEffect, useState } from 'react';
import { Boxes, KeyRound, PackagePlus, Plus, Upload } from 'lucide-react';
import { api, ApiClientError, formatNairaClient } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useToast } from '@/components/toast';

interface PinProduct {
  id: string;
  service: string;
  providerKind: string;
  code: string;
  name: string;
  description: string | null;
  faceValue: number;
  price: number;
  effectivePrice: number;
  costPrice: number;
  source: string;
  lowStockThreshold: number;
  isActive: boolean;
  stock: number;
  sold: number;
}

interface Batch {
  id: string;
  quantity: number;
  fileName: string | null;
  notes: string | null;
  createdAt: string;
  productId: string;
}

export function PinsClient() {
  const { toast } = useToast();
  const [products, setProducts] = useState<PinProduct[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [uploadFor, setUploadFor] = useState<PinProduct | null>(null);
  const [pinsText, setPinsText] = useState('');
  const [notes, setNotes] = useState('');
  const [form, setForm] = useState({
    service: 'RECHARGE_PIN',
    providerKind: 'MTN',
    code: '',
    name: '',
    faceValue: '500',
    price: '480',
    costPrice: '460',
    source: 'MANUAL',
    lowStockThreshold: '10',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ products: PinProduct[]; batches: Batch[] }>('/api/admin/pins');
      setProducts(data.products);
      setBatches(data.batches);
    } catch (err) {
      toast({ title: 'Could not load PIN inventory', description: err instanceof ApiClientError ? err.message : undefined, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  async function addProduct() {
    setBusy(true);
    setError(null);
    try {
      await api('/api/admin/pins', {
        method: 'POST',
        json: {
          service: form.service,
          providerKind: form.providerKind,
          code: form.code,
          name: form.name,
          faceValue: Math.round(Number(form.faceValue || 0) * 100),
          price: Math.round(Number(form.price || 0) * 100),
          costPrice: Math.round(Number(form.costPrice || 0) * 100),
          source: form.source,
          lowStockThreshold: Number(form.lowStockThreshold || 10),
        },
      });
      toast({ title: 'PIN product created', tone: 'success' });
      setAddOpen(false);
      setForm({ ...form, code: '', name: '' });
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not create product');
    } finally {
      setBusy(false);
    }
  }

  async function uploadPins() {
    if (!uploadFor) return;
    const pins = pinsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, index) => {
        const [first, second] = line.split(',').map((part) => part.trim());
        if (second) return { serial: first, pin: second };
        return { serial: `${uploadFor.code}-${Date.now()}-${index + 1}`, pin: first };
      });

    if (pins.length === 0) {
      setError('Paste at least one PIN');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ result: { inserted: number; duplicates: number } }>('/api/admin/pins/upload', {
        method: 'POST',
        json: { productId: uploadFor.id, pins, notes: notes || undefined },
      });
      toast({ title: `${data.result.inserted} PINs uploaded`, description: data.result.duplicates ? `${data.result.duplicates} duplicates skipped` : 'Inventory is live.', tone: 'success' });
      setUploadFor(null);
      setPinsText('');
      setNotes('');
      void load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <span className="badge badge-brand">{products.reduce((acc, p) => acc + p.stock, 0)} in stock</span>
          <span className="badge badge-success">{products.reduce((acc, p) => acc + p.sold, 0)} sold</span>
          <span className="badge badge-warning">{products.filter((p) => p.source === 'MANUAL' && p.stock <= p.lowStockThreshold).length} low stock</span>
        </div>
        <Button size="sm" onClick={() => { setAddOpen(true); setError(null); }}><Plus className="h-3.5 w-3.5" /> New PIN product</Button>
      </div>

      {loading ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-36" />)}</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => {
            const low = product.source === 'MANUAL' && product.stock <= product.lowStockThreshold;
            return (
              <div key={product.id} className="card p-4">
                <div className="flex items-start justify-between">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
                    {product.service === 'EXAM_PIN' ? <Boxes className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
                  </span>
                  <div className="flex gap-1">
                    <span className="badge !text-[9px] badge-neutral">{product.service === 'EXAM_PIN' ? 'exam' : 'recharge'}</span>
                    <span className={cn('badge !text-[9px]', product.isActive ? 'badge-success' : 'badge-neutral')}>{product.isActive ? 'active' : 'off'}</span>
                  </div>
                </div>
                <p className="mt-2 font-display text-[13.5px] font-bold text-ink-900">{product.name}</p>
                <p className="text-[10.5px] text-ink-400">{product.code} · {product.providerKind} · {product.source.toLowerCase()}</p>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-ink-50 py-1.5">
                    <p className={cn('text-[14px] font-extrabold', low ? 'text-rose-600' : 'text-ink-900')}>{product.stock}</p>
                    <p className="text-[8.5px] uppercase tracking-wider text-ink-400">stock</p>
                  </div>
                  <div className="rounded-lg bg-ink-50 py-1.5">
                    <p className="text-[14px] font-extrabold text-ink-900">{product.sold}</p>
                    <p className="text-[8.5px] uppercase tracking-wider text-ink-400">sold</p>
                  </div>
                  <div className="rounded-lg bg-ink-50 py-1.5">
                    <p className="text-[14px] font-extrabold text-ink-900">{formatNairaClient(product.effectivePrice)}</p>
                    <p className="text-[8.5px] uppercase tracking-wider text-ink-400">
                      {product.effectivePrice !== product.price ? `price · was ${formatNairaClient(product.price)}` : 'price'}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex gap-1.5">
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => { setUploadFor(product); setError(null); }} disabled={product.source !== 'MANUAL'}>
                    <Upload className="h-3.5 w-3.5" /> Upload
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await api('/api/admin/pins', { method: 'PATCH', json: { id: product.id, isActive: !product.isActive } });
                      void load();
                    }}
                  >
                    {product.isActive ? 'Disable' : 'Enable'}
                  </Button>
                </div>
                {low ? <p className="mt-2 text-[10px] font-semibold text-rose-600">Low stock — upload more PINs to keep selling.</p> : null}
              </div>
            );
          })}
          {products.length === 0 ? (
            <div className="card col-span-full p-10 text-center">
              <PackagePlus className="mx-auto h-8 w-8 text-ink-300" />
              <p className="mt-2 text-[13px] font-semibold text-ink-700">No PIN products yet</p>
              <p className="text-[11.5px] text-ink-500">Create a product then upload your PIN inventory.</p>
            </div>
          ) : null}
        </div>
      )}

      <div className="card mt-5 overflow-hidden">
        <div className="border-b border-ink-100 px-4 py-3">
          <p className="text-[12.5px] font-bold text-ink-900">Recent uploads</p>
          <p className="text-[10.5px] text-ink-500">Batch history for manual inventory</p>
        </div>
        {batches.length === 0 ? (
          <p className="p-4 text-[11.5px] text-ink-500">No batches uploaded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Batch</th><th>Quantity</th><th>Notes</th><th>Date</th></tr></thead>
              <tbody>
                {batches.map((batch) => (
                  <tr key={batch.id}>
                    <td className="font-mono text-[10.5px]">{batch.id.slice(0, 8)}</td>
                    <td className="font-semibold">{batch.quantity}</td>
                    <td className="text-[11px] text-ink-500">{batch.notes ?? '—'}</td>
                    <td className="text-[10.5px] text-ink-500">{formatDateTime(batch.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="New PIN product"
        footer={<><Button variant="outline" onClick={() => setAddOpen(false)} disabled={busy}>Cancel</Button><Button onClick={addProduct} loading={busy}>Create product</Button></>}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Service" htmlFor="pin-service">
            <Select id="pin-service" value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })}>
              <option value="RECHARGE_PIN">Recharge PIN</option>
              <option value="EXAM_PIN">Exam PIN</option>
            </Select>
          </Field>
          <Field label="Network / exam body" htmlFor="pin-kind"><Input id="pin-kind" value={form.providerKind} onChange={(e) => setForm({ ...form, providerKind: e.target.value.toUpperCase() })} placeholder="MTN or WAEC" /></Field>
          <Field label="Code" htmlFor="pin-code"><Input id="pin-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="MTN-500" /></Field>
          <Field label="Name" htmlFor="pin-name"><Input id="pin-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="MTN ₦500 recharge PIN" /></Field>
          <Field label="Face value (₦)" htmlFor="pin-face"><Input id="pin-face" inputMode="decimal" value={form.faceValue} onChange={(e) => setForm({ ...form, faceValue: e.target.value })} /></Field>
          <Field label="Selling price (₦)" htmlFor="pin-price"><Input id="pin-price" inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
          <Field label="Cost price (₦)" htmlFor="pin-cost"><Input id="pin-cost" inputMode="decimal" value={form.costPrice} onChange={(e) => setForm({ ...form, costPrice: e.target.value })} /></Field>
          <Field label="Source" htmlFor="pin-source">
            <Select id="pin-source" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
              <option value="MANUAL">Manual inventory</option>
              <option value="API">External PIN API</option>
            </Select>
          </Field>
        </div>
        {error ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
      </Modal>

      <Modal
        open={Boolean(uploadFor)}
        onClose={() => setUploadFor(null)}
        title={`Upload PINs · ${uploadFor?.name ?? ''}`}
        description="One PIN per line. Optionally use serial,pin. Duplicates are skipped automatically."
        size="lg"
        footer={<><Button variant="outline" onClick={() => setUploadFor(null)} disabled={busy}>Cancel</Button><Button onClick={uploadPins} loading={busy}><Upload className="h-3.5 w-3.5" /> Upload inventory</Button></>}
      >
        <Field label="PINs" htmlFor="pins-text">
          <textarea id="pins-text" rows={7} className="input font-mono text-[11.5px]" value={pinsText} onChange={(e) => setPinsText(e.target.value)} placeholder={'2341234567890123\n2341234567890124,SN-0002'} />
        </Field>
        <Field label="Batch note" htmlFor="pins-note" className="mt-3">
          <Input id="pins-note" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. MTN April batch" />
        </Field>
        <p className="mt-2 text-[10.5px] text-ink-400">{pinsText.split('\n').filter((line) => line.trim()).length} PIN line(s) detected. Each PIN is encrypted and locked to a single sale.</p>
        {error ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
      </Modal>
    </div>
  );
}
