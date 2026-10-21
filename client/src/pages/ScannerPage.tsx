import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client.js';
import { Location, StockItem } from '../types/index.js';
import {
  ScanBarcode,
  CheckCircle,
  AlertCircle,
  Zap,
} from 'lucide-react';

export const ScannerPage: React.FC = () => {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [scannedInput, setScannedInput] = useState('');
  const [sourceLoc, setSourceLoc] = useState<Location | null>(null);
  const [selectedStock, setSelectedStock] = useState<StockItem | null>(null);
  const [targetLoc, setTargetLoc] = useState<Location | null>(null);
  const [transferQty, setTransferQty] = useState('1');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Queries
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ['locations'],
    queryFn: async () => (await api.get('/locations')).data,
  });

  const { data: allStock = [] } = useQuery<StockItem[]>({
    queryKey: ['stock'],
    queryFn: async () => (await api.get('/stock')).data,
  });

  // Transfer Mutation
  const transferMutation = useMutation({
    mutationFn: async (payload: any) => (await api.post('/stock/transfer', payload)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['movements'] });
      setMessage({ type: 'success', text: 'Успішно переміщено та зафіксовано в журналі!' });
      resetScanner();
    },
    onError: (err: any) => {
      setMessage({
        type: 'error',
        text: err.response?.data?.error || 'Помилка виконання операції',
      });
    },
  });

  // Auto focus barcode input
  useEffect(() => {
    inputRef.current?.focus();
  }, [step]);

  const resetScanner = () => {
    setStep(1);
    setSourceLoc(null);
    setSelectedStock(null);
    setTargetLoc(null);
    setTransferQty('1');
    setScannedInput('');
  };

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const barcode = scannedInput.trim();
    if (!barcode) return;
    setMessage(null);

    if (step === 1) {
      // Step 1: Finding source location by barcode or code
      const foundLoc = locations.find(
        (l) => l.barcode.toLowerCase() === barcode.toLowerCase() || l.code.toLowerCase() === barcode.toLowerCase()
      );
      if (foundLoc) {
        setSourceLoc(foundLoc);
        setStep(2);
        setScannedInput('');
      } else {
        setMessage({ type: 'error', text: `Комірку "${barcode}" не знайдено` });
      }
    } else if (step === 3) {
      // Step 3: Finding target location by barcode
      const foundLoc = locations.find(
        (l) => l.barcode.toLowerCase() === barcode.toLowerCase() || l.code.toLowerCase() === barcode.toLowerCase()
      );
      if (foundLoc) {
        if (sourceLoc && foundLoc.id === sourceLoc.id) {
          setMessage({ type: 'error', text: 'Цільова комірка не може співпадати з вихідною' });
          return;
        }
        setTargetLoc(foundLoc);
        setScannedInput('');
      } else {
        setMessage({ type: 'error', text: `Комірку "${barcode}" не знайдено` });
      }
    }
  };

  // Available stock in current source location
  const stockInSource = sourceLoc
    ? allStock.filter((s) => s.locationId === sourceLoc.id)
    : [];

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="text-center">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-500/30 mb-3">
          <ScanBarcode className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Швидкий сканер комірника
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Підтримка USB 2D-сканерів та мобільного вводу штрихкодів
        </p>
      </div>

      {/* Workflow Progress Steps */}
      <div className="grid grid-cols-3 gap-2">
        <div
          className={`p-3 rounded-xl border text-center transition-all ${
            step === 1
              ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/20'
              : sourceLoc
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-white text-slate-400 border-slate-200'
          }`}
        >
          <p className="text-[10px] font-bold uppercase tracking-wider">Крок 1</p>
          <p className="text-xs font-semibold mt-0.5 truncate">
            {sourceLoc ? sourceLoc.code : 'Звідки (Комірка)'}
          </p>
        </div>

        <div
          className={`p-3 rounded-xl border text-center transition-all ${
            step === 2
              ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/20'
              : selectedStock
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-white text-slate-400 border-slate-200'
          }`}
        >
          <p className="text-[10px] font-bold uppercase tracking-wider">Крок 2</p>
          <p className="text-xs font-semibold mt-0.5 truncate">
            {selectedStock ? selectedStock.batch?.batchNumber : 'Товар / Партія'}
          </p>
        </div>

        <div
          className={`p-3 rounded-xl border text-center transition-all ${
            step === 3
              ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/20'
              : targetLoc
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-white text-slate-400 border-slate-200'
          }`}
        >
          <p className="text-[10px] font-bold uppercase tracking-wider">Крок 3</p>
          <p className="text-xs font-semibold mt-0.5 truncate">
            {targetLoc ? targetLoc.code : 'Куди (Комірка)'}
          </p>
        </div>
      </div>

      {/* Notification */}
      {message && (
        <div
          className={`p-4 rounded-2xl flex items-center gap-3 text-sm font-medium ${
            message.type === 'success'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border border-rose-200 text-rose-800'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle className="w-5 h-5 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* Main Interactive Scanner Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
        {(step === 1 || step === 3) && (
          <form onSubmit={handleScanSubmit} className="space-y-3">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
              {step === 1 ? 'Скануйте штрихкод ВИХІДНОЇ комірки' : 'Скануйте штрихкод ЦІЛЬОВОЇ комірки'}
            </label>
            <div className="relative">
              <input
                ref={inputRef}
                type="text"
                autoFocus
                value={scannedInput}
                onChange={(e) => setScannedInput(e.target.value)}
                placeholder="Піднесіть сканер або введіть LOC-..."
                className="w-full pl-4 pr-24 py-3.5 text-base font-mono rounded-xl border-2 border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/20"
              />
              <button
                type="submit"
                className="absolute right-2 top-2 bottom-2 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors"
              >
                Ввести
              </button>
            </div>

            {/* Quick Helper buttons */}
            <div className="pt-2">
              <p className="text-[11px] font-semibold text-slate-400 mb-2">Швидкий вибір тестових комірок:</p>
              <div className="flex flex-wrap gap-1.5">
                {locations.slice(0, 6).map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      if (step === 1) {
                        setSourceLoc(l);
                        setStep(2);
                      } else {
                        setTargetLoc(l);
                      }
                    }}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-mono font-medium text-slate-700"
                  >
                    {l.code} ({l.zone})
                  </button>
                ))}
              </div>
            </div>
          </form>
        )}

        {/* Step 2: Choose batch in source location */}
        {step === 2 && sourceLoc && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b pb-2">
              <span className="text-xs font-bold text-slate-700 uppercase">
                Партії в комірці {sourceLoc.code}:
              </span>
              <button
                onClick={() => setStep(1)}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Змінити комірку
              </button>
            </div>

            {stockInSource.length === 0 ? (
              <div className="p-4 bg-amber-50 text-amber-800 text-xs rounded-xl">
                У цій комірці немає товару. Будь ласка, оберіть іншу комірку.
              </div>
            ) : (
              <div className="space-y-2">
                {stockInSource.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => {
                      setSelectedStock(item);
                      setTransferQty(String(Number(item.quantity) - Number(item.reservedQuantity)));
                      setStep(3);
                    }}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                      selectedStock?.id === item.id
                        ? 'border-blue-600 bg-blue-50/50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-slate-900 text-sm">
                        {item.batch?.product?.name}
                      </p>
                      <span className="font-mono text-xs font-bold text-blue-700 bg-blue-100/60 px-2 py-0.5 rounded">
                        {item.batch?.batchNumber}
                      </span>
                    </div>
                    <div className="flex items-center justify-between mt-2 text-xs text-slate-500">
                      <span>
                        Придатний до: {new Date(item.batch?.expiryDate).toLocaleDateString('uk-UA')}
                      </span>
                      <span className="font-semibold text-slate-900">
                        Доступно: {Number(item.quantity) - Number(item.reservedQuantity)} од.
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Ready to execute confirmation */}
        {sourceLoc && selectedStock && targetLoc && (
          <div className="pt-4 border-t space-y-4">
            <div className="p-4 bg-slate-50 rounded-xl space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Товар:</span>
                <span className="font-bold text-slate-900">{selectedStock.batch?.product?.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Партія:</span>
                <span className="font-mono font-bold text-blue-700">{selectedStock.batch?.batchNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Маршрут:</span>
                <span className="font-bold text-slate-900">
                  {sourceLoc.code} → {targetLoc.code}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Кількість одиниць
              </label>
              <input
                type="number"
                step="any"
                min="0.001"
                max={Number(selectedStock.quantity) - Number(selectedStock.reservedQuantity)}
                value={transferQty}
                onChange={(e) => setTransferQty(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={resetScanner}
                className="flex-1 py-3 px-4 border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold rounded-xl text-sm"
              >
                Скинути
              </button>
              <button
                type="button"
                disabled={transferMutation.isPending}
                onClick={() => {
                  transferMutation.mutate({
                    batchId: selectedStock.batchId,
                    sourceLocationId: sourceLoc.id,
                    targetLocationId: targetLoc.id,
                    quantity: Number(transferQty),
                  });
                }}
                className="flex-1 py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-sm shadow-md shadow-blue-600/20 flex items-center justify-center gap-2"
              >
                <Zap className="w-4 h-4" />
                <span>{transferMutation.isPending ? 'Запис...' : 'Виконати переміщення'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
