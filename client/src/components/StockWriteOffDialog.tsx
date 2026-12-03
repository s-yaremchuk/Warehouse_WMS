import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { PackageMinus } from 'lucide-react';
import { api } from '../api/client.js';
import type { StockItem } from '../types/index.js';
import { formatQuantity, movableQuantity, unitLabel } from '../lib/warehouse.js';
import { Modal } from './Modal.js';

export function StockWriteOffDialog({ stock, onClose, onSuccess }: {
  stock: StockItem; onClose: () => void; onSuccess: (document: string) => void;
}) {
  const available = movableQuantity(stock);
  const unit = unitLabel(stock.batch.product?.unit);
  const [requestId] = useState(() => crypto.randomUUID());
  const [quantity, setQuantity] = useState(String(available));
  const [reason, setReason] = useState('');
  const mutation = useMutation({
    mutationFn: async () => (await api.post('/stock/write-off', {
      requestId, batchId: stock.batchId, locationId: stock.locationId, quantity: Number(quantity), reason,
    })).data,
    onSuccess: (data) => onSuccess(data.referenceDoc),
  });
  const submit = (event: FormEvent) => { event.preventDefault(); mutation.mutate(); };
  const valid = Number.isFinite(Number(quantity)) && Number(quantity) > 0 && Number(quantity) <= available && reason.trim().length >= 3;
  return <Modal title="Списання товару зі складу" onClose={onClose} busy={mutation.isPending}>
    <form onSubmit={submit} className="space-y-4">
      <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3 text-xs leading-relaxed">
        <p className="font-medium">{stock.batch.product?.name}</p>
        <p className="mt-1 font-mono text-neutral-500">{stock.batch.batchNumber} · {stock.location.code}</p>
        <p className="mt-2">Вільно до списання: <b>{formatQuantity(available)} {unit}</b></p>
        <p className="mt-1 text-neutral-500">Резерв: {formatQuantity(stock.reservedQuantity)} {unit} · Контроль якості: {formatQuantity(stock.qualityHeldQuantity || 0)} {unit}</p>
      </div>
      {mutation.isError && <div role="alert" className="error-message">{isAxiosError(mutation.error)
        ? mutation.error.response?.data?.error || 'Не вдалося списати товар. Повторіть запит.' : 'Не вдалося списати товар'}</div>}
      <div><label htmlFor="stock-write-off-quantity" className="field-label">Фактично списана кількість, {unit}</label>
        <input id="stock-write-off-quantity" className="field" type="number" required min="0.001" step="0.001" max={available}
          disabled={mutation.isPending} value={quantity} onChange={(event) => setQuantity(event.target.value)} /></div>
      <div><label htmlFor="stock-write-off-reason" className="field-label">Причина списання</label>
        <textarea id="stock-write-off-reason" className="field" required minLength={3} maxLength={1000} rows={3}
          placeholder="Наприклад, закінчився термін придатності або пошкоджено упаковку"
          disabled={mutation.isPending} value={reason} onChange={(event) => setReason(event.target.value)} /></div>
      <p className="text-xs leading-relaxed text-neutral-600">Підтверджуйте після фактичного вилучення товару. Кількість зменшиться, а причина й виконавець залишаться в журналі. Повернення, утримані контролем якості, списуються через «Контроль якості» після відхилення.</p>
      <div className="flex flex-wrap justify-end gap-2 border-t border-neutral-200 pt-4">
        <button type="button" className="btn-secondary" disabled={mutation.isPending} onClick={onClose}>Закрити</button>
        <button className="btn-primary" disabled={mutation.isPending || !valid}><PackageMinus size={14} />{mutation.isPending ? 'Списання…' : 'Підтвердити списання'}</button>
      </div>
    </form>
  </Modal>;
}
