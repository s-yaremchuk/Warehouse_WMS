import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QueryError } from '../components/QueryError.js';
import { api } from '../api/client.js';
import { StockMovement, MovementType } from '../types/index.js';
import { movementLabels, unitLabel } from '../lib/warehouse.js';
import {
  ArrowRight,
  User,
  Filter,
} from 'lucide-react';

export const MovementsLogPage: React.FC = () => {
  const [selectedType, setSelectedType] = useState<string>('ALL');

  const { data: movements = [], isLoading, isError, refetch } = useQuery<StockMovement[]>({
    queryKey: ['movements', { type: selectedType !== 'ALL' ? selectedType : undefined }],
    queryFn: async () => {
      const url = selectedType !== 'ALL' ? `/movements?type=${selectedType}` : '/movements';
      return (await api.get(url)).data;
    },
  });

  const movementTypes = (Object.entries(movementLabels) as [MovementType, string][]).map(([type, label]) => ({ type, label, badgeColor: 'bg-neutral-100 text-neutral-800' }));

  if (isError) return <QueryError onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-neutral-900 tracking-tight">
            Журнал операцій
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            Повна простежуваність операцій: хто, коли, який товар і партію перемістив
          </p>
        </div>

        {/* Filter */}
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-neutral-400" />
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="px-3 py-2 bg-white rounded-md border border-neutral-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-neutral-500/20"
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
      <div className="bg-white rounded-md border border-neutral-200/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-neutral-50/75 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                <th className="py-3 px-4">Час та операція</th>
                <th className="py-3 px-4">Товар / партія</th>
                <th className="py-3 px-4">Маршрут комірок</th>
                <th className="py-3 px-4 text-right">Кількість</th>
                <th className="py-3 px-4">Користувач</th>
                <th className="py-3 px-4">Документ / Примітка</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-neutral-400">
                    Завантаження журналу...
                  </td>
                </tr>
              ) : movements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-neutral-400">
                    Записів у журналі не знайдено.
                  </td>
                </tr>
              ) : (
                movements.map((m) => {
                  const typeMeta = movementTypes.find((t) => t.type === m.type) || {
                    label: m.type,
                    badgeColor: 'bg-neutral-100 text-neutral-700',
                  };

                  return (
                    <tr key={m.id} className="hover:bg-neutral-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${typeMeta.badgeColor}`}
                        >
                          {typeMeta.label}
                        </span>
                        <p className="text-[11px] text-neutral-400 mt-1">
                          {new Date(m.createdAt).toLocaleString('uk-UA')}
                        </p>
                      </td>

                      <td className="py-3 px-4">
                        <p className="font-semibold text-neutral-900">{m.batch?.product?.name}</p>
                        <p className="font-mono text-xs text-neutral-700 mt-0.5">
                          {m.batch?.batchNumber}
                        </p>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-neutral-700">
                          <span>{m.sourceLoc ? m.sourceLoc.code : '— (Вхід)'}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />
                          <span>{m.targetLoc ? m.targetLoc.code : '— (Вихід)'}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-semibold text-neutral-900">
                        {Number(m.quantity)}{' '}
                        <span className="text-xs font-normal text-neutral-500">{unitLabel(m.batch?.product?.unit)}</span>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 text-xs text-neutral-700">
                          <User className="w-3.5 h-3.5 text-neutral-400" />
                          <span>{m.user?.fullName}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-xs text-neutral-500 min-w-[220px] max-w-sm">
                        {m.referenceDoc && (
                          <span className="font-mono font-semibold text-neutral-700 block">
                            {m.referenceDoc}
                          </span>
                        )}
                        <span className="block whitespace-normal break-words leading-relaxed" title={m.note || undefined}>{m.note || '—'}</span>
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
