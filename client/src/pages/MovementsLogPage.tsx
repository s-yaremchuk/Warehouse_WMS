import React, { useState, type FormEvent } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { QueryError } from '../components/QueryError.js';
import { api } from '../api/client.js';
import { StockMovement, MovementType } from '../types/index.js';
import { movementLabels, unitLabel } from '../lib/warehouse.js';
import {
  ArrowRight,
  User,
  Filter,
  Search,
} from 'lucide-react';

type MovementPage = { items: StockMovement[]; nextCursor: string | null };
const noPhysicalChange: MovementType[] = ['PICKING_RESERVATION', 'RESERVATION_RELEASE', 'OUTBOUND_DISPATCH', 'RETURN_QUALITY_REJECT'];

function boundary(date: string, nextDay = false) {
  if (!date) return undefined;
  const value = new Date(date + 'T00:00:00');
  if (nextDay) value.setDate(value.getDate() + 1);
  return value.toISOString();
}

export const MovementsLogPage: React.FC = () => {
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [searchParams, setSearchParams] = useSearchParams();
  const batchId = searchParams.get('batchId') || undefined;
  const initial = { search: searchParams.get('search') || '', from: '', to: '' };
  const [draft, setDraft] = useState(initial);
  const [filters, setFilters] = useState(initial);
  const [filterError, setFilterError] = useState('');

  const { data, isLoading, isError, refetch, fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError } = useInfiniteQuery({
    queryKey: ['movements', 'pages', { type: selectedType, batchId, ...filters }],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<MovementPage> => {
      return (await api.get('/movements/page', { params: {
        type: selectedType === 'ALL' ? undefined : selectedType, batchId,
        search: filters.search || undefined, from: boundary(filters.from), to: boundary(filters.to, true),
        limit: 50, cursor: pageParam || undefined,
      } })).data;
    },
    getNextPageParam: (page) => page.nextCursor || undefined,
  });
  const movements = data?.pages.flatMap((page) => page.items) || [];
  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const from = String(fields.get('from') || ''), to = String(fields.get('to') || '');
    if (from && to && from > to) { setFilterError('Дата «До» не може передувати даті «Від».'); return; }
    setFilterError(''); setFilters({ search: draft.search.trim(), from, to });
  };
  const reset = (form: HTMLFormElement | null) => { form?.reset(); const empty = { search: '', from: '', to: '' }; setDraft(empty); setFilters(empty); setSelectedType('ALL'); setFilterError(''); setSearchParams({}); };

  const movementTypes = (Object.entries(movementLabels) as [MovementType, string][]).map(([type, label]) => ({ type, label, badgeColor: 'bg-neutral-100 text-neutral-800' }));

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
            aria-label="Тип операції"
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

      <form onSubmit={apply} className="panel grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_170px_170px_auto]">
        <div><label htmlFor="movement-search" className="field-label">Пошук в усій історії</label><input id="movement-search" className="field" maxLength={200} value={draft.search} onChange={(event) => setDraft({ ...draft, search: event.target.value })} placeholder="Товар, SKU, партія, документ, причина, комірка…" /></div>
        <div><label htmlFor="movement-from" className="field-label">Від</label><input id="movement-from" name="from" className="field" type="date" defaultValue="" /></div>
        <div><label htmlFor="movement-to" className="field-label">До включно</label><input id="movement-to" name="to" className="field" type="date" defaultValue="" /></div>
        <div className="flex items-end gap-2"><button className="btn-primary"><Search size={14} />Знайти</button><button type="button" className="btn-secondary" onClick={(event) => reset(event.currentTarget.form)}>Скинути</button></div>
      </form>
      {batchId && <p className="text-xs text-neutral-500">Історія обраної партії. Натисніть «Скинути», щоб переглянути всі операції.</p>}
      {filterError && <div role="alert" className="error-message">{filterError}</div>}
      {isError && <QueryError onRetry={() => { if (isFetchNextPageError) void fetchNextPage(); else void refetch(); }} />}

      {/* Movements Table */}
      {(!isError || data) && <div className="bg-white rounded-md border border-neutral-200/80 overflow-hidden">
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
                          <span>{m.sourceLoc ? m.sourceLoc.code : '—'}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />
                          <span>{m.targetLoc ? m.targetLoc.code : '—'}</span>
                        </div>
                        {noPhysicalChange.includes(m.type) && <p className="mt-1 max-w-40 text-[10px] text-neutral-500">Без зміни фізичного залишку</p>}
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 px-4 py-3">
          <span role="status" className="text-xs text-neutral-500">Завантажено записів: {movements.length}{hasNextPage ? ' · Є давніші операції' : ''}</span>
          {hasNextPage && <button className="btn-secondary" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>{isFetchingNextPage ? 'Завантаження…' : 'Завантажити ще'}</button>}
        </div>
      </div>}
    </div>
  );
};
