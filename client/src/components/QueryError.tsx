import { AlertCircle, RotateCcw } from 'lucide-react';

export function QueryError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 border border-neutral-300 bg-white p-4 text-sm">
      <AlertCircle size={18} aria-hidden="true" />
      <span className="flex-1">Не вдалося завантажити дані. Перевірте з’єднання із сервером.</span>
      <button type="button" onClick={onRetry} className="btn-secondary"><RotateCcw size={14} />Повторити</button>
    </div>
  );
}
