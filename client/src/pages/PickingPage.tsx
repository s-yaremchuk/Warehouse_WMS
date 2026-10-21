import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client.js';
import { OutboundOrder, Product } from '../types/index.js';
import {
  ArrowUpFromLine,
  Plus,
  Sparkles,
  CheckCircle,
  Truck,
  AlertCircle,
  X,
  PackageCheck,
} from 'lucide-react';

export const PickingPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [docNumber, setDocNumber] = useState(`OUT-${Date.now().toString().slice(-4)}`);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [requestedQty, setRequestedQty] = useState('');
  const [docNote, setDocNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [fefoResults, setFefoResults] = useState<any | null>(null);

  // Queries
  const { data: orders = [], isLoading } = useQuery<OutboundOrder[]>({
    queryKey: ['outbound-orders'],
    queryFn: async () => (await api.get('/outbound')).data,
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ['products'],
    queryFn: async () => (await api.get('/products')).data,
  });

  // Create Outbound Order Mutation
  const createOrderMutation = useMutation({
    mutationFn: async (payload: any) => (await api.post('/outbound', payload)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['outbound-orders'] });
      setShowCreateModal(false);
      setDocNumber(`OUT-${Date.now().toString().slice(-4)}`);
      setSelectedProductId('');
      setRequestedQty('');
    },
    onError: (err: any) => setErrorMsg(err.response?.data?.error || 'Помилка створення замовлення'),
  });

  // FEFO Allocation Mutation
  const allocateMutation = useMutation({
    mutationFn: async (orderId: string) => (await api.post(`/outbound/${orderId}/allocate`)).data,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['outbound-orders'] });
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      setFefoResults(data);
    },
    onError: (err: any) => setErrorMsg(err.response?.data?.error || 'Помилка алокації FEFO'),
  });

  // Dispatch Order Mutation
  const dispatchMutation = useMutation({
    mutationFn: async (orderId: string) => (await api.patch(`/outbound/${orderId}/dispatch`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['outbound-orders'] });
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['movements'] });
    },
  });

  const handleCreateOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    createOrderMutation.mutate({
      documentNumber: docNumber,
      note: docNote,
      lines: [{ productId: selectedProductId, requestedQty: Number(requestedQty) }],
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Комплектація та відбір (Picking & FEFO)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Автоматичний підбір та резервування партій за найближчим терміном придатності (FEFO)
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
          <span>Нове замовлення</span>
        </button>
      </div>

      {/* FEFO Allocation Notification Banner */}
      {fefoResults && (
        <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-2xl space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              <span>FEFO-алокація успішна! Партії автоматично зарезервовано:</span>
            </div>
            <button onClick={() => setFefoResults(null)} className="text-emerald-600 text-xs font-semibold">
              Закрити
            </button>
          </div>
          <div className="text-xs text-emerald-700 space-y-1">
            {fefoResults.map((r: any, idx: number) => (
              <div key={idx} className="bg-white/80 p-2 rounded-lg border border-emerald-100">
                <span className="font-semibold text-emerald-900">{r.product}: </span>
                {r.allocations.map((a: any, i: number) => (
                  <span key={i} className="inline-block mr-2">
                    [Комірка: <b>{a.locationCode}</b>, Партія: <b>{a.batchNumber}</b>, Термін:{' '}
                    <b>{new Date(a.expiryDate).toLocaleDateString('uk-UA')}</b>, Зарезервовано:{' '}
                    <b>{a.allocatedQty} од.</b>]
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Orders List */}
      <div className="space-y-4">
        {isLoading ? (
          <div className="bg-white p-8 rounded-2xl border text-center text-slate-400">
            Завантаження замовлень...
          </div>
        ) : orders.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border text-center text-slate-400">
            Замовлень на відвантаження ще немає. Створіть перше!
          </div>
        ) : (
          orders.map((order) => (
            <div
              key={order.id}
              className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <ArrowUpFromLine className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900">{order.documentNumber}</h3>
                    <p className="text-xs text-slate-400">
                      Створено: {new Date(order.createdAt).toLocaleDateString('uk-UA')} · {order.note || 'Без примітки'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {order.status === 'DRAFT' && (
                    <button
                      onClick={() => allocateMutation.mutate(order.id)}
                      disabled={allocateMutation.isPending}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Алокувати за FEFO</span>
                    </button>
                  )}

                  {order.status === 'IN_PROGRESS' && (
                    <button
                      onClick={() => dispatchMutation.mutate(order.id)}
                      disabled={dispatchMutation.isPending}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>Відвантажити зі складу</span>
                    </button>
                  )}

                  {order.status === 'COMPLETED' ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                      <CheckCircle className="w-3.5 h-3.5" /> Відвантажено
                    </span>
                  ) : order.status === 'IN_PROGRESS' ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
                      <PackageCheck className="w-3.5 h-3.5" /> Зібрано / В процесі
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                      Чернетка
                    </span>
                  )}
                </div>
              </div>

              {/* Order Lines */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                      <th className="py-1">Товар</th>
                      <th className="py-1">Замовлено</th>
                      <th className="py-1">Зібрано</th>
                      <th className="py-1">Виділена партія</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {order.lines.map((line) => (
                      <tr key={line.id} className="py-2">
                        <td className="py-2.5 font-medium text-slate-900">
                          {line.product?.name} ({line.product?.sku})
                        </td>
                        <td className="py-2.5 font-semibold text-slate-700">
                          {Number(line.requestedQty)} {line.product?.unit}
                        </td>
                        <td className="py-2.5 font-bold text-emerald-600">
                          {Number(line.pickedQty)} {line.product?.unit}
                        </td>
                        <td className="py-2.5 font-mono text-xs text-blue-700">
                          {line.batch ? (
                            <span className="bg-blue-50 px-2 py-0.5 rounded">
                              {line.batch.batchNumber} (до{' '}
                              {new Date(line.batch.expiryDate).toLocaleDateString('uk-UA')})
                            </span>
                          ) : (
                            <span className="text-slate-400">Очікує алокації FEFO</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal: Create Outbound Order */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-100">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-900">Створити замовлення на відбір</h3>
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
                  Номер замовлення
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
                  Товар для комплектації
                </label>
                <select
                  required
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  <option value="">Оберіть товар зі складу...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Кількість для відбору
                </label>
                <input
                  type="number"
                  step="any"
                  min="1"
                  required
                  value={requestedQty}
                  onChange={(e) => setRequestedQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Примітка (Клієнт / Маршрут)
                </label>
                <input
                  type="text"
                  value={docNote}
                  onChange={(e) => setDocNote(e.target.value)}
                  placeholder="напр. Аптека №4, рейс 12"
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
    </div>
  );
};
