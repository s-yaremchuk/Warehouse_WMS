import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client.js';
import { StockMovement, MovementType } from '../types/index.js';
import {
  ArrowRight,
  User,
  Filter,
} from 'lucide-react';

export const MovementsLogPage: React.FC = () => {
  const [selectedType, setSelectedType] = useState<string>('ALL');

  const { data: movements = [], isLoading } = useQuery<StockMovement[]>({
    queryKey: ['movements', { type: selectedType !== 'ALL' ? selectedType : undefined }],
    queryFn: async () => {
      const url = selectedType !== 'ALL' ? `/movements?type=${selectedType}` : '/movements';
      return (await api.get(url)).data;
    },
  });

  const movementTypes: { type: MovementType; label: string; badgeColor: string }[] = [
    { type: 'INBOUND_RECEIVE', label: 'Приймання на склад', badgeColor: 'bg-emerald-100 text-emerald-800' },
    { type: 'INTERNAL_TRANSFER', label: 'Внутрішнє переміщення', badgeColor: 'bg-blue-100 text-blue-800' },
    { type: 'PICKING_CONFIRM', label: 'Відбір замовлення', badgeColor: 'bg-indigo-100 text-indigo-800' },
    { type: 'OUTBOUND_DISPATCH', label: 'Відвантаження', badgeColor: 'bg-purple-100 text-purple-800' },
    { type: 'INVENTORY_ADJUSTMENT', label: 'Інвентаризація', badgeColor: 'bg-amber-100 text-amber-800' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Незмінний журнал рухів (Audit Trail)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Повна простежуваність операцій: хто, коли, який товар і партію перемістив
          </p>
        </div>

        {/* Filter */}
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="px-3 py-2 bg-white rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="ALL">Всі типи операцій</option>
            {movementTypes.map((mt) => (
              <option key={mt.type} value={mt.type}>
                {mt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Movements Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Час та операція</th>
                <th className="py-3 px-4">Товар & Партія</th>
                <th className="py-3 px-4">Маршрут комірок</th>
                <th className="py-3 px-4 text-right">Кількість</th>
                <th className="py-3 px-4">Користувач</th>
                <th className="py-3 px-4">Документ / Примітка</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    Завантаження журналу...
                  </td>
                </tr>
              ) : movements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    Записів у журналі не знайдено.
                  </td>
                </tr>
              ) : (
                movements.map((m) => {
                  const typeMeta = movementTypes.find((t) => t.type === m.type) || {
                    label: m.type,
                    badgeColor: 'bg-slate-100 text-slate-700',
                  };

                  return (
                    <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${typeMeta.badgeColor}`}
                        >
                          {typeMeta.label}
                        </span>
                        <p className="text-[11px] text-slate-400 mt-1">
                          {new Date(m.createdAt).toLocaleString('uk-UA')}
                        </p>
                      </td>

                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{m.batch?.product?.name}</p>
                        <p className="font-mono text-xs text-blue-700 mt-0.5">
                          {m.batch?.batchNumber}
                        </p>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-slate-700">
                          <span>{m.sourceLoc ? m.sourceLoc.code : '— (Вхід)'}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                          <span>{m.targetLoc ? m.targetLoc.code : '— (Вихід)'}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-bold text-slate-900">
                        {Number(m.quantity)}{' '}
                        <span className="text-xs font-normal text-slate-400">од.</span>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 text-xs text-slate-700">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          <span>{m.user?.fullName}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-xs text-slate-500 max-w-xs truncate">
                        {m.referenceDoc && (
                          <span className="font-mono font-semibold text-slate-700 block">
                            {m.referenceDoc}
                          </span>
                        )}
                        <span className="truncate">{m.note || '—'}</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
