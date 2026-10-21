import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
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
  const queryClient = useQueryClient();
  const [selectedZone, setSelectedZone] = useState<string>('ALL');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // New location form
  const [newCode, setNewCode] = useState('');
  const [newZone, setNewZone] = useState<ZoneType>('STORAGE');
  const [newBarcode, setNewBarcode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Queries
  const { data: locations = [], isLoading } = useQuery<Location[]>({
    queryKey: ['locations'],
    queryFn: async () => (await api.get('/locations')).data,
  });

  // Toggle Block Mutation
  const toggleBlockMutation = useMutation({
    mutationFn: async (id: string) => (await api.patch(`/locations/${id}/toggle-block`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['locations'] });
    },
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Топологія та комірки складу
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Адресна сітка, зони зберігання та контроль блокування комірок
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
          <span>Створити комірку</span>
        </button>
      </div>

      {/* Zone Filter tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setSelectedZone('ALL')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
            selectedZone === 'ALL'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Всі зони ({locations.length})
        </button>
        {zones.map((z) => {
          const count = locations.filter((l) => l.zone === z).length;
          return (
            <button
              key={z}
              onClick={() => setSelectedZone(z)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                selectedZone === z
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {z} ({count})
            </button>
          );
        })}
      </div>

      {/* Locations Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {isLoading ? (
          <div className="col-span-full py-12 text-center text-slate-400">
            Завантаження топології...
          </div>
        ) : filteredLocations.length === 0 ? (
          <div className="col-span-full py-12 text-center text-slate-400">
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
                className={`bg-white rounded-2xl border p-5 transition-all shadow-sm ${
                  loc.isBlocked
                    ? 'border-rose-200 bg-rose-50/20'
                    : hasStock
                    ? 'border-blue-200 shadow-blue-500/5'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                        loc.isBlocked
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-blue-50 text-blue-700 font-bold'
                      }`}
                    >
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-mono font-bold text-slate-900">{loc.code}</h3>
                      <span className="text-[10px] uppercase font-bold text-slate-400">
                        {loc.zone}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => toggleBlockMutation.mutate(loc.id)}
                    title={loc.isBlocked ? 'Розблокувати' : 'Заблокувати комірку'}
                    className={`p-1.5 rounded-lg border text-xs transition-colors ${
                      loc.isBlocked
                        ? 'bg-rose-100 text-rose-700 border-rose-300'
                        : 'bg-slate-50 text-slate-500 border-slate-200 hover:text-slate-800'
                    }`}
                  >
                    {loc.isBlocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                  </button>
                </div>

                <div className="pt-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="flex items-center gap-1 font-mono">
                      <Barcode className="w-3.5 h-3.5 text-slate-400" /> {loc.barcode}
                    </span>
                    <span className="font-semibold text-slate-800">
                      {totalItems} од.
                    </span>
                  </div>

                  {/* Batches stored here */}
                  {loc.stockItems && loc.stockItems.length > 0 ? (
                    <div className="pt-2 border-t border-dashed border-slate-100 space-y-1">
                      <p className="text-[10px] font-semibold text-slate-400 uppercase">
                        Партії в комірці:
                      </p>
                      {loc.stockItems.map((si) => (
                        <div key={si.id} className="flex justify-between text-[11px]">
                          <span className="truncate max-w-[170px] text-slate-700">
                            {si.batch?.product?.name}
                          </span>
                          <span className="font-mono font-semibold text-blue-700">
                            {si.batch?.batchNumber} ({Number(si.quantity)})
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-dashed border-slate-100 text-[11px] text-slate-400 italic">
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
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-100">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-900">Нова комірка адресного зберігання</h3>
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

            <form onSubmit={handleCreateLocation} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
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
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Складська зона
                </label>
                <select
                  value={newZone}
                  onChange={(e) => setNewZone(e.target.value as ZoneType)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  {zones.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Штрихкод комірки
                </label>
                <input
                  type="text"
                  required
                  value={newBarcode}
                  onChange={(e) => setNewBarcode(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/20"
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
                  disabled={createLocMutation.isPending}
                  className="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-md shadow-blue-600/20"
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
