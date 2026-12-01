import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { ClipboardCheck, Check, XCircle, ArrowRight, PackageMinus } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuthStore } from '../store/authStore.js';
import type { Location, QualityDecision, ReturnQualityItem } from '../types/index.js';
import { formatQuantity, freeQuantity, unitLabel, zoneLabels } from '../lib/warehouse.js';
import { Modal } from '../components/Modal.js';
import { QueryError } from '../components/QueryError.js';
import { ReturnWriteOffDialog } from '../components/ReturnWriteOffDialog.js';

const pendingQuantity = (item: ReturnQualityItem) => freeQuantity(item.quantity, Number(item.approvedQty) + Number(item.rejectedQty));
const writeOffQuantity = (item: ReturnQualityItem) => freeQuantity(item.rejectedQty, item.writtenOffQty);
const resultLabel = (item: ReturnQualityItem) => Number(item.writtenOffQty) === Number(item.quantity) ? 'Списано повністю' : pendingQuantity(item) > 0
  ? Number(item.approvedQty) + Number(item.rejectedQty) > 0 ? 'Частково перевірено' : 'Очікує перевірки'
  : Number(item.approvedQty) > 0 && Number(item.rejectedQty) > 0 ? 'Змішане рішення'
  : Number(item.approvedQty) > 0 ? 'Допущено' : 'Відхилено';

function QualityInspectionDialog({ item, onClose, onSuccess }: {
  item: ReturnQualityItem; onClose: () => void; onSuccess: (decision: QualityDecision) => void;
}) {
  const batch = item.allocation.batch;
  const canApprove = batch.status === 'ACTIVE' && new Date(batch.expiryDate).getTime() > Date.now();
  const [requestId] = useState(() => crypto.randomUUID());
  const [decision, setDecision] = useState<QualityDecision>(canApprove ? 'APPROVE' : 'REJECT');
  const [quantity, setQuantity] = useState(String(pendingQuantity(item)));
  const [targetLocationId, setTargetLocationId] = useState('');
  const [checks, setChecks] = useState({ identityMatched: false, packagingIntact: false, conditionAcceptable: false });
  const [note, setNote] = useState('');
  const locationsQuery = useQuery<Location[]>({
    queryKey: ['locations'], queryFn: async () => (await api.get('/locations')).data,
  });
  const targets = (locationsQuery.data || []).filter((location) => !location.isBlocked && ['STORAGE', 'PICKING'].includes(location.zone));
  const mutation = useMutation({
    mutationFn: () => api.post('/quality/returns/' + item.id + '/inspect', {
      requestId, decision, quantity: Number(quantity), checks, note,
      ...(decision === 'APPROVE' ? { targetLocationId } : {}),
    }),
    onSuccess: () => onSuccess(decision),
  });
  const submit = (event: FormEvent) => { event.preventDefault(); mutation.mutate(); };
  const validApproval = canApprove && Object.values(checks).every(Boolean) && targets.some((location) => location.id === targetLocationId);
  const canSubmit = Number(quantity) > 0 && Number(quantity) <= pendingQuantity(item) && note.trim().length >= 3 &&
    (decision === 'REJECT' || validApproval);
  const changeCheck = (key: keyof typeof checks, checked: boolean) => setChecks((previous) => ({ ...previous, [key]: checked }));

  return <Modal title="Перевірка якості повернення" onClose={() => { if (!mutation.isPending) onClose(); }}>
    <form onSubmit={submit} className="space-y-5">
      <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3 text-xs leading-relaxed">
        <p className="font-medium">{item.allocation.line.product.name}</p>
        <p className="mt-1 font-mono text-neutral-500">{item.allocation.line.order.documentNumber} · {batch.batchNumber}</p>
        <p className="mt-2">Карантин: <b>{item.location.code}</b> · До перевірки: <b>{formatQuantity(pendingQuantity(item))} {unitLabel(item.allocation.line.product.unit)}</b></p>
      </div>
      {mutation.isError && <div role="alert" className="error-message">{isAxiosError(mutation.error) ? mutation.error.response?.data?.error || 'Не вдалося зберегти рішення. Повторіть запит.' : 'Не вдалося зберегти рішення'}</div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label htmlFor="quality-decision" className="field-label">Рішення</label>
          <select id="quality-decision" disabled={mutation.isPending} value={decision} onChange={(event) => setDecision(event.target.value as QualityDecision)} className="field">
            <option value="APPROVE" disabled={!canApprove}>Допустити й перемістити</option><option value="REJECT">Відхилити</option>
          </select>
        </div>
        <div><label htmlFor="quality-quantity" className="field-label">Перевірена кількість, {unitLabel(item.allocation.line.product.unit)}</label>
          <input id="quality-quantity" type="number" required min="0.001" step="0.001" max={pendingQuantity(item)} disabled={mutation.isPending}
            value={quantity} onChange={(event) => setQuantity(event.target.value)} className="field" />
        </div>
      </div>
      {!canApprove && <p className="text-xs leading-relaxed text-neutral-600">Прострочену або неактивну партію можна лише відхилити. Перевірка не змінює статус усієї партії.</p>}
      <fieldset disabled={mutation.isPending} className="space-y-3 rounded-md border border-neutral-200 p-3">
        <legend className="px-1 text-xs font-medium">Результати огляду</legend>
        {([
          ['identityMatched', 'Товар і партія відповідають документу'],
          ['packagingIntact', 'Пакування ціле'],
          ['conditionAcceptable', 'Стан товару відповідає вимогам зберігання'],
        ] as const).map(([key, label]) => <label key={key} className="flex cursor-pointer items-start gap-2 text-xs leading-relaxed">
          <input type="checkbox" checked={checks[key]} onChange={(event) => changeCheck(key, event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-neutral-900" /><span>{label}</span>
        </label>)}
        <p className="text-[11px] text-neutral-500">Для допуску потрібно підтвердити всі три ознаки. Перевіряйте кількість, однорідну за станом.</p>
      </fieldset>
      {decision === 'APPROVE' && (locationsQuery.isError ? <QueryError onRetry={() => void locationsQuery.refetch()} />
        : locationsQuery.isPending ? <p className="text-xs text-neutral-500">Завантаження комірок…</p>
        : targets.length === 0 ? <div role="alert" className="error-message">Немає відкритої комірки зберігання або відбору. Створіть або розблокуйте цільову комірку.</div>
        : <div><label htmlFor="quality-target" className="field-label">Комірка для допущеного товару</label>
          <select id="quality-target" required value={targetLocationId} disabled={mutation.isPending} onChange={(event) => setTargetLocationId(event.target.value)} className="field">
            <option value="">Оберіть комірку</option>{targets.map((location) => <option key={location.id} value={location.id}>{location.code} · {zoneLabels[location.zone]}</option>)}
          </select>
        </div>)}
      <div><label htmlFor="quality-note" className="field-label">Висновок / виявлені невідповідності</label>
        <textarea id="quality-note" required minLength={3} maxLength={1000} rows={3} disabled={mutation.isPending}
          value={note} onChange={(event) => setNote(event.target.value)} className="field" />
      </div>
      <p className="text-xs leading-relaxed text-neutral-600">{decision === 'APPROVE'
        ? 'Підтверджуйте після огляду та фактичного переміщення цієї кількості в обрану комірку. Вона стане доступною для FEFO.'
        : 'Відхилена кількість залишиться в карантині й буде заблокована для відбору та звичайного переміщення. Фізичний залишок не списується.'}</p>
      <div className="flex flex-wrap justify-end gap-3 border-t border-neutral-200 pt-4">
        <button type="button" disabled={mutation.isPending} onClick={onClose} className="btn-secondary">Закрити</button>
        <button disabled={mutation.isPending || !canSubmit} className="btn-primary">{decision === 'APPROVE' ? <Check size={14} /> : <XCircle size={14} />}
          {mutation.isPending ? 'Збереження…' : decision === 'APPROVE' ? 'Допустити й перемістити' : 'Відхилити товар'}</button>
      </div>
    </form>
  </Modal>;
}

export function QualityPage() {
  const queryClient = useQueryClient();
  const role = useAuthStore((state) => state.user?.role);
  const canInspect = role === 'ADMIN' || role === 'MANAGER';
  const [filter, setFilter] = useState('PENDING');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [writeOffId, setWriteOffId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const query = useQuery<ReturnQualityItem[]>({ queryKey: ['quality-returns'], queryFn: async () => (await api.get('/quality/returns')).data });
  const returns = query.data || [];
  const selected = returns.find((item) => item.id === selectedId);
  const writeOffItem = returns.find((item) => item.id === writeOffId);
  const matches = (item: ReturnQualityItem, value: string) => value === 'ALL' || (value === 'PENDING' ? pendingQuantity(item) > 0
    : value === 'APPROVED' ? Number(item.approvedQty) > 0
    : value === 'WRITE_OFF' ? writeOffQuantity(item) > 0
    : value === 'WRITTEN_OFF' ? Number(item.writtenOffQty) > 0 : Number(item.rejectedQty) > 0);
  const visible = returns.filter((item) => matches(item, filter));
  const refreshData = () => {
    ['quality-returns', 'stock', 'locations', 'movements', 'outbound-orders', 'batches'].forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));
  };
  const refresh = (decision: QualityDecision) => {
    refreshData();
    setSelectedId(null);
    if (decision === 'REJECT') setFilter('WRITE_OFF');
    setNotice(decision === 'APPROVE' ? 'Товар допущено й переміщено в доступні залишки. Рішення записано до журналу.'
      : 'Товар відхилено. Він залишається в карантині, рішення записано до журналу.');
  };

  return <div className="space-y-6">
    <div><h1 className="page-title">Контроль якості повернень</h1><p className="page-description">Огляд товарів у карантині, допуск, списання відхилених залишків та історія операцій.</p></div>
    <div className="flex flex-wrap gap-2" aria-label="Фільтр перевірок">
      {[['PENDING', 'До перевірки'], ['WRITE_OFF', 'До списання'], ['APPROVED', 'Є допущені'], ['REJECTED', 'Є відхилені'], ['WRITTEN_OFF', 'Є списані'], ['ALL', 'Усі']].map(([value, label]) =>
        <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)} className={filter === value ? 'btn-primary' : 'btn-secondary'}>{label} <span className="opacity-70">{returns.filter((item) => matches(item, value)).length}</span></button>)}
    </div>
    {!canInspect && <p className="text-xs text-neutral-500">Рішення якості та списання підтверджує менеджер чи адміністратор.</p>}
    {notice && <div role="status" className="panel flex items-start gap-2 p-4 text-sm"><Check size={17} className="shrink-0" />{notice}</div>}
    {query.isError ? <QueryError onRetry={() => void query.refetch()} /> : query.isPending ? <div className="panel p-10 text-center text-sm text-neutral-500">Завантаження повернень…</div>
      : visible.length === 0 ? <div className="panel p-10 text-center text-sm leading-relaxed text-neutral-500">Повернень за цим фільтром немає. Повернення в карантинні комірки з’являються тут після приймання.</div>
      : <div className="space-y-4">{visible.map((item) => <section key={item.id} className="panel overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-200 p-5">
          <div><div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-semibold">{item.allocation.line.product.name}</h2><span className="badge">{resultLabel(item)}</span></div>
            <p className="mt-2 font-mono text-[11px] text-neutral-500">{item.allocation.line.order.documentNumber} · {item.allocation.batch.batchNumber}</p>
            <p className="mt-1 text-[11px] text-neutral-500">Повернення {new Date(item.createdAt).toLocaleString('uk-UA')} · {item.user.fullName}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canInspect && pendingQuantity(item) > 0 && <button disabled={item.location.isBlocked} onClick={() => { setNotice(''); setSelectedId(item.id); }} className="btn-secondary"><ClipboardCheck size={14} />Перевірити</button>}
            {canInspect && writeOffQuantity(item) > 0 && <button disabled={item.location.isBlocked} onClick={() => { setNotice(''); setWriteOffId(item.id); }} className="btn-secondary"><PackageMinus size={14} />Списати</button>}
          </div>
        </div>
        <div className="grid gap-4 px-5 py-4 text-xs sm:grid-cols-3 xl:grid-cols-5">
          <div><p className="text-neutral-500">Прийнято в карантин</p><p className="mt-1.5 font-medium">{item.location.code}{item.location.isBlocked ? ' · Заблокована' : ''}</p></div>
          <div><p className="text-neutral-500">До перевірки</p><p className="mt-1.5 font-medium">{formatQuantity(pendingQuantity(item))} {unitLabel(item.allocation.line.product.unit)}</p></div>
          <div><p className="text-neutral-500">Допущено</p><p className="mt-1.5 font-medium">{formatQuantity(item.approvedQty)} {unitLabel(item.allocation.line.product.unit)}</p></div>
          <div><p className="text-neutral-500">Відхилено в карантині</p><p className="mt-1.5 font-medium">{formatQuantity(writeOffQuantity(item))} {unitLabel(item.allocation.line.product.unit)}</p></div>
          <div><p className="text-neutral-500">Списано</p><p className="mt-1.5 font-medium">{formatQuantity(item.writtenOffQty)} {unitLabel(item.allocation.line.product.unit)}</p></div>
        </div>
        <p className="px-5 pb-4 text-xs text-neutral-500">Причина повернення: {item.reason} · Придатний до {new Date(item.allocation.batch.expiryDate).toLocaleDateString('uk-UA')}</p>
        {item.qualityInspections.length > 0 && <details className="border-t border-neutral-200 px-5 py-3 text-xs">
          <summary className="cursor-pointer font-medium">Історія перевірок ({item.qualityInspections.length})</summary>
          <ul className="mt-3 space-y-3">{item.qualityInspections.map((inspection) => <li key={inspection.id} className="rounded border border-neutral-200 p-3 leading-relaxed">
            <p className="flex flex-wrap items-center gap-2 font-medium">{inspection.decision === 'APPROVE' ? 'Допущено' : 'Відхилено'} · {formatQuantity(inspection.quantity)} {unitLabel(item.allocation.line.product.unit)}
              {inspection.targetLocation && <><ArrowRight size={12} />{inspection.targetLocation.code}</>}</p>
            <p className="mt-1 text-neutral-600">{inspection.note}</p>
            <p className="mt-2 text-[11px] text-neutral-500">Партія: {inspection.identityMatched ? 'відповідає' : 'не підтверджено'} · Пакування: {inspection.packagingIntact ? 'ціле' : 'не підтверджено'} · Стан: {inspection.conditionAcceptable ? 'відповідає' : 'не підтверджено'}</p>
            <p className="mt-1 text-[11px] text-neutral-500">{new Date(inspection.createdAt).toLocaleString('uk-UA')} · {inspection.inspector.fullName}</p>
          </li>)}</ul>
        </details>}
        {item.writeOffs.length > 0 && <details className="border-t border-neutral-200 px-5 py-3 text-xs">
          <summary className="cursor-pointer font-medium">Історія списань ({item.writeOffs.length})</summary>
          <ul className="mt-3 space-y-3">{item.writeOffs.map((entry) => <li key={entry.id} className="rounded border border-neutral-200 p-3 leading-relaxed">
            <p className="font-medium">Списано {formatQuantity(entry.quantity)} {unitLabel(item.allocation.line.product.unit)} · {item.location.code}</p>
            <p className="mt-1 text-neutral-600">{entry.reason}</p>
            <p className="mt-2 text-[11px] text-neutral-500">{new Date(entry.createdAt).toLocaleString('uk-UA')} · {entry.user.fullName}</p>
          </li>)}</ul>
        </details>}
      </section>)}</div>}
    {selected && <QualityInspectionDialog key={selected.id} item={selected} onClose={() => setSelectedId(null)} onSuccess={refresh} />}
    {writeOffItem && <ReturnWriteOffDialog key={writeOffItem.id} item={writeOffItem} onClose={() => setWriteOffId(null)} onSuccess={() => {
      refreshData(); setWriteOffId(null); setFilter('WRITTEN_OFF'); setNotice('Відхилений товар списано з карантину. Причину й кількість записано до журналу.');
    }} />}
  </div>;
}
