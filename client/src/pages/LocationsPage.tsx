import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { QueryError } from '../components/QueryError.js';
import { useAuthStore } from '../store/authStore.js';
import { zoneLabels } from '../lib/warehouse.js';
import { api } from '../api/client.js';
import { Location, ZoneType } from '../types/index.js';
import {
  MapPin,
  Lock,
  Unlock,
  Barcode,
  Plus,
  AlertCircle,
  X,
} from 'lucide-react';

export const LocationsPage: React.FC = () => {
  const role = useAuthStore((state) => state.user?.role);
  const canManage = role === 'ADMIN' || role === 'MANAGER';
  const canCreate = role === 'ADMIN';
  const queryClient = useQueryClient();
  const [selectedZone, setSelectedZone] = useState<string>('ALL');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // New location form
  const [newCode, setNewCode] = useState('');
  const [newZone, setNewZone] = useState<ZoneType>('STORAGE');
  const [newBarcode, setNewBarcode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Queries
  const { data: locations = [], isLoading, isError, refetch } = useQuery<Location[]>({
    queryKey: ['locations'],
    queryFn: async () => (await api.get('/locations')).data,
  });

  // Toggle Block Mutation
  const toggleBlockMutation = useMutation({
    mutationFn: async (id: string) => (await api.patch(`/locations/${id}/toggle-block`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['locations'] });
      queryClient.invalidateQueries({ queryKey: ['stock'] });
    },
    onError: (err: any) => setErrorMsg(err.response?.data?.error || 'Не вдалося змінити блокування'),
  });

  // Create Location Mutation
  const createLocMutation = useMutation({
    mutationFn: async (payload: any) => (await api.post('/locations', payload)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['locations'] });
      setShowCreateModal(false);
      setNewCode('');
      setNewBarcode('');
    },
    onError: (err: any) => setErrorMsg(err.response?.data?.error || 'Помилка створення комірки'),
  });

  const zones: ZoneType[] = ['RECEIVING', 'STORAGE', 'PICKING', 'SHIPPING', 'QUARANTINE'];

  const filteredLocations = selectedZone === 'ALL'
    ? locations
    : locations.filter((l) => l.zone === selectedZone);

  const handleCreateLocation = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    createLocMutation.mutate({
      code: newCode,
      zone: newZone,
      barcode: newBarcode || `LOC-${newCode}`,
    });
  };

  if (isError) return <QueryError onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-neutral-900 tracking-tight">
            Комірки складу
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            Адресна сітка, зони зберігання та контроль блокування комірок
          </p>
        </div>

        <button
          disabled={!canCreate}
          onClick={() => {
            setShowCreateModal(true);
            setErrorMsg('');
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-neutral-600 hover:bg-neutral-700 text-white font-semibold rounded-md text-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Створити комірку</span>
        </button>
      </div>

      {errorMsg && !showCreateModal && <div role="alert" className="error-message">{errorMsg}</div>}

      {/* Zone Filter tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setSelectedZone('ALL')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
            selectedZone === 'ALL'
              ? 'bg-neutral-600 text-white '
              : 'bg-white text-neutral-600 border border-neutral-200 hover:bg-neutral-50'
          }`}
        >
          Всі зони ({locations.length})
        </button>
        {zones.map((z) => {
          const count = locations.filter((l) => l.zone === z).length;
          return (
            <button
              key={zoneLabels[z]}
              onClick={() => setSelectedZone(z)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                selectedZone === z
                  ? 'bg-neutral-600 text-white '
                  : 'bg-white text-neutral-600 border border-neutral-200 hover:bg-neutral-50'
              }`}
            >
              {zoneLabels[z]} ({count})
            </button>
          );
        })}
      </div>

      {/* Locations Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {isLoading ? (
          <div className="col-span-full py-12 text-center text-neutral-400">
            Завантаження топології...
          </div>
        ) : filteredLocations.length === 0 ? (
          <div className="col-span-full py-12 text-center text-neutral-400">
            У цій зоні немає комірок.
          </div>
        ) : (
          filteredLocations.map((loc) => {
            const totalItems = loc.stockItems?.reduce(
              (sum, s) => sum + Number(s.quantity),
              0
            ) || 0;
            const hasStock = totalItems > 0;

            return (
              <div
                key={loc.id}
                className={`bg-white rounded-md border p-5 transition-colors  ${
                  loc.isBlocked
                    ? 'border-neutral-200 bg-neutral-50/20'
                    : hasStock
                    ? 'border-neutral-200 '
                    : 'border-neutral-200'
                }`}
              >
                <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-8 h-8 rounded-md flex items-center justify-center ${
                        loc.isBlocked
                          ? 'bg-neutral-100 text-neutral-700'
                          : 'bg-neutral-50 text-neutral-700 font-semibold'
                      }`}
                    >
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-mono font-semibold text-neutral-900">{loc.code}</h3>
                      <span className="text-[10px] uppercase font-semibold text-neutral-400">
                        {zoneLabels[loc.zone]}
                      </span>
                    </div>
                  </div>

                  <button
                    disabled={!canManage || toggleBlockMutation.isPending}
                    onClick={() => toggleBlockMutation.mutate(loc.id)}
                    title={loc.isBlocked ? 'Розблокувати' : 'Заблокувати комірку'}
                    className={`p-1.5 rounded-md border text-xs transition-colors ${
                      loc.isBlocked
                        ? 'bg-neutral-100 text-neutral-700 border-neutral-300'
                        : 'bg-neutral-50 text-neutral-500 border-neutral-200 hover:text-neutral-800'
                    }`}
                  >
                    {loc.isBlocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                  </button>
                </div>

                <div className="pt-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-neutral-500">
                    <span className="flex items-center gap-1 font-mono">
                      <Barcode className="w-3.5 h-3.5 text-neutral-400" /> {loc.barcode}
                    </span>
                    <span className="font-semibold text-neutral-800">
                      {loc.stockItems?.length || 0} партій
                    </span>
                  </div>

                  {/* Batches stored here */}
                  {loc.stockItems && loc.stockItems.length > 0 ? (
                    <div className="pt-2 border-t border-dashed border-neutral-100 space-y-1">
                      <p className="text-[10px] font-semibold text-neutral-400 uppercase">
                        Партії в комірці:
                      </p>
                      {loc.stockItems.map((si) => (
                        <div key={si.id} className="flex justify-between text-[11px]">
                          <span className="truncate max-w-[170px] text-neutral-700">
                            {si.batch?.product?.name}
                          </span>
                          <span className="font-mono font-semibold text-neutral-700">
                            {si.batch?.batchNumber} ({Number(si.quantity)})
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-dashed border-neutral-100 text-[11px] text-neutral-400 italic">
                      Комірка порожня
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal: Create Location */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-neutral-900/50 z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-label="Складська операція" className="bg-white rounded-md max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 border border-neutral-200">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <h3 className="font-semibold text-neutral-900">Нова комірка адресного зберігання</h3>
              <button onClick={() => setShowCreateModal(false)} className="text-neutral-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mt-4 p-3 bg-neutral-50 text-neutral-700 text-xs rounded-md flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleCreateLocation} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Код комірки (наприклад: B-01-03)
                </label>
                <input
                  type="text"
                  required
                  placeholder="B-01-03"
                  value={newCode}
                  onChange={(e) => {
                    setNewCode(e.target.value);
                    if (!newBarcode) setNewBarcode(`LOC-${e.target.value}`);
                  }}
                  className="w-full px-3 py-2 rounded-md border border-neutral-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-neutral-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Складська зона
                </label>
                <select
                  value={newZone}
                  onChange={(e) => setNewZone(e.target.value as ZoneType)}
                  className="w-full px-3 py-2 rounded-md border border-neutral-200 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-500/20"
                >
                  {zones.map((z) => (
                    <option key={zoneLabels[z]} value={zoneLabels[z]}>
                      {zoneLabels[z]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Штрихкод комірки
                </label>
                <input
                  type="text"
                  required
                  value={newBarcode}
                  onChange={(e) => setNewBarcode(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-neutral-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-neutral-500/20"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 py-2.5 px-4 border rounded-md text-sm font-semibold"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={createLocMutation.isPending}
                  className="flex-1 py-2.5 px-4 bg-neutral-600 hover:bg-neutral-700 text-white rounded-md text-sm font-semibold"
                >
                  {createLocMutation.isPending ? 'Створення...' : 'Зберегти'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
