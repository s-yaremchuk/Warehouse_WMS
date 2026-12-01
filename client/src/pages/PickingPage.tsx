import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Plus, ArrowRight, Check, Truck, AlertCircle, Trash2, RotateCcw, XCircle } from 'lucide-react';
import { api } from '../api/client.js';
import type { OutboundOrder, OutboundAllocation, Product, OrderStatus } from '../types/index.js';
import { useAuthStore } from '../store/authStore.js';
import { formatQuantity, unitLabel, orderLabels, freeQuantity } from '../lib/warehouse.js';
import { Modal } from '../components/Modal.js';
import { QueryError } from '../components/QueryError.js';
import { CancelOrderDialog, ReturnStockDialog } from '../components/OutboundActions.js';

const newLine = () => ({ key: crypto.randomUUID(), productId: '', quantity: '1' });
const documentNumber = () => 'OUT-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + crypto.randomUUID().slice(0, 6).toUpperCase();
const messageFrom = (error: unknown) => isAxiosError(error) ? error.response?.data?.error || 'Не вдалося виконати операцію' : 'Не вдалося виконати операцію';

function AllocationRow({ allocation, unit, status, canPick, canReturn, pending, onPick, onReturn }: {
  allocation: OutboundAllocation; unit: string; status: OrderStatus; canPick: boolean; canReturn: boolean; pending: boolean;
  onPick: (allocation: OutboundAllocation, quantity: number) => void;
  onReturn: () => void;
}) {
  const remaining = freeQuantity(allocation.allocatedQty, Number(allocation.pickedQty) + Number(allocation.releasedQty));
  const returnable = freeQuantity(allocation.pickedQty, allocation.returnedQty);
  const fullyReturned = Number(allocation.pickedQty) > 0 && returnable === 0;
  const [quantity, setQuantity] = useState(String(remaining));
  return (
    <div className="border-t border-neutral-100 py-3 text-xs">
      <div className="grid items-center gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
      <div><span className="text-[10px] text-neutral-500">Комірка</span><p className="mt-1 font-mono font-medium">{allocation.location.code}</p></div>
      <div><p className="font-mono">{allocation.batch.batchNumber}</p><p className="mt-1 text-[10px] text-neutral-500">до {new Date(allocation.batch.expiryDate).toLocaleDateString('uk-UA')}</p></div>
      <div className="space-y-1 text-neutral-600">
        <p>Відібрано {formatQuantity(allocation.pickedQty)} / {formatQuantity(allocation.allocatedQty)} {unitLabel(unit)}</p>
        {Number(allocation.releasedQty) > 0 && <p>Звільнено резерв: {formatQuantity(allocation.releasedQty)} {unitLabel(unit)}</p>}
        {Number(allocation.returnedQty) > 0 && <p>Повернено: {formatQuantity(allocation.returnedQty)} {unitLabel(unit)}</p>}
      </div>
      {remaining > 0 && canPick ? (
        <form className="flex items-center gap-2" onSubmit={(event) => { event.preventDefault(); onPick(allocation, Number(quantity)); }}>
          <label className="sr-only" htmlFor={'qty-' + allocation.id}>Кількість із комірки {allocation.location.code}, партія {allocation.batch.batchNumber}</label>
          <input id={'qty-' + allocation.id} type="number" required min="0.001" step="0.001" max={remaining} value={quantity} onChange={(event) => setQuantity(event.target.value)} className="field w-24 py-2 text-xs" />
          <button disabled={pending} className="btn-secondary"><Check size={13} />Відібрати</button>
        </form>
      ) : canReturn && returnable > 0 ? <button type="button" disabled={pending} onClick={onReturn} className="btn-secondary justify-self-start"><RotateCcw size={13} />Повернути товар</button>
        : <span className="badge justify-self-start">{fullyReturned ? 'Повернено повністю' : status === 'CANCELLED'
          ? returnable > 0 ? 'Очікує повернення' : Number(allocation.pickedQty) > 0 ? 'Повернено повністю' : 'Резерв звільнено'
          : remaining > 0 ? 'Очікує відбору' : <><Check size={12} />Відібрано</>}</span>}
      </div>
      {allocation.returns.length > 0 && <details className="mt-3 border-t border-neutral-100 pt-2 text-[11px] text-neutral-500">
        <summary className="cursor-pointer py-1">Історія повернень ({allocation.returns.length})</summary>
        <ul className="mt-2 space-y-2">{allocation.returns.map((item) => <li key={item.id} className="rounded border border-neutral-200 p-2 leading-relaxed">
          <p className="font-medium text-neutral-700">{formatQuantity(item.quantity)} {unitLabel(unit)} → {item.location.code} · {new Date(item.createdAt).toLocaleString('uk-UA')}</p>
          <p>{item.reason} · {item.user.fullName}</p>
          {item.qualityRequired && <p className="mt-1">Допущено: {formatQuantity(item.approvedQty)} · Відхилено: {formatQuantity(item.rejectedQty)} · Списано: {formatQuantity(item.writtenOffQty)} · <Link className="underline underline-offset-2" to="/quality">Контроль якості</Link></p>}
        </li>)}</ul>
      </details>}
    </div>
  );
}

export function PickingPage() {
  const queryClient = useQueryClient();
  const role = useAuthStore((state) => state.user?.role);
  const canManage = role === 'ADMIN' || role === 'MANAGER';
  const canPick = canManage || role === 'OPERATOR';
  const [showCreate, setShowCreate] = useState(false);
  const [docNumber, setDocNumber] = useState(documentNumber);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState([newLine()]);
  const [filter, setFilter] = useState('OPEN');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);
  const [returnSelection, setReturnSelection] = useState<{ orderId: string; allocationId: string } | null>(null);
  const ordersQuery = useQuery<OutboundOrder[]>({ queryKey: ['outbound-orders'], queryFn: async () => (await api.get('/outbound')).data });
  const productsQuery = useQuery<Product[]>({ queryKey: ['products'], queryFn: async () => (await api.get('/products')).data });
  const refresh = () => {
    ['outbound-orders', 'stock', 'batches', 'movements', 'locations', 'quality-returns'].forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));
  };
  const onError = (err: unknown) => { setError(messageFrom(err)); setNotice(''); };
  const createMutation = useMutation({
    mutationFn: async () => (await api.post('/outbound', { documentNumber: docNumber, note, lines: lines.map((line) => ({ productId: line.productId, requestedQty: Number(line.quantity) })) })).data,
    onSuccess: () => { refresh(); setShowCreate(false); setLines([newLine()]); setNote(''); setDocNumber(documentNumber()); setNotice('Замовлення створено. Тепер можна зарезервувати товар.'); },
    onError,
  });
  const allocateMutation = useMutation({
    mutationFn: async (id: string) => (await api.post('/outbound/' + id + '/allocate')).data,
    onSuccess: () => { refresh(); setNotice('Товар зарезервовано за FEFO. Підтвердіть фактичний відбір із кожної комірки.'); }, onError,
  });
  const pickMutation = useMutation({
    mutationFn: async ({ orderId, allocation, quantity }: { orderId: string; allocation: OutboundAllocation; quantity: number }) => api.post('/outbound/' + orderId + '/pick', { lineId: allocation.lineId, batchId: allocation.batchId, locationId: allocation.locationId, pickedQty: quantity }),
    onSuccess: () => { refresh(); setNotice('Відбір підтверджено, залишки та резерв оновлено.'); }, onError,
  });
  const dispatchMutation = useMutation({
    mutationFn: async (id: string) => api.patch('/outbound/' + id + '/dispatch'),
    onSuccess: () => { refresh(); setNotice('Замовлення відвантажено. Запис додано до журналу.'); }, onError,
  });
  const pending = allocateMutation.isPending || pickMutation.isPending || dispatchMutation.isPending;
  const start = (action: () => void) => { setError(''); setNotice(''); action(); };
  const orders = ordersQuery.data || [];
  const cancelOrder = orders.find((order) => order.id === cancelOrderId);
  const returnOrder = orders.find((order) => order.id === returnSelection?.orderId);
  const returnLine = returnOrder?.lines.find((line) => line.allocations.some((a) => a.id === returnSelection?.allocationId));
  const returnAllocation = returnLine?.allocations.find((a) => a.id === returnSelection?.allocationId);
  const visible = orders.filter((order) => filter === 'ALL' || (filter === 'OPEN' ? ['DRAFT', 'IN_PROGRESS'].includes(order.status) : order.status === filter));
  const handleCreate = (event: FormEvent) => { event.preventDefault(); start(() => createMutation.mutate()); };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="page-title">Відбір і відвантаження</h1><p className="page-description">Резервування за FEFO → фактичний відбір → відвантаження.</p></div>
        {canManage && <button className="btn-primary" onClick={() => { setError(''); setShowCreate(true); }}><Plus size={15} />Нове замовлення</button>}
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Фільтр замовлень">
        {[['OPEN', 'У роботі'], ['DRAFT', 'Чернетки'], ['COMPLETED', 'Відвантажені'], ['CANCELLED', 'Скасовані'], ['ALL', 'Усі']].map(([value, label]) => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)} className={filter === value ? 'btn-primary' : 'btn-secondary'}>{label}</button>)}
      </div>
      {error && !showCreate && <div role="alert" className="error-message"><AlertCircle size={17} className="shrink-0" />{error}</div>}
      {notice && <div role="status" className="panel flex items-start gap-2 p-4 text-sm"><Check size={17} className="shrink-0" />{notice}</div>}
      {ordersQuery.isError ? <QueryError onRetry={() => void ordersQuery.refetch()} /> : ordersQuery.isPending ? <div className="panel p-10 text-center text-sm text-neutral-500">Завантаження замовлень…</div> : visible.length === 0 ? <div className="panel p-10 text-center text-sm text-neutral-500">Замовлень за цим фільтром немає.</div> : visible.map((order) => {
        const allPicked = order.lines.length > 0 && order.lines.every((line) => Number(line.pickedQty) === Number(line.requestedQty) && line.allocations.length > 0 && line.allocations.every((a) => Number(a.pickedQty) === Number(a.allocatedQty)));
        const returnPending = order.lines.some((line) => line.allocations.some((a) => Number(a.pickedQty) > Number(a.returnedQty)));
        return (
          <section key={order.id} className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 p-5">
              <div><div className="flex flex-wrap items-center gap-3"><h2 className="font-mono text-sm font-semibold">{order.documentNumber}</h2><span className="badge">{order.status === 'COMPLETED' ? 'Відвантажено' : orderLabels[order.status]}</span></div><p className="mt-2 text-xs text-neutral-500">{new Date(order.createdAt).toLocaleDateString('uk-UA')}{order.note ? ' · ' + order.note : ''}</p></div>
              <div className="flex flex-wrap gap-2">
                {['DRAFT', 'IN_PROGRESS'].includes(order.status) && canManage && <button disabled={pending} onClick={() => setCancelOrderId(order.id)} className="btn-secondary"><XCircle size={14} />Скасувати</button>}
                {order.status === 'DRAFT' && canManage && <button disabled={pending} onClick={() => start(() => allocateMutation.mutate(order.id))} className="btn-primary">Зарезервувати за FEFO<ArrowRight size={14} /></button>}
                {order.status === 'IN_PROGRESS' && canManage && <button disabled={pending || !allPicked} title={allPicked ? 'Усі позиції відібрано' : 'Спочатку підтвердіть відбір усіх позицій'} onClick={() => start(() => dispatchMutation.mutate(order.id))} className="btn-primary"><Truck size={14} />Відвантажити</button>}
              </div>
            </div>
            <div className="divide-y divide-neutral-200">
              {order.lines.map((line) => (
                <div key={line.id} className="px-5 py-4">
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-medium">{line.product.name}</p><p className="mt-1 font-mono text-[10px] text-neutral-500">{line.product.sku}</p></div><p className="text-xs text-neutral-600">Відібрано <b className="text-neutral-900">{formatQuantity(line.pickedQty)}</b> / {formatQuantity(line.requestedQty)} {unitLabel(line.product.unit)}</p></div>
                  {line.allocations.map((allocation) => <AllocationRow key={allocation.id + '-' + allocation.pickedQty + '-' + allocation.releasedQty + '-' + allocation.returnedQty}
                    allocation={allocation} unit={line.product.unit} status={order.status} canPick={canPick && order.status === 'IN_PROGRESS'}
                    canReturn={canPick && ['CANCELLED', 'COMPLETED'].includes(order.status)} pending={pending}
                    onPick={(allocation, quantity) => start(() => pickMutation.mutate({ orderId: order.id, allocation, quantity }))}
                    onReturn={() => setReturnSelection({ orderId: order.id, allocationId: allocation.id })} />)}
                  {line.allocations.length === 0 && <p className="text-xs text-neutral-500">{order.status === 'DRAFT' ? 'Комірки та партії буде визначено після резервування.'
                    : order.status === 'CANCELLED' ? 'Замовлення скасовано до резервування.'
                    : order.status === 'COMPLETED' ? 'Архівний відбір без збереженого плану. Перед поверненням потрібно відновити його партії та кількості.'
                    : 'Для цього старого замовлення немає збереженого плану відбору. Потрібна перевірка резервів.'}</p>}
                </div>
              ))}
            </div>
            {order.status === 'IN_PROGRESS' && <p className="border-t border-neutral-200 bg-neutral-50 px-5 py-3 text-[11px] text-neutral-500">{allPicked ? 'Відбір завершено. Замовлення готове до відвантаження.' : 'Підтверджуйте відбір лише після фактичного вилучення товару з комірки.'}</p>}
            {order.status === 'CANCELLED' && <div className="space-y-1 border-t border-neutral-200 bg-neutral-50 px-5 py-3 text-xs text-neutral-600">
              <p>Скасовано {order.cancelledAt ? new Date(order.cancelledAt).toLocaleString('uk-UA') : ''}{order.cancelledBy ? ' · ' + order.cancelledBy.fullName : ''}</p>
              {order.cancellationReason && <p>Причина: {order.cancellationReason}</p>}
              <p className="pt-1 font-medium text-neutral-900">{returnPending ? 'Потрібно повернути відібраний товар у комірки.' : 'Невідібрані резерви звільнено. Товару до повернення немає.'}</p>
            </div>}
          </section>
        );
      })}
      {cancelOrder && <CancelOrderDialog order={cancelOrder} onClose={() => setCancelOrderId(null)} onSuccess={() => {
        refresh(); setCancelOrderId(null); setError(''); setFilter('CANCELLED'); setNotice('Замовлення скасовано, невідібрані резерви звільнено. Перевірте товар до повернення.');
      }} />}
      {returnOrder && returnLine && returnAllocation && <ReturnStockDialog key={returnAllocation.id} order={returnOrder} allocation={returnAllocation} product={returnLine.product}
        onClose={() => setReturnSelection(null)} onSuccess={() => {
          refresh(); setReturnSelection(null); setError(''); setNotice('Повернення прийнято. Залишок у вибраній комірці оновлено, операцію записано до журналу.');
        }} />}
      {showCreate && <Modal title="Нове замовлення на відвантаження" onClose={() => { if (!createMutation.isPending) setShowCreate(false); }}>
        <form onSubmit={handleCreate} className="space-y-5">
          {error && <div role="alert" className="error-message">{error}</div>}
          <div><label htmlFor="document-number" className="field-label">Номер документа</label><input id="document-number" required value={docNumber} onChange={(event) => setDocNumber(event.target.value)} className="field font-mono" /></div>
          {productsQuery.isError ? <QueryError onRetry={() => void productsQuery.refetch()} /> : productsQuery.isPending ? <p className="text-sm text-neutral-500">Завантаження товарів…</p> : <div className="space-y-3">
            <p className="field-label">Позиції замовлення</p>
            {lines.map((line, index) => <div key={line.key} className="flex items-center gap-2">
              <label htmlFor={line.key + '-product'} className="sr-only">Товар {index + 1}</label>
              <select id={line.key + '-product'} required value={line.productId} onChange={(event) => setLines(lines.map((row) => row.key === line.key ? { ...row, productId: event.target.value } : row))} className="field min-w-0 flex-1">
                <option value="">Оберіть товар</option>{productsQuery.data?.map((product) => <option key={product.id} value={product.id}>{product.name} / {product.sku} / {unitLabel(product.unit)}</option>)}
              </select>
              <label htmlFor={line.key + '-qty'} className="sr-only">Кількість {index + 1}</label>
              <input id={line.key + '-qty'} type="number" required min="0.001" step="0.001" value={line.quantity} onChange={(event) => setLines(lines.map((row) => row.key === line.key ? { ...row, quantity: event.target.value } : row))} className="field w-24" />
              {lines.length > 1 && <button type="button" aria-label={'Видалити позицію ' + (index + 1)} onClick={() => setLines(lines.filter((row) => row.key !== line.key))} className="p-1 text-neutral-500"><Trash2 size={16} /></button>}
            </div>)}
            <button type="button" onClick={() => setLines([...lines, newLine()])} className="btn-secondary"><Plus size={13} />Додати позицію</button>
          </div>}
          <div><label htmlFor="order-note" className="field-label">Примітка / одержувач</label><textarea id="order-note" rows={2} value={note} onChange={(event) => setNote(event.target.value)} className="field" /></div>
          <div className="flex justify-end gap-3 border-t border-neutral-200 pt-4"><button type="button" disabled={createMutation.isPending} onClick={() => setShowCreate(false)} className="btn-secondary">Скасувати</button><button disabled={createMutation.isPending || !productsQuery.data?.length} className="btn-primary">{createMutation.isPending ? 'Створення…' : 'Створити замовлення'}</button></div>
        </form>
      </Modal>}
    </div>
  );
}
