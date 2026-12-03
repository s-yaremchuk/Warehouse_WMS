import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { QueryError } from '../components/QueryError.js';
import { useAuthStore } from '../store/authStore.js';
import { zoneLabels, batchLabels, movableQuantity } from '../lib/warehouse.js';
import { Link, useSearchParams } from 'react-router-dom';
import { StockWriteOffDialog } from '../components/StockWriteOffDialog.js';
import { api } from '../api/client.js';
import { StockItem, Location } from '../types/index.js';
import { Modal } from '../components/Modal.js';
import {
  Search,
  ArrowRightLeft,
  ShieldAlert,
  CheckCircle,
  AlertCircle,
  X,
} from 'lucide-react';

export const InventoryPage: React.FC = () => {
  const role = useAuthStore((state) => state.user?.role);
  const canManage = role === 'ADMIN' || role === 'MANAGER';
  const canOperate = canManage || role === 'OPERATOR';
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get('search') || '');
  const [writeOffStock, setWriteOffStock] = useState<StockItem | null>(null);
  const [writeOffDocument, setWriteOffDocument] = useState('');
  const [selectedStock, setSelectedStock] = useState<StockItem | null>(null);
  const [targetLocationId, setTargetLocationId] = useState('');
  const [transferQty, setTransferQty] = useState('');
  const [transferError, setTransferError] = useState('');
  const [transferSuccess, setTransferSuccess] = useState('');
  const [adjustStock, setAdjustStock] = useState<StockItem | null>(null);
  const [actualQuantity, setActualQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const adjustMutation = useMutation({
    mutationFn: async () => api.post('/stock/adjust', {
      batchId: adjustStock!.batchId, locationId: adjustStock!.locationId,
      newQuantity: Number(actualQuantity), reason,
    }),
    onSuccess: () => {
      ['stock', 'batches', 'movements', 'locations'].forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));
      setAdjustStock(null); setActionError('');
    },
    onError: (err: any) => setActionError(err.response?.data?.error || 'Не вдалося скоригувати залишок'),
  });

  // Queries
  const { data: stock = [], isLoading, isError, refetch } = useQuery<StockItem[]>({
    queryKey: ['stock'],
    queryFn: async () => (await api.get('/stock')).data,
  });

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ['locations'],
    queryFn: async () => (await api.get('/locations')).data,
  });

  // Transfer Mutation
  const transferMutation = useMutation({
    mutationFn: async (payload: {
      batchId: string;
      sourceLocationId: string;
      targetLocationId: string;
      quantity: number;
    }) => {
      return (await api.post('/stock/transfer', payload)).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['movements'] });
      queryClient.invalidateQueries({ queryKey: ['locations'] });
      queryClient.invalidateQueries({ queryKey: ['batches'] });
      setTransferSuccess('Переміщення успішно виконано!');
      setTimeout(() => {
        setSelectedStock(null);
        setTransferSuccess('');
        setTransferQty('');
        setTargetLocationId('');
      }, 1200);
    },
    onError: (err: any) => {
      setTransferError(err.response?.data?.error || 'Помилка виконання переміщення');
    },
  });

  // Batch Status Mutation (Toggle Quarantine)
  const statusMutation = useMutation({
    mutationFn: async ({ batchId, status }: { batchId: string; status: string }) => {
      return (await api.patch(`/batches/${batchId}/status`, { status })).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['batches'] });
    },
    onError: (err: any) => setActionError(err.response?.data?.error || 'Не вдалося змінити статус партії'),
  });

  const handleOpenTransfer = (item: StockItem) => {
    setSelectedStock(item);
    setTransferError('');
    setTransferSuccess('');
    setTransferQty(String(movableQuantity(item)));
  };

  const handleExecuteTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStock || !targetLocationId || !transferQty) return;
    setTransferError('');

    transferMutation.mutate({
      batchId: selectedStock.batchId,
      sourceLocationId: selectedStock.locationId,
      targetLocationId,
      quantity: Number(transferQty),
    });
  };

  const filteredStock = stock.filter((item) => {
    const s = searchTerm.toLowerCase();
    const prodName = item.batch?.product?.name?.toLowerCase() || '';
    const sku = item.batch?.product?.sku?.toLowerCase() || '';
    const lot = item.batch?.batchNumber?.toLowerCase() || '';
    const loc = item.location?.code?.toLowerCase() || '';
    const matchesSearch = prodName.includes(s) || sku.includes(s) || lot.includes(s) || loc.includes(s);
    const expired = new Date(item.batch.expiryDate).getTime() <= Date.now() || item.batch.status === 'EXPIRED';
    const matchesStatus = statusFilter === 'ALL' || (statusFilter === 'EXPIRED' ? expired
      : statusFilter === 'QUARANTINE' ? item.location.zone === 'QUARANTINE' || item.batch.status === 'QUARANTINE'
      : item.batch.status === statusFilter && !expired);
    return matchesSearch && matchesStatus;
  });

  const now = new Date();

  if (isError) return <QueryError onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-neutral-900 tracking-tight">
            Складські залишки та партії
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            Адресне розміщення, партійний облік та контроль термінів придатності (FEFO)
          </p>
        </div>

        {/* Search */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder="Пошук за товаром, SKU, партією, коміркою..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-md border border-neutral-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-neutral-500/20 focus:border-neutral-500"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">{[['ALL', 'Усі'], ['ACTIVE', 'Активні'], ['QUARANTINE', 'Карантин'], ['EXPIRED', 'Прострочені'], ['BLOCKED', 'Заблоковані']].map(([value, label]) => <button key={value} aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)} className={statusFilter === value ? 'btn-primary' : 'btn-secondary'}>{label}</button>)}</div>
        <span className="text-xs text-neutral-500">Позицій: {filteredStock.length}</span>
      </div>
      {actionError && !adjustStock && <div role="alert" className="error-message">{actionError}</div>}
      {writeOffDocument && <div role="status" className="rounded-md border border-neutral-300 bg-white p-3 text-sm">Товар списано. <Link className="underline underline-offset-4" to={'/movements?search=' + encodeURIComponent(writeOffDocument)}>Переглянути запис у журналі</Link></div>}

      {/* Stock Table */}
      <div className="bg-white rounded-md border border-neutral-200/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-neutral-50/75 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                <th className="py-3 px-4">Товар / SKU</th>
                <th className="py-3 px-4">Партія</th>
                <th className="py-3 px-4">Термін придатності</th>
                <th className="py-3 px-4">Комірка (Зона)</th>
                <th className="py-3 px-4 text-right">Залишок</th>
                <th className="py-3 px-4 text-right">Резерв</th>
                <th className="py-3 px-4 text-right">Контроль якості</th>
                <th className="py-3 px-4 text-right">До переміщення</th>
                <th className="py-3 px-4 text-center">Статус партії</th>
                <th className="py-3 px-4 text-center">Дії</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-sm">
              {isLoading ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-neutral-400">
                    Завантаження залишків...
                  </td>
                </tr>
              ) : filteredStock.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-neutral-400">
                    Товарів за вашим запитом не знайдено.
                  </td>
                </tr>
              ) : (
                filteredStock.map((item) => {
                  const qty = Number(item.quantity);
                  const res = Number(item.reservedQuantity);
                  const avail = movableQuantity(item);
                  const expDate = new Date(item.batch?.expiryDate);
                  const daysLeft = Math.ceil(
                    (expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
                  );
                  const isExpiring = daysLeft <= 30;
                  const isExpired = expDate.getTime() <= now.getTime() || item.batch.status === 'EXPIRED';

                  return (
                    <tr key={item.id} className="hover:bg-neutral-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-medium text-neutral-900">
                        {item.batch?.product?.name}
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-[11px] font-mono text-neutral-400">
                            {item.batch?.product?.sku}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-neutral-100 text-neutral-600">
                            {item.batch?.product?.unit}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="font-mono text-xs font-semibold text-neutral-700 bg-neutral-50 px-2 py-1 rounded-md">
                          {item.batch?.batchNumber}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex flex-col">
                          <span className="text-xs font-medium text-neutral-800">
                            {expDate.toLocaleDateString('uk-UA')}
                          </span>
                          {isExpired ? (
                            <span className="text-[10px] font-semibold text-neutral-600">
                              Прострочено ({Math.abs(daysLeft)}д)
                            </span>
                          ) : isExpiring ? (
                            <span className="text-[10px] font-semibold text-neutral-600">
                              Спливає через {daysLeft}д (пріоритет відбору)
                            </span>
                          ) : (
                            <span className="text-[10px] text-neutral-600 font-medium">
                              {daysLeft} днів
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-neutral-900 bg-neutral-100 px-2 py-0.5 rounded">
                            {item.location?.code}
                          </span>
                          <span className="text-[10px] text-neutral-400">
                            ({zoneLabels[item.location.zone]})
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right font-semibold text-neutral-900">
                        {qty}
                      </td>

                      <td className="py-3.5 px-4 text-right text-xs text-neutral-600 font-medium">
                        {res > 0 ? res : '—'}
                      </td>

                      <td className="py-3.5 px-4 text-right text-xs text-neutral-600">
                        {Number(item.qualityHeldQuantity || 0) > 0 ? <Link to="/quality" className="underline underline-offset-4" aria-label={`Контроль якості: утримано ${Number(item.qualityHeldQuantity)} — ${item.batch.product?.name}`} title="Товар очікує перевірки якості або відхилений">{Number(item.qualityHeldQuantity)}</Link> : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-neutral-600">
                        {avail}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <button
                          disabled={!canManage || statusMutation.isPending || !['ACTIVE', 'QUARANTINE'].includes(item.batch.status)}
                          onClick={() =>
                            statusMutation.mutate({
                              batchId: item.batchId,
                              status:
                                item.batch?.status === 'QUARANTINE' ? 'ACTIVE' : 'QUARANTINE',
                            })
                          }
                          title="Клікніть, щоб змінити статус (Карантин / Активна)"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold transition-colors bg-neutral-50 text-neutral-700 hover:bg-neutral-100"
                        >
                          {item.batch?.status === 'ACTIVE' ? (
                            <>
                              <CheckCircle className="w-3 h-3" />
                              <span>{isExpired ? 'Прострочена' : 'Активна'}</span>
                            </>
                          ) : (
                            <>
                              <ShieldAlert className="w-3 h-3" />
                              <span>{batchLabels[item.batch.status]}</span>
                            </>
                          )}
                        </button>
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <button
                          disabled={!canOperate || avail <= 0 || item.location.isBlocked}
                          onClick={() => handleOpenTransfer(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 rounded-md text-xs font-semibold transition-colors"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                          <span>Перемістити</span>
                        </button>
                        {canManage && <button onClick={() => { setAdjustStock(item); setActualQuantity(''); setReason(''); setActionError(''); }} className="mt-1 block w-full text-center text-[11px] text-neutral-600 underline underline-offset-4">Перерахувати</button>}
                        {canManage && <button disabled={avail <= 0 || item.location.isBlocked} onClick={() => { setWriteOffDocument(''); setWriteOffStock(item); }} className="mt-2 block w-full text-center text-[11px] text-neutral-600 underline underline-offset-4">Списати</button>}
                        <Link to={'/movements?batchId=' + item.batchId} className="mt-2 block text-[11px] text-neutral-500 underline underline-offset-4">Історія партії</Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {writeOffStock && <StockWriteOffDialog stock={writeOffStock} onClose={() => setWriteOffStock(null)} onSuccess={(document) => {
        ['stock', 'batches', 'movements', 'locations'].forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));
        setWriteOffStock(null); setWriteOffDocument(document);
      }} />}
      {adjustStock && <Modal title="Коригування після перерахунку" onClose={() => { if (!adjustMutation.isPending) setAdjustStock(null); }}>
        <form onSubmit={(event) => { event.preventDefault(); setActionError(''); adjustMutation.mutate(); }} className="space-y-4">
          <p className="text-sm">{adjustStock.batch.product?.name} · {adjustStock.batch.batchNumber} · {adjustStock.location.code}</p>
          <p className="text-xs text-neutral-500">У системі: {Number(adjustStock.quantity)}. Зарезервовано: {Number(adjustStock.reservedQuantity)}. Утримано контролем якості: {Number(adjustStock.qualityHeldQuantity || 0)}. Коригування буде записано до журналу.</p>
          {actionError && <div role="alert" className="error-message">{actionError}</div>}
          <div><label htmlFor="actual-quantity" className="field-label">Фактична кількість</label><input id="actual-quantity" type="number" required min={Number((Number(adjustStock.reservedQuantity) + Number(adjustStock.qualityHeldQuantity || 0)).toFixed(3))} step="0.001" value={actualQuantity} onChange={(event) => setActualQuantity(event.target.value)} className="field" /></div>
          <div><label htmlFor="adjust-reason" className="field-label">Причина розбіжності</label><textarea id="adjust-reason" required minLength={3} value={reason} onChange={(event) => setReason(event.target.value)} className="field" rows={3} /></div>
          <div className="flex justify-end gap-3"><button type="button" disabled={adjustMutation.isPending} onClick={() => setAdjustStock(null)} className="btn-secondary">Скасувати</button><button disabled={adjustMutation.isPending} className="btn-primary">{adjustMutation.isPending ? 'Збереження…' : 'Зберегти результат'}</button></div>
        </form>
      </Modal>}

      {/* Modal: Transfer Stock between Locations */}
      {selectedStock && (
        <div className="fixed inset-0 bg-neutral-900/50 z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-label="Складська операція" className="bg-white rounded-md max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 border border-neutral-200">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <div className="flex items-center gap-2 text-neutral-900 font-semibold">
                <ArrowRightLeft className="w-5 h-5 text-neutral-600" />
                <span>Переміщення залишку</span>
              </div>
              <button
                onClick={() => setSelectedStock(null)}
                className="text-neutral-400 hover:text-neutral-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {transferError && (
              <div className="mt-4 p-3 bg-neutral-50 border border-neutral-200 text-neutral-700 text-xs rounded-md flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{transferError}</span>
              </div>
            )}

            {transferSuccess && (
              <div className="mt-4 p-3 bg-neutral-50 border border-neutral-200 text-neutral-700 text-xs rounded-md flex items-center gap-2">
                <CheckCircle className="w-4 h-4 flex-shrink-0" />
                <span>{transferSuccess}</span>
              </div>
            )}

            <form onSubmit={handleExecuteTransfer} className="mt-4 space-y-4">
              <div className="p-3 bg-neutral-50 rounded-md space-y-1 text-xs">
                <p className="font-semibold text-neutral-800">
                  {selectedStock.batch?.product?.name}
                </p>
                <p className="text-neutral-500">
                  Партія: <span className="font-mono font-semibold text-neutral-700">{selectedStock.batch?.batchNumber}</span>
                </p>
                <p className="text-neutral-500">
                  Поточна комірка:{' '}
                  <span className="font-mono font-semibold text-neutral-700">
                    {selectedStock.location?.code}
                  </span>{' '}
                  ({zoneLabels[selectedStock.location.zone]})
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Цільова комірка (Куди перемістити)
                </label>
                <select
                  required
                  value={targetLocationId}
                  onChange={(e) => setTargetLocationId(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-neutral-200 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-500/20"
                >
                  <option value="">Оберіть комірку...</option>
                  {locations
                    .filter((l) => l.id !== selectedStock.locationId && !l.isBlocked)
                    .map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.code} — {zoneLabels[loc.zone]} (штрихкод: {loc.barcode})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Кількість для переміщення
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max={movableQuantity(selectedStock)}
                  required
                  value={transferQty}
                  onChange={(e) => setTransferQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-neutral-200 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-500/20"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedStock(null)}
                  className="flex-1 py-2.5 px-4 border border-neutral-200 hover:bg-neutral-50 text-neutral-700 font-semibold rounded-md text-sm transition-colors"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={transferMutation.isPending || Boolean(transferSuccess)}
                  className="flex-1 py-2.5 px-4 bg-neutral-600 hover:bg-neutral-700 text-white font-semibold rounded-md text-sm transition-colors disabled:opacity-60"
                >
                  {transferMutation.isPending ? 'Виконується...' : 'Підтвердити'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
