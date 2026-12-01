import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { AlertCircle, RotateCcw, XCircle } from 'lucide-react';
import { api } from '../api/client.js';
import type { Location, OutboundAllocation, OutboundOrder, Product } from '../types/index.js';
import { formatQuantity, freeQuantity, unitLabel, zoneLabels } from '../lib/warehouse.js';
import { Modal } from './Modal.js';
import { QueryError } from './QueryError.js';

const errorMessage = (error: unknown) => isAxiosError(error)
  ? error.response?.data?.error || 'Не вдалося виконати операцію. Повторіть запит.'
  : 'Не вдалося виконати операцію';

export function CancelOrderDialog({ order, onClose, onSuccess }: {
  order: OutboundOrder;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [reason, setReason] = useState('');
  const mutation = useMutation({
    mutationFn: () => api.patch('/outbound/' + order.id + '/cancel', { reason }),
    onSuccess,
  });
  const submit = (event: FormEvent) => { event.preventDefault(); mutation.mutate(); };

  return (
    <Modal title="Скасувати замовлення" onClose={() => { if (!mutation.isPending) onClose(); }}>
      <form onSubmit={submit} className="space-y-5">
        <p className="font-mono text-sm font-medium">{order.documentNumber}</p>
        <p className="text-sm leading-relaxed text-neutral-600">
          Невідібраний резерв буде звільнено. Відібраний товар потрібно фізично повернути
          в комірку й окремо підтвердити повернення після скасування.
        </p>
        <ul className="divide-y divide-neutral-200 rounded-md border border-neutral-200 px-3">
          {order.lines.map((line) => {
            const reserved = line.allocations.reduce((sum, a) => sum + freeQuantity(a.allocatedQty, Number(a.pickedQty) + Number(a.releasedQty)), 0);
            const pendingReturn = line.allocations.reduce((sum, a) => sum + freeQuantity(a.pickedQty, a.returnedQty), 0);
            return <li key={line.id} className="py-3 text-xs">
              <p className="font-medium">{line.product.name}</p>
              <p className="mt-1.5 text-neutral-500">Звільнити резерв: {formatQuantity(reserved)} {unitLabel(line.product.unit)} · Повернути товар: {formatQuantity(pendingReturn)} {unitLabel(line.product.unit)}</p>
            </li>;
          })}
        </ul>
        {mutation.isError && <div role="alert" className="error-message"><AlertCircle size={16} className="shrink-0" />{errorMessage(mutation.error)}</div>}
        <div>
          <label htmlFor="cancel-reason" className="field-label">Причина скасування</label>
          <textarea id="cancel-reason" required minLength={3} maxLength={500} disabled={mutation.isPending}
            value={reason} onChange={(event) => setReason(event.target.value)} className="field" rows={3} />
        </div>
        <div className="flex flex-wrap justify-end gap-3 border-t border-neutral-200 pt-4">
          <button type="button" disabled={mutation.isPending} onClick={onClose} className="btn-secondary">Залишити замовлення</button>
          <button disabled={mutation.isPending || reason.trim().length < 3} className="btn-primary"><XCircle size={14} />{mutation.isPending ? 'Скасування…' : 'Скасувати замовлення'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ReturnStockDialog({ order, allocation, product, onClose, onSuccess }: {
  order: OutboundOrder;
  allocation: OutboundAllocation;
  product: Product;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const remaining = freeQuantity(allocation.pickedQty, allocation.returnedQty);
  const [quantity, setQuantity] = useState(String(remaining));
  const [targetLocationId, setTargetLocationId] = useState('');
  const [reason, setReason] = useState('');
  const quarantineRequired = order.status === 'COMPLETED' || allocation.batch.status !== 'ACTIVE' ||
    new Date(allocation.batch.expiryDate).getTime() <= Date.now();
  const locationsQuery = useQuery<Location[]>({
    queryKey: ['locations'], queryFn: async () => (await api.get('/locations')).data,
  });
  const locations = (locationsQuery.data || []).filter((location) => !location.isBlocked &&
    (quarantineRequired ? location.zone === 'QUARANTINE' : ['STORAGE', 'PICKING', 'QUARANTINE'].includes(location.zone)));
  const mutation = useMutation({
    mutationFn: () => api.post('/outbound/' + order.id + '/returns', {
      requestId, allocationId: allocation.id, targetLocationId, quantity: Number(quantity), reason,
    }),
    onSuccess,
  });
  const submit = (event: FormEvent) => { event.preventDefault(); mutation.mutate(); };
  const canSubmit = locations.some((location) => location.id === targetLocationId) && reason.trim().length >= 3 &&
    Number(quantity) > 0 && Number(quantity) <= remaining;

  return (
    <Modal title={order.status === 'COMPLETED' ? 'Повернення від клієнта' : 'Повернення відібраного товару'}
      onClose={() => { if (!mutation.isPending) onClose(); }}>
      <form onSubmit={submit} className="space-y-5">
        <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3 text-xs leading-relaxed">
          <p className="font-medium">{product.name}</p>
          <p className="mt-1 font-mono text-neutral-500">{order.documentNumber} · {allocation.batch.batchNumber}</p>
          <p className="mt-2">Можна повернути: <b>{formatQuantity(remaining)} {unitLabel(product.unit)}</b></p>
        </div>
        <p className="text-sm leading-relaxed text-neutral-600">{quarantineRequired
          ? 'Прийміть товар у карантинну комірку для перевірки якості. У цій зоні товар недоступний для FEFO.'
          : 'Поверніть відібраний товар у відкриту комірку зберігання, відбору або карантину.'}</p>
        {mutation.isError && <div role="alert" className="error-message"><AlertCircle size={16} className="shrink-0" />{errorMessage(mutation.error)}</div>}
        {locationsQuery.isError ? <QueryError onRetry={() => void locationsQuery.refetch()} /> : locationsQuery.isPending
          ? <p className="text-xs text-neutral-500">Завантаження комірок…</p>
          : locations.length === 0 ? <div role="alert" className="error-message">Немає доступної комірки для повернення. Потрібно створити або розблокувати комірку{quarantineRequired ? ' у зоні карантину' : ' зберігання, відбору або карантину'}.</div>
          : <div>
            <label htmlFor="return-location" className="field-label">Комірка фактичного повернення</label>
            <select id="return-location" required disabled={mutation.isPending} value={targetLocationId}
              onChange={(event) => setTargetLocationId(event.target.value)} className="field">
              <option value="">Оберіть комірку</option>
              {locations.map((location) => <option key={location.id} value={location.id}>{location.code} · {zoneLabels[location.zone]}</option>)}
            </select>
          </div>}
        <div>
          <label htmlFor="return-quantity" className="field-label">Фактично повернена кількість, {unitLabel(product.unit)}</label>
          <input id="return-quantity" type="number" required min="0.001" max={remaining} step="0.001" disabled={mutation.isPending}
            value={quantity} onChange={(event) => setQuantity(event.target.value)} className="field" />
        </div>
        <div>
          <label htmlFor="return-reason" className="field-label">Причина повернення</label>
          <textarea id="return-reason" required minLength={3} maxLength={500} disabled={mutation.isPending}
            value={reason} onChange={(event) => setReason(event.target.value)} className="field" rows={2} />
        </div>
        <p className="text-[11px] leading-relaxed text-neutral-500">Підтверджуйте лише після фактичного приймання товару в обрану комірку. Можна оформити часткове повернення.</p>
        <div className="flex flex-wrap justify-end gap-3 border-t border-neutral-200 pt-4">
          <button type="button" disabled={mutation.isPending} onClick={onClose} className="btn-secondary">Закрити</button>
          <button disabled={mutation.isPending || !canSubmit} className="btn-primary"><RotateCcw size={14} />{mutation.isPending ? 'Збереження…' : 'Підтвердити повернення'}</button>
        </div>
      </form>
    </Modal>
  );
}
