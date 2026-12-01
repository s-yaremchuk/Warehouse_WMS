import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Plus, Search, Pencil } from 'lucide-react';
import { api } from '../api/client.js';
import type { Product } from '../types/index.js';
import { useAuthStore } from '../store/authStore.js';
import { unitLabel } from '../lib/warehouse.js';
import { Modal } from '../components/Modal.js';
import { QueryError } from '../components/QueryError.js';

const emptyForm = { sku: '', name: '', barcode: '', unit: 'pcs', minStock: '0', description: '' };

export function ProductsPage() {
  const queryClient = useQueryClient();
  const role = useAuthStore((state) => state.user?.role);
  const canManage = role === 'ADMIN' || role === 'MANAGER';
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const query = useQuery<Product[]>({ queryKey: ['products'], queryFn: async () => (await api.get('/products')).data });
  const mutation = useMutation({
    mutationFn: async () => {
      const { sku, ...fields } = form;
      const payload = { ...fields, barcode: fields.barcode || (editing ? null : undefined), minStock: Number(fields.minStock) };
      return editing ? api.patch('/products/' + editing.id, payload) : api.post('/products', { ...payload, sku });
    },
    onSuccess: () => {
      ['products', 'stock', 'batches', 'inbound-orders', 'outbound-orders'].forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));
      setOpen(false);
    },
    onError: (err: unknown) => setError(isAxiosError(err) ? err.response?.data?.error || 'Не вдалося зберегти товар' : 'Не вдалося зберегти товар'),
  });
  const showForm = (product?: Product) => {
    setEditing(product || null); setError('');
    setForm(product ? { sku: product.sku, name: product.name, barcode: product.barcode || '', unit: product.unit, minStock: String(product.minStock), description: product.description || '' } : emptyForm);
    setOpen(true);
  };
  const update = (key: keyof typeof form, value: string) => setForm((previous) => ({ ...previous, [key]: value }));
  const filtered = (query.data || []).filter((product) => [product.name, product.sku, product.barcode].some((value) => value?.toLowerCase().includes(search.trim().toLowerCase())));
  const save = (event: FormEvent) => { event.preventDefault(); setError(''); mutation.mutate(); };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="page-title">Каталог товарів</h1><p className="page-description">Артикули, штрихкоди та одиниці обліку для складських документів.</p></div>{canManage && <button onClick={() => showForm()} className="btn-primary"><Plus size={15} />Додати товар</button>}</div>
      <div className="relative max-w-md"><Search size={15} className="absolute left-3 top-3 text-neutral-400" /><label htmlFor="product-search" className="sr-only">Пошук товарів</label><input id="product-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Назва, SKU або штрихкод" className="field pl-9" /></div>
      {query.isError ? <QueryError onRetry={() => void query.refetch()} /> : <div className="panel overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="border-b border-neutral-200 bg-neutral-50 text-[10px] uppercase tracking-wider text-neutral-500"><tr><th className="px-5 py-3">Товар</th><th className="px-4 py-3">SKU</th><th className="px-4 py-3">Штрихкод</th><th className="px-4 py-3">Одиниця</th><th className="px-4 py-3 text-right">Мін. запас</th><th className="px-5 py-3"><span className="sr-only">Дії</span></th></tr></thead>
        <tbody className="divide-y divide-neutral-100">{query.isPending ? <tr><td colSpan={6} className="p-10 text-center text-neutral-500">Завантаження…</td></tr> : !filtered.length ? <tr><td colSpan={6} className="p-10 text-center text-neutral-500">Товарів не знайдено.</td></tr> : filtered.map((product) => <tr key={product.id} className="hover:bg-neutral-50"><td className="px-5 py-4 font-medium">{product.name}<p className="mt-1 text-xs font-normal text-neutral-500">{product.category?.name}</p></td><td className="px-4 py-4 font-mono text-xs">{product.sku}</td><td className="px-4 py-4 font-mono text-xs text-neutral-500">{product.barcode || '—'}</td><td className="px-4 py-4 text-xs">{unitLabel(product.unit)}</td><td className="px-4 py-4 text-right text-xs">{product.minStock}</td><td className="px-5 py-4 text-right">{canManage && <button aria-label={'Редагувати ' + product.name} onClick={() => showForm(product)} className="btn-secondary"><Pencil size={13} /><span className="hidden sm:inline">Редагувати</span></button>}</td></tr>)}</tbody>
      </table></div>}
      {open && <Modal title={editing ? 'Редагувати товар' : 'Новий товар'} onClose={() => { if (!mutation.isPending) setOpen(false); }}><form onSubmit={save} className="space-y-4">
        {error && <div role="alert" className="error-message">{error}</div>}
        <div><label htmlFor="product-name" className="field-label">Назва</label><input id="product-name" required minLength={2} value={form.name} onChange={(event) => update('name', event.target.value)} className="field" /></div>
        <div className="grid gap-4 sm:grid-cols-2"><div><label htmlFor="product-sku" className="field-label">SKU / артикул</label><input id="product-sku" required minLength={2} disabled={!!editing} value={form.sku} onChange={(event) => update('sku', event.target.value)} className="field font-mono disabled:bg-neutral-100" /></div><div><label htmlFor="product-barcode" className="field-label">Штрихкод (необов’язково)</label><input id="product-barcode" value={form.barcode} onChange={(event) => update('barcode', event.target.value)} className="field font-mono" /></div></div>
        <div className="grid gap-4 sm:grid-cols-2"><div><label htmlFor="product-unit" className="field-label">Одиниця обліку</label><select id="product-unit" value={form.unit} disabled={!!editing} onChange={(event) => update('unit', event.target.value)} className="field disabled:bg-neutral-100">{[...new Set(['pcs', 'kg', 'l', 'pack', form.unit])].map((unit) => <option key={unit} value={unit}>{unitLabel(unit)}</option>)}</select></div><div><label htmlFor="product-min" className="field-label">Мінімальний запас</label><input id="product-min" type="number" required min="0" step="1" value={form.minStock} onChange={(event) => update('minStock', event.target.value)} className="field" /></div></div>
        <div><label htmlFor="product-description" className="field-label">Опис</label><textarea id="product-description" value={form.description} onChange={(event) => update('description', event.target.value)} className="field" rows={2} /></div>
        <div className="flex justify-end gap-3 border-t border-neutral-200 pt-4"><button type="button" disabled={mutation.isPending} onClick={() => setOpen(false)} className="btn-secondary">Скасувати</button><button disabled={mutation.isPending} className="btn-primary">{mutation.isPending ? 'Збереження…' : 'Зберегти'}</button></div>
      </form></Modal>}
    </div>
  );
}
