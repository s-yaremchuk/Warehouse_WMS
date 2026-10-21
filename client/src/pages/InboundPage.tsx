import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client.js';
import { InboundOrder, Product } from '../types/index.js';
import {
  ArrowDownToLine,
  Plus,
  CheckCircle,
  Clock,
  AlertCircle,
  X,
} from 'lucide-react';

export const InboundPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [receiveLineId, setReceiveLineId] = useState<string | null>(null);

  // New Order Form state
  const [docNumber, setDocNumber] = useState(`INB-${Date.now().toString().slice(-4)}`);
  const [docNote, setDocNote] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [expectedQty, setExpectedQty] = useState('');

  // Receive Line state
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [receivedQty, setReceivedQty] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Queries
  const { data: orders = [], isLoading } = useQuery<InboundOrder[]>({
    queryKey: ['inbound-orders'],
    queryFn: async () => (await api.get('/inbound')).data,
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ['products'],
    queryFn: async () => (await api.get('/products')).data,
  });

  // Create Order Mutation
  const createOrderMutation = useMutation({
    mutationFn: async (payload: any) => (await api.post('/inbound', payload)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inbound-orders'] });
      setShowCreateModal(false);
      setDocNumber(`INB-${Date.now().toString().slice(-4)}`);
      setSelectedProductId('');
      setExpectedQty('');
    },
    onError: (err: any) => setErrorMsg(err.response?.data?.error || 'Помилка створення накладної'),
  });

  // Receive Line Mutation
  const receiveMutation = useMutation({
    mutationFn: async (payload: any) => (await api.post('/inbound/receive', payload)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inbound-orders'] });
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['batches'] });
      queryClient.invalidateQueries({ queryKey: ['movements'] });
      setReceiveLineId(null);
      setBatchNumber('');
      setExpiryDate('');
      setReceivedQty('');
    },
    onError: (err: any) => setErrorMsg(err.response?.data?.error || 'Помилка оприбуткування'),
  });

  const handleCreateOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    createOrderMutation.mutate({
      documentNumber: docNumber,
      note: docNote,
      lines: [{ productId: selectedProductId, expectedQty: Number(expectedQty) }],
    });
  };

  const handleReceiveLine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveLineId) return;
    setErrorMsg('');

    receiveMutation.mutate({
      lineId: receiveLineId,
      batchNumber,
      expiryDate,
      receivedQty: Number(receivedQty),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Приймання товару (Inbound)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Оприбуткування партій, реєстрація термінів придатності та надходження до зони RECEIVING
          </p>
        </div>

        <button
          onClick={() => {
            setShowCreateModal(true);
            setErrorMsg('');
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-sm transition-all shadow-md shadow-blue-600/20"
        >
          <Plus className="w-4 h-4" />
          <span>Нове надходження</span>
        </button>
      </div>

      {/* Orders List */}
      <div className="space-y-4">
        {isLoading ? (
          <div className="bg-white p-8 rounded-2xl border text-center text-slate-400">
            Завантаження документів...
          </div>
        ) : orders.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border text-center text-slate-400">
            Немає зареєстрованих надходжень. Створіть перше!
          </div>
        ) : (
          orders.map((order) => (
            <div
              key={order.id}
              className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                    <ArrowDownToLine className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900">{order.documentNumber}</h3>
                    <p className="text-xs text-slate-400">
                      Створено: {new Date(order.createdAt).toLocaleDateString('uk-UA')}
                    </p>
                  </div>
                </div>

                <div>
                  {order.status === 'COMPLETED' ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                      <CheckCircle className="w-3.5 h-3.5" /> Виконано повністю
                    </span>
                  ) : order.status === 'IN_PROGRESS' ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                      <Clock className="w-3.5 h-3.5" /> В процесі приймання
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                      Чернетка
                    </span>
                  )}
                </div>
              </div>

              {/* Lines in this order */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                      <th className="py-1">Товар</th>
                      <th className="py-1">Очікувалось</th>
                      <th className="py-1">Прийнято</th>
                      <th className="py-1">Партія</th>
                      <th className="py-1 text-right">Дія</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {order.lines.map((line) => {
                      const isComplete = Number(line.receivedQty) >= Number(line.expectedQty);

                      return (
                        <tr key={line.id} className="py-2">
                          <td className="py-2.5 font-medium text-slate-900">
                            {line.product?.name} ({line.product?.sku})
                          </td>
                          <td className="py-2.5 font-semibold text-slate-600">
                            {Number(line.expectedQty)} {line.product?.unit}
                          </td>
                          <td className="py-2.5 font-bold text-emerald-600">
                            {Number(line.receivedQty)} {line.product?.unit}
                          </td>
                          <td className="py-2.5 font-mono text-xs text-blue-700">
                            {line.batch ? line.batch.batchNumber : '—'}
                          </td>
                          <td className="py-2.5 text-right">
                            {!isComplete && (
                              <button
                                onClick={() => {
                                  setReceiveLineId(line.id);
                                  setReceivedQty(
                                    String(Number(line.expectedQty) - Number(line.receivedQty))
                                  );
                                  setErrorMsg('');
                                }}
                                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-colors"
                              >
                                Оприбуткувати партію
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal: Create Inbound Order */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-100">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-900">Створити накладну надходження</h3>
              <button onClick={() => setShowCreateModal(false)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mt-4 p-3 bg-rose-50 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleCreateOrder} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Номер документа
                </label>
                <input
                  type="text"
                  required
                  value={docNumber}
                  onChange={(e) => setDocNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Товар для надходження
                </label>
                <select
                  required
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  <option value="">Оберіть товар зі списку...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Очікувана кількість
                </label>
                <input
                  type="number"
                  step="any"
                  min="1"
                  required
                  value={expectedQty}
                  onChange={(e) => setExpectedQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Примітка
                </label>
                <input
                  type="text"
                  value={docNote}
                  onChange={(e) => setDocNote(e.target.value)}
                  placeholder="Номер авто / ТТН"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 py-2.5 px-4 border rounded-xl text-sm font-semibold"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={createOrderMutation.isPending}
                  className="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-md shadow-blue-600/20"
                >
                  {createOrderMutation.isPending ? 'Створення...' : 'Створити'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Receive Line into Batch */}
      {receiveLineId && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-100">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-900">Оприбуткування партії товару</h3>
              <button onClick={() => setReceiveLineId(null)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mt-4 p-3 bg-rose-50 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleReceiveLine} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Номер партії (Lot Number)
                </label>
                <input
                  type="text"
                  required
                  placeholder="напр. LOT-2026-X1"
                  value={batchNumber}
                  onChange={(e) => setBatchNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Термін придатності (Expiry Date) *
                </label>
                <input
                  type="date"
                  required
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <p className="text-[11px] text-amber-600 mt-1">
                  Обов’язково для коректного алгоритму відбору FEFO
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Фактична кількість
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.001"
                  required
                  value={receivedQty}
                  onChange={(e) => setReceivedQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div className="p-3 bg-blue-50 rounded-xl text-xs text-blue-800">
                Товар буде зараховано у вхідну комірку <span className="font-bold">RCV-01</span>,
                після чого його можна перемістити у комірку довготривалого зберігання.
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setReceiveLineId(null)}
                  className="flex-1 py-2.5 px-4 border rounded-xl text-sm font-semibold"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={receiveMutation.isPending}
                  className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold shadow-md shadow-emerald-600/20"
                >
                  {receiveMutation.isPending ? 'Запис...' : 'Прийняти на склад'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
