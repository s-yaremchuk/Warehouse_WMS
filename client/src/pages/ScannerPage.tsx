import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { QueryError } from '../components/QueryError.js';
import { useAuthStore } from '../store/authStore.js';
import { zoneLabels, movableQuantity, unitLabel } from '../lib/warehouse.js';
import { api } from '../api/client.js';
import { Location, StockItem } from '../types/index.js';
import {
  ScanBarcode,
  CheckCircle,
  AlertCircle,
  Zap,
} from 'lucide-react';

export const ScannerPage: React.FC = () => {
  const role = useAuthStore((state) => state.user?.role);
  const canManage = role === 'ADMIN' || role === 'MANAGER';
  const canOperate = canManage || role === 'OPERATOR';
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
  const { data: locations = [], isError, refetch } = useQuery<Location[]>({
    queryKey: ['locations'],
    queryFn: async () => (await api.get('/locations')).data,
  });

  const { data: allStock = [], isError: stockError, refetch: refetchStock } = useQuery<StockItem[]>({
    queryKey: ['stock'],
    queryFn: async () => (await api.get('/stock')).data,
  });

  // Transfer Mutation
  const transferMutation = useMutation({
    mutationFn: async (payload: any) => (await api.post('/stock/transfer', payload)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['movements'] });
      queryClient.invalidateQueries({ queryKey: ['locations'] });
      queryClient.invalidateQueries({ queryKey: ['batches'] });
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
        if (foundLoc.isBlocked) { setMessage({ type: 'error', text: 'Комірка заблокована' }); return; }
        setSourceLoc(foundLoc);
        setStep(2);
        setScannedInput('');
      } else {
        setMessage({ type: 'error', text: `Комірку "${barcode}" не знайдено` });
      }
    } else if (step === 2) {
      const value = barcode.toLowerCase();
      const matches = stockInSource.filter((item) => [item.batch.batchNumber, item.batch.product?.sku, item.batch.product?.barcode]
        .some((code) => code?.toLowerCase() === value));
      if (matches.length === 1) {
        setSelectedStock(matches[0]);
        setTransferQty(String(movableQuantity(matches[0])));
        setStep(3);
        setScannedInput('');
      } else {
        setMessage({ type: 'error', text: matches.length > 1
          ? 'У комірці є кілька партій цього товару. Скануйте номер партії або оберіть її нижче.'
          : `Товар або партію «${barcode}» із вільним залишком у цій комірці не знайдено` });
      }
    } else if (step === 3) {
      // Step 3: Finding target location by barcode
      const foundLoc = locations.find(
        (l) => l.barcode.toLowerCase() === barcode.toLowerCase() || l.code.toLowerCase() === barcode.toLowerCase()
      );
      if (foundLoc) {
        if (foundLoc.isBlocked) { setMessage({ type: 'error', text: 'Комірка заблокована' }); return; }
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
    ? allStock.filter((s) => s.locationId === sourceLoc.id && movableQuantity(s) > 0)
    : [];

  if (isError || stockError) return <QueryError onRetry={() => { void refetch(); void refetchStock(); }} />;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="text-center">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-md bg-neutral-600 text-white mb-3">
          <ScanBarcode className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-semibold text-neutral-900 tracking-tight">
          Швидкий сканер комірника
        </h1>
        <p className="text-sm text-neutral-500 mt-1">
          Підтримка USB 2D-сканерів та мобільного вводу штрихкодів
        </p>
      </div>

      {/* Workflow Progress Steps */}
      <div className="grid grid-cols-3 gap-2">
        <div
          className={`p-3 rounded-md border text-center transition-colors ${
            step === 1
              ? 'bg-neutral-600 text-white border-neutral-600  '
              : sourceLoc
              ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
              : 'bg-white text-neutral-400 border-neutral-200'
          }`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider">Крок 1</p>
          <p className="text-xs font-semibold mt-0.5 truncate">
            {sourceLoc ? sourceLoc.code : 'Звідки (Комірка)'}
          </p>
        </div>

        <div
          className={`p-3 rounded-md border text-center transition-colors ${
            step === 2
              ? 'bg-neutral-600 text-white border-neutral-600  '
              : selectedStock
              ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
              : 'bg-white text-neutral-400 border-neutral-200'
          }`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider">Крок 2</p>
          <p className="text-xs font-semibold mt-0.5 truncate">
            {selectedStock ? selectedStock.batch?.batchNumber : 'Товар / Партія'}
          </p>
        </div>

        <div
          className={`p-3 rounded-md border text-center transition-colors ${
            step === 3
              ? 'bg-neutral-600 text-white border-neutral-600  '
              : targetLoc
              ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
              : 'bg-white text-neutral-400 border-neutral-200'
          }`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider">Крок 3</p>
          <p className="text-xs font-semibold mt-0.5 truncate">
            {targetLoc ? targetLoc.code : 'Куди (Комірка)'}
          </p>
        </div>
      </div>

      {/* Notification */}
      {message && (
        <div
          role="status"
          className={`p-4 rounded-md flex items-center gap-3 text-sm font-medium ${
            message.type === 'success'
              ? 'bg-neutral-50 border border-neutral-200 text-neutral-800'
              : 'bg-neutral-50 border border-neutral-200 text-neutral-800'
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
      <div className="bg-white rounded-md border border-neutral-200 p-6 space-y-5">
        {step > 1 && <div className="flex flex-wrap justify-between gap-3 text-xs">
          <button type="button" className="text-neutral-600 underline underline-offset-4" disabled={transferMutation.isPending} onClick={() => { resetScanner(); setMessage(null); }}>Почати спочатку</button>
          {step === 3 && <button type="button" className="text-neutral-600 underline underline-offset-4" disabled={transferMutation.isPending} onClick={() => { setSelectedStock(null); setTargetLoc(null); setScannedInput(''); setMessage(null); setStep(2); }}>Змінити партію</button>}
        </div>}
        {(
          <form onSubmit={handleScanSubmit} className="space-y-3">
            <label htmlFor="scanner-code" className="block text-xs font-semibold text-neutral-700 uppercase tracking-wider">
              {step === 1 ? 'Скануйте штрихкод ВИХІДНОЇ комірки' : step === 2 ? 'Скануйте товар, SKU або номер партії' : 'Скануйте штрихкод ЦІЛЬОВОЇ комірки'}
            </label>
            <div className="relative">
              <input
                ref={inputRef}
                id="scanner-code"
                type="text"
                autoFocus
                value={scannedInput}
                onChange={(e) => setScannedInput(e.target.value)}
                placeholder={step === 2 ? 'Штрихкод товару, SKU або LOT-...' : 'Піднесіть сканер або введіть LOC-...'}
                className="w-full pl-4 pr-24 py-3.5 text-base font-mono rounded-md border-2 border-neutral-500 focus:outline-none focus:ring-4 focus:ring-neutral-500/20"
              />
              <button
                type="submit"
                className="absolute right-2 top-2 bottom-2 px-4 bg-neutral-600 hover:bg-neutral-700 text-white rounded-md text-xs font-semibold transition-colors"
              >
                Ввести
              </button>
            </div>

            {/* Quick Helper buttons */}
            {step !== 2 && <div className="pt-2">
              <p className="text-[11px] font-semibold text-neutral-400 mb-2">Швидкий вибір тестових комірок:</p>
              <div className="flex flex-wrap gap-1.5">
                {locations.filter((l) => !l.isBlocked && (step === 1 || l.id !== sourceLoc?.id)).slice(0, 6).map((l) => (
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
                    className="px-2.5 py-1 bg-neutral-100 hover:bg-neutral-200 rounded-md text-xs font-mono font-medium text-neutral-700"
                  >
                    {l.code} ({zoneLabels[l.zone]})
                  </button>
                ))}
              </div>
            </div>}
          </form>
        )}

        {/* Step 2: Choose batch in source location */}
        {step === 2 && sourceLoc && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b pb-2">
              <span className="text-xs font-semibold text-neutral-700 uppercase">
                Партії в комірці {sourceLoc.code}:
              </span>
              <button
                onClick={() => setStep(1)}
                className="text-xs font-semibold text-neutral-600 hover:underline"
              >
                Змінити комірку
              </button>
            </div>

            {stockInSource.length === 0 ? (
              <div className="p-4 bg-neutral-50 text-neutral-800 text-xs rounded-md">
                У цій комірці немає вільного товару для переміщення. Резерви та повернення на контролі якості недоступні.
              </div>
            ) : (
              <div className="space-y-2">
                {stockInSource.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => {
                      setSelectedStock(item);
                      setScannedInput('');
                      setTransferQty(String(movableQuantity(item)));
                      setStep(3);
                    }}
                    className={`w-full text-left p-3.5 rounded-md border cursor-pointer transition-colors ${
                      selectedStock?.id === item.id
                        ? 'border-neutral-600 bg-neutral-50/50'
                        : 'border-neutral-200 hover:border-neutral-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-neutral-900 text-sm">
                        {item.batch?.product?.name}
                      </p>
                      <span className="font-mono text-xs font-semibold text-neutral-700 bg-neutral-100/60 px-2 py-0.5 rounded">
                        {item.batch?.batchNumber}
                      </span>
                    </div>
                    <div className="flex items-center justify-between mt-2 text-xs text-neutral-500">
                      <span>
                        Придатний до: {new Date(item.batch?.expiryDate).toLocaleDateString('uk-UA')}
                      </span>
                      <span className="font-semibold text-neutral-900">
                        До переміщення: {movableQuantity(item)} {unitLabel(item.batch.product?.unit)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Ready to execute confirmation */}
        {sourceLoc && selectedStock && targetLoc && (
          <div className="pt-4 border-t space-y-4">
            <div className="p-4 bg-neutral-50 rounded-md space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-neutral-500">Товар:</span>
                <span className="font-semibold text-neutral-900">{selectedStock.batch?.product?.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Партія:</span>
                <span className="font-mono font-semibold text-neutral-700">{selectedStock.batch?.batchNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Маршрут:</span>
                <span className="font-semibold text-neutral-900">
                  {sourceLoc.code} → {targetLoc.code}
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="scanner-quantity" className="block text-xs font-semibold text-neutral-700 mb-1">
                Кількість ({unitLabel(selectedStock.batch.product?.unit)})
              </label>
              <input
                id="scanner-quantity"
                type="number"
                step="0.001"
                min="0.001"
                max={movableQuantity(selectedStock)}
                value={transferQty}
                onChange={(e) => setTransferQty(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-md border border-neutral-200 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-500/20"
              />
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={resetScanner}
                className="flex-1 py-3 px-4 border border-neutral-200 hover:bg-neutral-50 text-neutral-700 font-semibold rounded-md text-sm"
              >
                Скинути
              </button>
              <button
                type="button"
                disabled={!canOperate || transferMutation.isPending || !Number.isFinite(Number(transferQty)) || Number(transferQty) <= 0 || Number(transferQty) > movableQuantity(selectedStock)}
                onClick={() => {
                  transferMutation.mutate({
                    batchId: selectedStock.batchId,
                    sourceLocationId: sourceLoc.id,
                    targetLocationId: targetLoc.id,
                    quantity: Number(transferQty),
                  });
                }}
                className="flex-1 py-3 px-4 bg-neutral-600 hover:bg-neutral-700 text-white font-semibold rounded-md text-sm flex items-center justify-center gap-2"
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
