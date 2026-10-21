import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client.js';
import { StockItem, Location } from '../types/index.js';
import {
  Search,
  ArrowRightLeft,
  ShieldAlert,
  CheckCircle,
  AlertCircle,
  X,
} from 'lucide-react';

export const InventoryPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStock, setSelectedStock] = useState<StockItem | null>(null);
  const [targetLocationId, setTargetLocationId] = useState('');
  const [transferQty, setTransferQty] = useState('');
  const [transferError, setTransferError] = useState('');
  const [transferSuccess, setTransferSuccess] = useState('');

  // Queries
  const { data: stock = [], isLoading } = useQuery<StockItem[]>({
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
  });

  const handleOpenTransfer = (item: StockItem) => {
    setSelectedStock(item);
    setTransferError('');
    setTransferSuccess('');
    setTransferQty(String(Number(item.quantity) - Number(item.reservedQuantity)));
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
    return prodName.includes(s) || sku.includes(s) || lot.includes(s) || loc.includes(s);
  });

  const now = new Date();

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Складські залишки та партії
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Адресне розміщення, партійний облік та контроль термінів придатності (FEFO)
          </p>
        </div>

        {/* Search */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Пошук за товаром, SKU, партією, коміркою..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>
      </div>

      {/* Stock Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Товар & SKU</th>
                <th className="py-3 px-4">Партія (Lot #)</th>
                <th className="py-3 px-4">Термін придатності</th>
                <th className="py-3 px-4">Комірка (Зона)</th>
                <th className="py-3 px-4 text-right">Залишок</th>
                <th className="py-3 px-4 text-right">Резерв</th>
                <th className="py-3 px-4 text-right">Доступно</th>
                <th className="py-3 px-4 text-center">Статус партії</th>
                <th className="py-3 px-4 text-center">Дії</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {isLoading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    Завантаження залишків...
                  </td>
                </tr>
              ) : filteredStock.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    Товарів за вашим запитом не знайдено.
                  </td>
                </tr>
              ) : (
                filteredStock.map((item) => {
                  const qty = Number(item.quantity);
                  const res = Number(item.reservedQuantity);
                  const avail = qty - res;
                  const expDate = new Date(item.batch?.expiryDate);
                  const daysLeft = Math.ceil(
                    (expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
                  );
                  const isExpiring = daysLeft <= 30;
                  const isExpired = daysLeft <= 0;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-medium text-slate-900">
                        {item.batch?.product?.name}
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-[11px] font-mono text-slate-400">
                            {item.batch?.product?.sku}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">
                            {item.batch?.product?.unit}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="font-mono text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-1 rounded-md">
                          {item.batch?.batchNumber}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex flex-col">
                          <span className="text-xs font-medium text-slate-800">
                            {expDate.toLocaleDateString('uk-UA')}
                          </span>
                          {isExpired ? (
                            <span className="text-[10px] font-semibold text-rose-600">
                              Прострочено ({Math.abs(daysLeft)}д)
                            </span>
                          ) : isExpiring ? (
                            <span className="text-[10px] font-semibold text-amber-600">
                              Спливає через {daysLeft}д (FEFO priority)
                            </span>
                          ) : (
                            <span className="text-[10px] text-emerald-600 font-medium">
                              {daysLeft} днів
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                            {item.location?.code}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            ({item.location?.zone})
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right font-semibold text-slate-900">
                        {qty}
                      </td>

                      <td className="py-3.5 px-4 text-right text-xs text-amber-600 font-medium">
                        {res > 0 ? res : '—'}
                      </td>

                      <td className="py-3.5 px-4 text-right font-bold text-emerald-600">
                        {avail}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <button
                          onClick={() =>
                            statusMutation.mutate({
                              batchId: item.batchId,
                              status:
                                item.batch?.status === 'QUARANTINE' ? 'ACTIVE' : 'QUARANTINE',
                            })
                          }
                          title="Клікніть, щоб змінити статус (Карантин / Активна)"
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all ${
                            item.batch?.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                          }`}
                        >
                          {item.batch?.status === 'ACTIVE' ? (
                            <>
                              <CheckCircle className="w-3 h-3" />
                              <span>Доступна</span>
                            </>
                          ) : (
                            <>
                              <ShieldAlert className="w-3 h-3" />
                              <span>Карантин</span>
                            </>
                          )}
                        </button>
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <button
                          onClick={() => handleOpenTransfer(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-semibold transition-colors"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                          <span>Перемістити</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Transfer Stock between Locations */}
      {selectedStock && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-100">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2 text-slate-900 font-bold">
                <ArrowRightLeft className="w-5 h-5 text-blue-600" />
                <span>Переміщення залишку</span>
              </div>
              <button
                onClick={() => setSelectedStock(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {transferError && (
              <div className="mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{transferError}</span>
              </div>
            )}

            {transferSuccess && (
              <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs rounded-xl flex items-center gap-2">
                <CheckCircle className="w-4 h-4 flex-shrink-0" />
                <span>{transferSuccess}</span>
              </div>
            )}

            <form onSubmit={handleExecuteTransfer} className="mt-4 space-y-4">
              <div className="p-3 bg-slate-50 rounded-xl space-y-1 text-xs">
                <p className="font-semibold text-slate-800">
                  {selectedStock.batch?.product?.name}
                </p>
                <p className="text-slate-500">
                  Партія: <span className="font-mono font-bold text-slate-700">{selectedStock.batch?.batchNumber}</span>
                </p>
                <p className="text-slate-500">
                  Поточна комірка:{' '}
                  <span className="font-mono font-bold text-blue-700">
                    {selectedStock.location?.code}
                  </span>{' '}
                  ({selectedStock.location?.zone})
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Цільова комірка (Куди перемістити)
                </label>
                <select
                  required
                  value={targetLocationId}
                  onChange={(e) => setTargetLocationId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  <option value="">Оберіть комірку...</option>
                  {locations
                    .filter((l) => l.id !== selectedStock.locationId && !l.isBlocked)
                    .map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.code} — {loc.zone} (штрихкод: {loc.barcode})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Кількість для переміщення
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.001"
                  max={Number(selectedStock.quantity) - Number(selectedStock.reservedQuantity)}
                  required
                  value={transferQty}
                  onChange={(e) => setTransferQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedStock(null)}
                  className="flex-1 py-2.5 px-4 border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold rounded-xl text-sm transition-colors"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={transferMutation.isPending}
                  className="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-sm transition-colors shadow-md shadow-blue-600/20 disabled:opacity-60"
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
