import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { PackageMinus } from 'lucide-react';
import { api } from '../api/client.js';
import type { ReturnQualityItem } from '../types/index.js';
import { formatQuantity, freeQuantity, unitLabel } from '../lib/warehouse.js';
import { Modal } from './Modal.js';

export function ReturnWriteOffDialog({ item, onClose, onSuccess }: {
  item: ReturnQualityItem; onClose: () => void; onSuccess: () => void;
}) {
  const remaining = freeQuantity(item.rejectedQty, item.writtenOffQty);
  const [requestId] = useState(() => crypto.randomUUID());
  const [quantity, setQuantity] = useState(String(remaining));
  const [reason, setReason] = useState('');
  const mutation = useMutation({
    mutationFn: () => api.post('/quality/returns/' + item.id + '/write-off', { requestId, quantity: Number(quantity), reason }),
    onSuccess,
  });
  const submit = (event: FormEvent) => { event.preventDefault(); mutation.mutate(); };
  const canSubmit = Number(quantity) > 0 && Number(quantity) <= remaining && reason.trim().length >= 3;

  return <Modal title="Списання відхиленого товару" onClose={() => { if (!mutation.isPending) onClose(); }}>
    <form onSubmit={submit} className="space-y-5">
      <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3 text-xs leading-relaxed">
        <p className="font-medium">{item.allocation.line.product.name}</p>
        <p className="mt-1 font-mono text-neutral-500">{item.allocation.line.order.documentNumber} · {item.allocation.batch.batchNumber}</p>
        <p className="mt-2">Карантинна комірка: <b>{item.location.code}</b></p>
        <p className="mt-1">Доступно до списання: <b>{formatQuantity(remaining)} {unitLabel(item.allocation.line.product.unit)}</b></p>
        <p className="mt-1 text-neutral-500">Раніше списано: {formatQuantity(item.writtenOffQty)} {unitLabel(item.allocation.line.product.unit)}</p>
      </div>
      {mutation.isError && <div role="alert" className="error-message">{isAxiosError(mutation.error)
        ? mutation.error.response?.data?.error || 'Не вдалося виконати списання. Повторіть запит.' : 'Не вдалося виконати списання'}</div>}
      <div>
        <label htmlFor="write-off-quantity" className="field-label">Фактично списана кількість, {unitLabel(item.allocation.line.product.unit)}</label>
        <input id="write-off-quantity" type="number" required min="0.001" step="0.001" max={remaining} disabled={mutation.isPending}
          value={quantity} onChange={(event) => setQuantity(event.target.value)} className="field" />
      </div>
      <div>
        <label htmlFor="write-off-reason" className="field-label">Причина списання</label>
        <textarea id="write-off-reason" required minLength={3} maxLength={1000} rows={3} disabled={mutation.isPending}
          value={reason} onChange={(event) => setReason(event.target.value)} className="field" />
      </div>
      <p className="text-sm leading-relaxed text-neutral-600">Підтверджуйте після фактичного вилучення цієї кількості зі складу. Залишок у карантині зменшиться, а причина, кількість і виконавець будуть записані до журналу.</p>
      <div className="flex flex-wrap justify-end gap-3 border-t border-neutral-200 pt-4">
        <button type="button" disabled={mutation.isPending} onClick={onClose} className="btn-secondary">Закрити</button>
        <button disabled={mutation.isPending || !canSubmit} className="btn-primary"><PackageMinus size={14} />{mutation.isPending ? 'Списання…' : 'Підтвердити списання'}</button>
      </div>
    </form>
  </Modal>;
}
