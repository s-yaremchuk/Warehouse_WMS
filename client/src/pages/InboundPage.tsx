import { useState, type FormEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDownToLine, Plus, Trash2 } from 'lucide-react';
import { QueryError } from '../components/QueryError.js';
import { Modal } from '../components/Modal.js';
import { useAuthStore } from '../store/authStore.js';
import { unitLabel, freeQuantity, orderLabels } from '../lib/warehouse.js';
import { api } from '../api/client.js';
import type { InboundOrder, InboundLine, Product, Location } from '../types/index.js';

type DraftLine = { key: string; productId: string; quantity: string };
const draftLine = (): DraftLine => ({ key: crypto.randomUUID(), productId: '', quantity: '' });
const documentNumber = () => 'INB-' + Date.now().toString().slice(-8);
const errorText = (error: unknown) => (error as { response?: { data?: { error?: string } } }).response?.data?.error || 'Не вдалося виконати операцію';

export function InboundPage() {
  const role = useAuthStore((state) => state.user?.role);
  const canManage = role === 'ADMIN' || role === 'MANAGER';
  const canOperate = canManage || role === 'OPERATOR';
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [receiving, setReceiving] = useState<InboundLine | null>(null);
  const [docNumber, setDocNumber] = useState(documentNumber);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([draftLine()]);
  const [filter, setFilter] = useState('OPEN');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [quantity, setQuantity] = useState('');
  const [locationId, setLocationId] = useState('');
  const [error, setError] = useState('');
  const ordersQuery = useQuery<InboundOrder[]>({ queryKey: ['inbound-orders'], queryFn: async () => (await api.get('/inbound')).data });
  const productsQuery = useQuery<Product[]>({ queryKey: ['products'], queryFn: async () => (await api.get('/products')).data });
  const locationsQuery = useQuery<Location[]>({ queryKey: ['locations'], queryFn: async () => (await api.get('/locations')).data });
  const orders = ordersQuery.data || [];
  const products = productsQuery.data || [];
  const receivingLocations = (locationsQuery.data || []).filter((item) => item.zone === 'RECEIVING' && !item.isBlocked);
  const invalidate = () => ['inbound-orders', 'stock', 'batches', 'movements', 'locations'].forEach((key) => { void queryClient.invalidateQueries({ queryKey: [key] }); });
  const createMutation = useMutation({
    mutationFn: async () => api.post('/inbound', {
      documentNumber: docNumber.trim(), note: note.trim(),
      lines: lines.map((line) => ({ productId: line.productId, expectedQty: Number(line.quantity) })),
    }),
    onSuccess: () => { invalidate(); setCreating(false); setDocNumber(documentNumber()); setNote(''); setLines([draftLine()]); setFilter('OPEN'); },
    onError: (err) => setError(errorText(err)),
  });
  const receiveMutation = useMutation({
    mutationFn: async () => api.post('/inbound/receive', {
      lineId: receiving!.id, batchNumber: batchNumber.trim(), expiryDate,
      receivedQty: Number(quantity), receivingLocationId: locationId,
    }),
    onSuccess: () => { invalidate(); setReceiving(null); },
    onError: (err) => setError(errorText(err)),
  });
  const startReceive = (line: InboundLine) => {
    setReceiving(line); setError('');
    setBatchNumber(line.batch?.batchNumber || '');
    setExpiryDate(line.batch?.expiryDate.slice(0, 10) || '');
    setQuantity(String(freeQuantity(line.expectedQty, line.receivedQty)));
    setLocationId(receivingLocations[0]?.id || '');
  };
  const submit = (event: FormEvent, action: () => void) => { event.preventDefault(); setError(''); action(); };
  const matches = (order: InboundOrder, value: string) => value === 'ALL' || (value === 'OPEN' ? ['DRAFT', 'IN_PROGRESS'].includes(order.status) : order.status === value);
  if (ordersQuery.isError || productsQuery.isError || locationsQuery.isError) {
    return <QueryError onRetry={() => { void ordersQuery.refetch(); void productsQuery.refetch(); void locationsQuery.refetch(); }} />;
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-semibold tracking-tight">Приймання товару</h1><p className="mt-1 text-sm text-neutral-500">Накладні, партії та оприбуткування до зони приймання</p></div>
        <button className="btn-primary" disabled={!canManage || productsQuery.isPending} onClick={() => { setError(''); setCreating(true); }}><Plus size={16} />Нове надходження</button>
      </div>
      <div className="flex flex-wrap gap-2">
        {[['OPEN', 'Відкриті'], ['DRAFT', 'Чернетки'], ['IN_PROGRESS', 'У процесі'], ['COMPLETED', 'Завершені'], ['ALL', 'Усі']].map(([value, label]) =>
          <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)} className={filter === value ? 'btn-primary' : 'btn-secondary'}>{label} <span className="opacity-60">{orders.filter((order) => matches(order, value)).length}</span></button>)}
      </div>
      {ordersQuery.isPending ? <div className="panel p-8 text-sm text-neutral-500">Завантаження документів…</div> : orders.filter((order) => matches(order, filter)).length === 0 ? <div className="panel p-8 text-sm text-neutral-500">Документів за цим фільтром немає.</div> :
        orders.filter((order) => matches(order, filter)).map((order) => (
          <article key={order.id} className="rounded-md border border-neutral-200 bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 pb-4">
              <div className="flex items-center gap-3"><ArrowDownToLine size={20} className="text-neutral-500" /><div><h2 className="text-sm font-semibold">{order.documentNumber}</h2><p className="mt-1 text-xs text-neutral-500">{new Date(order.createdAt).toLocaleDateString('uk-UA')}</p></div></div>
              <span className="badge">{orderLabels[order.status]}</span>
            </div>
            {order.note && <p className="mb-3 text-xs text-neutral-500">{order.note}</p>}
            <div className="overflow-x-auto"><table className="w-full text-left text-sm">
              <thead><tr className="border-b text-[10px] uppercase tracking-wider text-neutral-500"><th className="py-2 pr-4">Товар</th><th className="py-2 pr-4">Очікується</th><th className="py-2 pr-4">Прийнято</th><th className="py-2 pr-4">Партія</th><th className="py-2 text-right">Дія</th></tr></thead>
              <tbody className="divide-y divide-neutral-100">{order.lines.map((line) => <tr key={line.id}>
                <td className="py-3 pr-4"><p className="font-medium">{line.product.name}</p><p className="mt-1 font-mono text-xs text-neutral-500">{line.product.sku}</p></td>
                <td className="whitespace-nowrap py-3 pr-4">{Number(line.expectedQty)} {unitLabel(line.product.unit)}</td><td className="whitespace-nowrap py-3 pr-4">{Number(line.receivedQty)} {unitLabel(line.product.unit)}</td>
                <td className="py-3 pr-4 font-mono text-xs">{line.batch?.batchNumber || '—'}</td>
                <td className="py-3 text-right">{canOperate && ['DRAFT', 'IN_PROGRESS'].includes(order.status) && freeQuantity(line.expectedQty, line.receivedQty) > 0 &&
                  <button className="btn-secondary whitespace-nowrap" onClick={() => startReceive(line)}>Оприбуткувати партію</button>}</td>
              </tr>)}</tbody>
            </table></div>
          </article>
        ))}
      {creating && <Modal title="Створити накладну надходження" onClose={() => setCreating(false)} busy={createMutation.isPending}>
        <form onSubmit={(event) => submit(event, () => createMutation.mutate())} className="space-y-4">
          {error && <div role="alert" className="error-message">{error}</div>}
          <div><label htmlFor="inbound-document" className="field-label">Номер документа</label><input id="inbound-document" required className="field" value={docNumber} onChange={(event) => setDocNumber(event.target.value)} /></div>
          <p className="text-xs leading-relaxed text-neutral-500">Одна позиція — одна партія. Для іншої партії цього ж товару додайте окрему позицію.</p>
          {lines.map((line, index) => <div key={line.key} className="space-y-3 rounded-md border border-neutral-200 p-3">
            <div className="flex items-center justify-between"><p className="text-xs font-medium">Позиція {index + 1}</p>{lines.length > 1 && <button type="button" className="p-1 text-neutral-500" aria-label={'Видалити позицію ' + (index + 1)} onClick={() => setLines(lines.filter((item) => item.key !== line.key))}><Trash2 size={15} /></button>}</div>
            <div><label htmlFor={'product-' + line.key} className="field-label">Товар</label><select id={'product-' + line.key} required className="field" value={line.productId} onChange={(event) => setLines(lines.map((item) => item.key === line.key ? { ...item, productId: event.target.value } : item))}><option value="">Оберіть товар…</option>{products.map((product) => <option key={product.id} value={product.id}>{product.sku} · {product.name}</option>)}</select></div>
            <div><label htmlFor={'quantity-' + line.key} className="field-label">Очікувана кількість {line.productId && '(' + unitLabel(products.find((item) => item.id === line.productId)?.unit) + ')'}</label><input id={'quantity-' + line.key} className="field" type="number" required min="0.001" step="0.001" value={line.quantity} onChange={(event) => setLines(lines.map((item) => item.key === line.key ? { ...item, quantity: event.target.value } : item))} /></div>
          </div>)}
          <button type="button" className="btn-secondary" onClick={() => setLines([...lines, draftLine()])}><Plus size={14} />Додати позицію</button>
          <div><label htmlFor="inbound-note" className="field-label">Примітка</label><input id="inbound-note" className="field" placeholder="Постачальник, ТТН або номер автомобіля" value={note} onChange={(event) => setNote(event.target.value)} /></div>
          <div className="flex justify-end gap-2 border-t pt-4"><button type="button" className="btn-secondary" disabled={createMutation.isPending} onClick={() => setCreating(false)}>Скасувати</button><button className="btn-primary" disabled={createMutation.isPending}>{createMutation.isPending ? 'Створення…' : 'Створити накладну'}</button></div>
        </form>
      </Modal>}
      {receiving && <Modal title="Оприбуткування партії товару" onClose={() => setReceiving(null)} busy={receiveMutation.isPending}>
        <form className="space-y-4" onSubmit={(event) => submit(event, () => receiveMutation.mutate())}>
          {error && <div role="alert" className="error-message">{error}</div>}
          <p className="text-sm font-medium">{receiving.product.name}</p><p className="text-xs text-neutral-500">Залишилось прийняти: {freeQuantity(receiving.expectedQty, receiving.receivedQty)} {unitLabel(receiving.product.unit)}</p>
          <div><label htmlFor="receive-batch" className="field-label">Номер партії</label><input id="receive-batch" className="field font-mono" required readOnly={!!receiving.batch} value={batchNumber} onChange={(event) => setBatchNumber(event.target.value)} /></div>
          <div><label htmlFor="receive-expiry" className="field-label">Придатний до</label><input id="receive-expiry" className="field" type="date" required readOnly={!!receiving.batch} value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} /></div>
          <div><label htmlFor="receive-location" className="field-label">Комірка приймання</label><select id="receive-location" className="field" required value={locationId} onChange={(event) => setLocationId(event.target.value)}><option value="">Оберіть відкриту комірку…</option>{receivingLocations.map((location) => <option key={location.id} value={location.id}>{location.code}</option>)}</select>{receivingLocations.length === 0 && <p className="mt-2 text-xs text-neutral-500">Немає відкритих комірок приймання. Адміністратор може створити або розблокувати комірку.</p>}</div>
          <div><label htmlFor="receive-quantity" className="field-label">Фактична кількість ({unitLabel(receiving.product.unit)})</label><input id="receive-quantity" className="field" type="number" required min="0.001" step="0.001" max={freeQuantity(receiving.expectedQty, receiving.receivedQty)} value={quantity} onChange={(event) => setQuantity(event.target.value)} /></div>
          <p className="text-xs leading-relaxed text-neutral-500">Після оприбуткування перемістіть товар до зберігання або відбору через сканер чи залишки.</p>
          <div className="flex justify-end gap-2 border-t pt-4"><button type="button" disabled={receiveMutation.isPending} className="btn-secondary" onClick={() => setReceiving(null)}>Скасувати</button><button className="btn-primary" disabled={receiveMutation.isPending || !locationId}>{receiveMutation.isPending ? 'Збереження…' : 'Оприбуткувати'}</button></div>
        </form>
      </Modal>}
    </div>
  );
}
