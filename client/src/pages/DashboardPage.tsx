import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client.js';
import { StockItem, Batch, StockMovement, Location } from '../types/index.js';
import {
  Boxes,
  AlertTriangle,
  MapPin,
  TrendingUp,
  Clock,
  ArrowRight,
  CheckCircle2,
  AlertOctagon,
} from 'lucide-react';
import { Link } from 'react-router-dom';

export const DashboardPage: React.FC = () => {
  const { data: stock = [], isLoading: loadingStock } = useQuery<StockItem[]>({
    queryKey: ['stock'],
    queryFn: async () => (await api.get('/stock')).data,
  });

  const { data: batches = [] } = useQuery<Batch[]>({
    queryKey: ['batches'],
    queryFn: async () => (await api.get('/batches')).data,
  });

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ['locations'],
    queryFn: async () => (await api.get('/locations')).data,
  });

  const { data: movements = [] } = useQuery<StockMovement[]>({
    queryKey: ['movements', { limit: 5 }],
    queryFn: async () => (await api.get('/movements?limit=5')).data,
  });

  // Calculate statistics
  const totalQuantity = stock.reduce(
    (sum, item) => sum + Number(item.quantity),
    0
  );

  const totalReserved = stock.reduce(
    (sum, item) => sum + Number(item.reservedQuantity),
    0
  );

  // Expiring soon (< 30 days)
  const now = new Date();
  const expiringBatches = batches.filter((b) => {
    const exp = new Date(b.expiryDate);
    const diffDays = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    return diffDays <= 30;
  });

  return (
    <div className="space-y-6">
      {/* Top Welcome & KPI row */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Панель управління складом
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Оперативний стан запасів, контроль партій та аналітика FEFO
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">Загальний залишок</p>
            <h3 className="text-2xl font-bold text-slate-900 mt-1">
              {loadingStock ? '...' : totalQuantity.toLocaleString()} <span className="text-xs font-normal text-slate-500">од.</span>
            </h3>
            <p className="text-xs text-blue-600 mt-1 font-medium">
              Зарезервовано: {totalReserved} од.
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Boxes className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">Активні партії</p>
            <h3 className="text-2xl font-bold text-slate-900 mt-1">
              {batches.filter((b) => b.status === 'ACTIVE').length}
            </h3>
            <p className="text-xs text-emerald-600 mt-1 font-medium flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Всі доступні для FEFO
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <TrendingUp className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">Спливає термін (&lt;30д)</p>
            <h3 className="text-2xl font-bold text-amber-600 mt-1">
              {expiringBatches.length}
            </h3>
            <p className="text-xs text-amber-700 font-medium mt-1">
              Пріоритет відбору FEFO
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase">Комірки складу</p>
            <h3 className="text-2xl font-bold text-slate-900 mt-1">
              {locations.length}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Заблоковано: {locations.filter((l) => l.isBlocked).length}
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <MapPin className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Main Grid: Critical Batches + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Critical Batches Alert Column (FEFO Radar) */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                <AlertOctagon className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Контроль термінів придатності (FEFO Radar)
                </h2>
                <p className="text-xs text-slate-500">
                  Партії, що вимагають першочергового відвантаження або ревізії
                </p>
              </div>
            </div>
            <Link
              to="/inventory"
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
            >
              Всі партії <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  <th className="py-2.5">Товар</th>
                  <th className="py-2.5">Партія</th>
                  <th className="py-2.5">Термін придатності</th>
                  <th className="py-2.5">Залишок</th>
                  <th className="py-2.5">Статус FEFO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {expiringBatches.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                      Немає критичних партій. Усі терміни в нормі!
                    </td>
                  </tr>
                ) : (
                  expiringBatches.map((batch) => {
                    const exp = new Date(batch.expiryDate);
                    const daysLeft = Math.ceil(
                      (exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
                    );
                    const isExpired = daysLeft < 0;

                    return (
                      <tr key={batch.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 font-medium text-slate-900">
                          {batch.product?.name || 'Н/Д'}
                          <span className="block text-[11px] text-slate-400">
                            {batch.product?.sku}
                          </span>
                        </td>
                        <td className="py-3 font-mono text-xs font-semibold text-slate-700">
                          {batch.batchNumber}
                        </td>
                        <td className="py-3 text-xs">
                          {exp.toLocaleDateString('uk-UA')}
                        </td>
                        <td className="py-3 font-semibold text-slate-900">
                          {batch.stockItems?.reduce(
                            (s, i) => s + Number(i.quantity),
                            0
                          ) || 0}{' '}
                          <span className="text-xs text-slate-400 font-normal">од.</span>
                        </td>
                        <td className="py-3">
                          {isExpired ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800">
                              Прострочено ({Math.abs(daysLeft)}д тому)
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                              Залишилось {daysLeft} дн.
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Movements Log Preview */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900">Останні рухи</h2>
            <Link
              to="/movements"
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
            >
              Весь журнал <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="space-y-4">
            {movements.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">Рухів ще не зафіксовано</p>
            ) : (
              movements.map((m) => (
                <div key={m.id} className="flex items-start gap-3 p-3 bg-slate-50/80 rounded-xl">
                  <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Clock className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {m.type.replace('_', ' ')}
                      </p>
                      <span className="text-[10px] text-slate-400">
                        {new Date(m.createdAt).toLocaleTimeString('uk-UA', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 truncate mt-0.5">
                      {m.batch?.product?.name || 'Товар'} ({Number(m.quantity)} од.)
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {m.sourceLoc ? `${m.sourceLoc.code} → ` : ''}
                      {m.targetLoc ? m.targetLoc.code : ''} · {m.user?.fullName}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
