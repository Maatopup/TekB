'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ImagePlus,
  MapPin,
  Package,
  Pencil,
  Plus,
  ShoppingBag,
  Tags,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { api, ApiClientError, formatDateClient, formatNairaClient } from '@/lib/client';
import { cn } from '@/lib/cn';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useToast } from '@/components/toast';
import type { DeliveryAddress, StoreVariation } from '@/components/store/store-grid';

interface Category {
  id: string;
  name: string;
  slug: string;
}

interface Item {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  category: string;
  price: number;
  compareAtPrice: number | null;
  badge: string | null;
  imageUrl: string | null;
  planCode: string | null;
  requiresShipping: boolean;
  variations: StoreVariation[];
  isActive: boolean;
}

interface Order {
  id: string;
  reference: string;
  amount: number;
  status: string;
  shippingJson: DeliveryAddress | null;
  variationJson: Record<string, string> | null;
  createdAt: string;
  itemTitle: string;
  itemCategory: string | null;
  customerName: string;
  customerEmail: string | null;
}

interface VariationDraft {
  name: string;
  options: string;
}

const DEFAULT_FORM = {
  title: '',
  description: '',
  category: 'DATA',
  price: '',
  compareAtPrice: '',
  badge: '',
  planCode: '',
};

export function StorefrontClient() {
  const { toast } = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'deals' | 'orders'>('deals');
  const [editing, setEditing] = useState<Item | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [newCategory, setNewCategory] = useState('');
  const [requiresShipping, setRequiresShipping] = useState(false);
  const [variations, setVariations] = useState<VariationDraft[]>([]);
  const [categoryModal, setCategoryModal] = useState(false);
  const [categoryName, setCategoryName] = useState('');
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [orderBusy, setOrderBusy] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ items: Item[]; categories: Category[]; orders: Order[] }>(
        '/api/admin/storefront',
      );
      setItems(data.items);
      setCategories(data.categories);
      setOrders(data.orders);
    } catch (err) {
      toast({
        title: 'Could not load storefront',
        description: err instanceof ApiClientError ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  function open(item: Item | 'new') {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setImageFile(null);
    setRemoveImage(false);
    setImagePreview(item === 'new' ? null : item.imageUrl);
    if (imageInputRef.current) imageInputRef.current.value = '';
    setEditing(item);
    setError(null);
    setNewCategory('');
    if (item === 'new') {
      setForm({ ...DEFAULT_FORM, category: categories[0]?.name ?? 'DATA' });
      setRequiresShipping(false);
      setVariations([]);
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
      setRequiresShipping(item.requiresShipping);
      setVariations(item.variations.map((group) => ({ name: group.name, options: group.options.join(', ') })));
    }
  }

  function selectImage(file: File) {
    setError(null);
    if (file.type && !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Product image must be a PNG, JPG or WebP file');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Product image must be 4 MB or smaller');
      return;
    }
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const preview = URL.createObjectURL(file);
    previewUrlRef.current = preview;
    setImageFile(file);
    setImagePreview(preview);
    setRemoveImage(false);
  }

  function clearImage() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setImageFile(null);
    setImagePreview(null);
    setRemoveImage(true);
    if (imageInputRef.current) imageInputRef.current.value = '';
  }

  async function save() {
    if (editing === null) return;
    setBusy(true);
    setError(null);
    try {
      const category = (form.category === '__new' ? newCategory : form.category).trim();
      if (!category) {
        setError('Enter a category name');
        setBusy(false);
        return;
      }
      const cleanVariations = variations
        .map((group) => ({
          name: group.name.trim(),
          options: group.options.split(',').map((option) => option.trim()).filter(Boolean),
        }))
        .filter((group) => group.name && group.options.length > 0);

      const payload = {
        title: form.title,
        description: form.description || '',
        category: category.toUpperCase(),
        price: Math.round(Number(form.price || 0) * 100),
        compareAtPrice: form.compareAtPrice ? Math.round(Number(form.compareAtPrice) * 100) : undefined,
        badge: form.badge || '',
        planCode: form.planCode || '',
        requiresShipping,
        variations: cleanVariations,
      };
      const saved = editing === 'new'
        ? await api<{ item: { id: string } }>('/api/admin/storefront', { method: 'POST', json: payload })
        : await api<{ item: { id: string } }>('/api/admin/storefront', { method: 'PATCH', json: { id: editing.id, ...payload } });

      let imageError: string | null = null;
      try {
        if (imageFile) {
          const upload = new FormData();
          upload.append('id', saved.item.id);
          upload.append('file', imageFile);
          await api('/api/admin/storefront/image', { method: 'POST', body: upload });
        } else if (removeImage) {
          await api(`/api/admin/storefront/image?id=${encodeURIComponent(saved.item.id)}`, {
            method: 'DELETE',
          });
        }
      } catch (err) {
        imageError = err instanceof ApiClientError ? err.message : 'Could not upload the image';
      }

      if (imageError) {
        toast({
          title: 'Product saved — image not updated',
          description: imageError,
          tone: 'error',
        });
      } else {
        toast({ title: 'Store item saved', tone: 'success' });
      }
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

  async function addCategory() {
    setCategoryBusy(true);
    setCategoryError(null);
    try {
      const data = await api<{ category: Category }>('/api/admin/storefront/categories', {
        method: 'POST',
        json: { name: categoryName },
      });
      setCategoryName('');
      setCategories((current) => [...current, data.category].sort((a, b) => a.name.localeCompare(b.name)));
      toast({ title: 'Category added', tone: 'success' });
      if (editing === 'new') setForm((current) => ({ ...current, category: data.category.name }));
    } catch (err) {
      setCategoryError(err instanceof ApiClientError ? err.message : 'Could not add category');
    } finally {
      setCategoryBusy(false);
    }
  }

  async function removeCategory(category: Category) {
    if (!confirm(`Remove the ${category.name} category?`)) return;
    setCategoryError(null);
    try {
      await api(`/api/admin/storefront/categories?id=${category.id}`, { method: 'DELETE' });
      setCategories((current) => current.filter((row) => row.id !== category.id));
      toast({ title: 'Category removed', tone: 'success' });
    } catch (err) {
      setCategoryError(err instanceof ApiClientError ? err.message : 'Could not remove category');
    }
  }

  async function updateOrder(order: Order, status: string) {
    setOrderBusy(order.id);
    try {
      await api('/api/admin/storefront/orders', { method: 'PATCH', json: { id: order.id, status } });
      setOrders((current) => current.map((row) => (row.id === order.id ? { ...row, status } : row)));
      toast({ title: 'Order updated', tone: 'success' });
    } catch (err) {
      toast({
        title: 'Could not update order',
        description: err instanceof ApiClientError ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setOrderBusy(null);
    }
  }

  const categoryOptions = Array.from(
    new Set([...categories.map((category) => category.name), ...(form.category && form.category !== '__new' ? [form.category] : [])]),
  );
  const shippingOrders = orders.filter((order) => Boolean(order.shippingJson));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-ink-100 p-1">
          <button
            type="button"
            onClick={() => setView('deals')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] font-semibold transition',
              view === 'deals' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800',
            )}
          >
            <ShoppingBag className="h-3.5 w-3.5" /> Deals ({items.filter((item) => item.isActive).length})
          </button>
          <button
            type="button"
            onClick={() => setView('orders')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] font-semibold transition',
              view === 'orders' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800',
            )}
          >
            <Package className="h-3.5 w-3.5" /> Orders ({shippingOrders.length})
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setCategoryModal(true)}>
            <Tags className="h-3.5 w-3.5" /> Categories
          </Button>
          <Button size="sm" onClick={() => open('new')}><Plus className="h-3.5 w-3.5" /> Add deal</Button>
        </div>
      </div>

      {view === 'deals' ? (
        loading ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-36" />)}</div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {items.map((item) => (
              <div key={item.id} className="card overflow-hidden">
                <div className="relative flex h-20 items-center justify-center overflow-hidden bg-gradient-to-br from-brand-50 to-accent/10">
                  {item.imageUrl ? (
                    <img src={item.imageUrl} alt={item.title} className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <ShoppingBag className="h-7 w-7 text-brand-400" />
                  )}
                  {item.badge ? <span className="absolute left-2 top-2 badge badge-brand !text-[9px]">{item.badge}</span> : null}
                  <span className={cn('absolute right-2 top-2 badge !text-[9px]', item.isActive ? 'badge-success' : 'badge-neutral')}>{item.isActive ? 'live' : 'off'}</span>
                </div>
                <div className="p-3.5">
                  <div className="flex items-center gap-1.5">
                    <p className="text-[9.5px] font-semibold uppercase tracking-wider text-ink-400">{item.category}</p>
                    {item.requiresShipping ? <Truck className="h-3 w-3 text-brand-600" /> : null}
                  </div>
                  <p className="font-display text-[13px] font-bold text-ink-900">{item.title}</p>
                  <p className="line-clamp-1 text-[10.5px] text-ink-500">{item.description ?? '—'}</p>
                  {item.variations.length > 0 ? (
                    <p className="mt-1 text-[9.5px] text-ink-400">
                      {item.variations.length} variation{item.variations.length === 1 ? '' : 's'}
                    </p>
                  ) : null}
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
        )
      ) : loading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-28" />)}</div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <div key={order.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-400">{order.reference}</p>
                  <p className="font-display text-[14px] font-bold text-ink-900">{order.itemTitle}</p>
                  <p className="text-[11px] text-ink-500">
                    {order.customerName}{order.customerEmail ? ` · ${order.customerEmail}` : ''}
                  </p>
                  <p className="mt-0.5 text-[10px] text-ink-400">{formatDateClient(order.createdAt)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-[14px] font-extrabold text-brand-700">{formatNairaClient(order.amount)}</p>
                    {order.itemCategory ? <p className="text-[9.5px] uppercase tracking-wide text-ink-400">{order.itemCategory}</p> : null}
                  </div>
                  {order.shippingJson ? (
                    <Select
                      className="!w-auto !py-1.5 !text-[11px]"
                      value={order.status}
                      disabled={orderBusy === order.id}
                      onChange={(event) => void updateOrder(order, event.target.value)}
                    >
                      <option value="PROCESSING">Processing</option>
                      <option value="SHIPPED">Shipped</option>
                      <option value="COMPLETED">Completed</option>
                    </Select>
                  ) : (
                    <span className="badge badge-neutral !text-[9px]">{order.status}</span>
                  )}
                </div>
              </div>

              {order.shippingJson ? (
                <div className="mt-3 rounded-xl border border-ink-200 bg-ink-50/60 p-3">
                  <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-ink-500">
                    <MapPin className="h-3 w-3 text-brand-700" /> Delivery details
                  </p>
                  <div className="mt-1.5 grid gap-1 text-[11.5px] text-ink-700 sm:grid-cols-2">
                    <p><span className="font-semibold">{order.shippingJson.name}</span> · {order.shippingJson.phone}</p>
                    <p>{order.shippingJson.street}, {order.shippingJson.city}</p>
                    <p className="font-semibold">{order.shippingJson.state}</p>
                  </div>
                  {order.variationJson && Object.keys(order.variationJson).length > 0 ? (
                    <p className="mt-1.5 text-[10.5px] text-ink-500">
                      {Object.entries(order.variationJson).map(([name, value]) => `${name}: ${value}`).join(' · ')}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="mt-2 text-[10.5px] text-ink-400">Digital order · no delivery address required.</p>
              )}
            </div>
          ))}
          {orders.length === 0 ? (
            <p className="rounded-xl border border-dashed border-ink-200 py-10 text-center text-[12px] text-ink-500">
              No orders yet. Shipped product orders will appear here with their delivery details.
            </p>
          ) : null}
        </div>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add storefront deal' : 'Edit storefront deal'}
        description="Choose an existing category or add a new one. Add variations for size, colour, duration or any other option."
        size="lg"
        footer={<><Button variant="outline" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Save deal</Button></>}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-500">Product image</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-ink-300 bg-ink-50/60 p-3">
              <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-white ring-1 ring-ink-200">
                {imagePreview ? (
                  <img src={imagePreview} alt="Product preview" className="h-full w-full object-cover" />
                ) : (
                  <ImagePlus className="h-6 w-6 text-ink-300" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] font-semibold text-ink-800">
                  {imagePreview ? 'Image ready' : 'Add a photo customers will see in the store'}
                </p>
                <p className="mt-0.5 text-[10px] leading-snug text-ink-500">
                  PNG, JPG or WebP · up to 4 MB. Landscape photos work best.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) selectImage(file);
                      event.target.value = '';
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => imageInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" /> {imagePreview ? 'Replace image' : 'Upload image'}
                  </Button>
                  {imagePreview ? (
                    <Button type="button" variant="ghost" size="sm" onClick={clearImage}>
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          <Field label="Title" htmlFor="sf-title" className="sm:col-span-2"><Input id="sf-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="2GB data for ₦900" /></Field>
          <Field label="Description" htmlFor="sf-desc" className="sm:col-span-2"><Input id="sf-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>

          <Field label="Category" htmlFor="sf-cat" className="sm:col-span-2">
            <Select
              id="sf-cat"
              value={form.category}
              onChange={(e) => {
                const category = e.target.value;
                setForm({ ...form, category });
                if (category !== '__new') {
                  setRequiresShipping(!['DATA', 'CABLE'].includes(category));
                }
              }}
            >
              {categoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}
              <option value="__new">+ Add new category…</option>
            </Select>
          </Field>
          {form.category === '__new' ? (
            <Field label="New category name" htmlFor="sf-new-cat" className="sm:col-span-2" hint="The category is created when you save this deal.">
              <Input id="sf-new-cat" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="Phones & accessories" />
            </Field>
          ) : null}

          <Field label="Linked plan code" htmlFor="sf-plan" hint="Data/cable deals only. Leave blank for shipped products."><Input id="sf-plan" value={form.planCode} onChange={(e) => setForm({ ...form, planCode: e.target.value })} /></Field>
          <Field label="Deal price (₦)" htmlFor="sf-price"><Input id="sf-price" inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
          <Field label="Compare-at price (₦)" htmlFor="sf-compare"><Input id="sf-compare" inputMode="decimal" value={form.compareAtPrice} onChange={(e) => setForm({ ...form, compareAtPrice: e.target.value })} /></Field>
          <Field label="Badge" htmlFor="sf-badge"><Input id="sf-badge" value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })} placeholder="Hot deal" /></Field>

          <label className="flex items-start gap-3 rounded-xl border border-ink-200 bg-ink-50/60 p-3 sm:col-span-2">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-ink-300"
              checked={requiresShipping}
              onChange={(e) => setRequiresShipping(e.target.checked)}
            />
            <span>
              <span className="flex items-center gap-1.5 text-[12px] font-bold text-ink-900"><Truck className="h-3.5 w-3.5 text-brand-700" /> Requires shipping address</span>
              <span className="mt-0.5 block text-[10.5px] text-ink-500">Customers must enter a phone number, street address, city and state before paying.</span>
            </span>
          </label>

          <div className="rounded-xl border border-ink-200 p-3 sm:col-span-2">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[12px] font-bold text-ink-900">Product variations</p>
                <p className="text-[10.5px] text-ink-500">Add options such as size, colour or duration. Separate options with commas.</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setVariations([...variations, { name: '', options: '' }])}
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </div>
            <div className="mt-3 space-y-2">
              {variations.map((group, index) => (
                <div key={index} className="grid gap-2 rounded-lg bg-ink-50 p-2 sm:grid-cols-[1fr_1.4fr_auto]">
                  <Input
                    value={group.name}
                    onChange={(e) => setVariations(variations.map((row, i) => (i === index ? { ...row, name: e.target.value } : row)))}
                    placeholder="Colour"
                    aria-label={`Variation ${index + 1} name`}
                  />
                  <Input
                    value={group.options}
                    onChange={(e) => setVariations(variations.map((row, i) => (i === index ? { ...row, options: e.target.value } : row)))}
                    placeholder="Black, White, Blue"
                    aria-label={`Variation ${index + 1} options`}
                  />
                  <button
                    type="button"
                    onClick={() => setVariations(variations.filter((_, i) => i !== index))}
                    className="grid h-9 w-9 place-items-center rounded-lg text-rose-500 hover:bg-rose-50"
                    aria-label="Remove variation"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {variations.length === 0 ? <p className="text-[10.5px] text-ink-400">No variations — customers order the product as listed.</p> : null}
            </div>
          </div>
        </div>
        {error ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{error}</p> : null}
      </Modal>

      <Modal
        open={categoryModal}
        onClose={() => setCategoryModal(false)}
        title="Product categories"
        description="Categories group products on the storefront and in the admin dashboard."
        footer={<Button variant="outline" onClick={() => setCategoryModal(false)}>Done</Button>}
      >
        <div className="space-y-3">
          <div className="flex gap-2">
            <Input
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
              placeholder="New category name"
              aria-label="New category name"
            />
            <Button onClick={addCategory} loading={categoryBusy} disabled={!categoryName.trim()}>Add</Button>
          </div>
          {categoryError ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">{categoryError}</p> : null}
          <div className="divide-y divide-ink-100 rounded-xl border border-ink-200">
            {categories.map((category) => {
              const count = items.filter((item) => item.category === category.name).length;
              return (
                <div key={category.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <div>
                    <p className="text-[12px] font-semibold text-ink-900">{category.name}</p>
                    <p className="text-[10px] text-ink-400">{count} product{count === 1 ? '' : 's'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeCategory(category)}
                    className="grid h-7 w-7 place-items-center rounded-lg text-rose-500 hover:bg-rose-50"
                    aria-label={`Remove ${category.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
            {categories.length === 0 ? <p className="px-3 py-6 text-center text-[11.5px] text-ink-500">No categories yet.</p> : null}
          </div>
        </div>
      </Modal>
    </div>
  );
}
