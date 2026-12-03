import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, Clock3, AlertTriangle, Boxes, MapPin } from 'lucide-react';
import { api } from '../api/client.js';
import type { StockItem, Batch, StockMovement, Location, OutboundOrder, InboundOrder, ReplenishmentItem } from '../types/index.js';
import { movementLabels, formatQuantity, unitLabel } from '../lib/warehouse.js';
import { QueryError } from '../components/QueryError.js';

export function DashboardPage() {
  const stockQuery = useQuery<StockItem[]>({ queryKey: ['stock'], queryFn: async () => (await api.get('/stock')).data });
  const batchQuery = useQuery<Batch[]>({ queryKey: ['batches'], queryFn: async () => (await api.get('/batches')).data });
  const locationQuery = useQuery<Location[]>({ queryKey: ['locations'], queryFn: async () => (await api.get('/locations')).data });
  const movementQuery = useQuery<StockMovement[]>({ queryKey: ['movements', { limit: 5 }], queryFn: async () => (await api.get('/movements?limit=5')).data });
  const outboundQuery = useQuery<OutboundOrder[]>({ queryKey: ['outbound-orders'], queryFn: async () => (await api.get('/outbound')).data });
  const inboundQuery = useQuery<InboundOrder[]>({ queryKey: ['inbound-orders'], queryFn: async () => (await api.get('/inbound')).data });
  const replenishmentQuery = useQuery<ReplenishmentItem[]>({ queryKey: ['stock', 'replenishment'], queryFn: async () => (await api.get('/stock/replenishment')).data });
  const queries = [stockQuery, batchQuery, locationQuery, movementQuery, outboundQuery, inboundQuery, replenishmentQuery];
  const loading = queries.some((q) => q.isPending);
  const stock = stockQuery.data || [];
  const batches = batchQuery.data || [];
  const locations = locationQuery.data || [];
  const now = Date.now();
  const stockedBatches = batches.filter((batch) => batch.stockItems?.some((item) => Number(item.quantity) > 0));
  const expired = stockedBatches.filter((batch) => new Date(batch.expiryDate).getTime() <= now || batch.status === 'EXPIRED');
  const expiring = stockedBatches.filter((batch) => {
    const time = new Date(batch.expiryDate).getTime();
    return batch.status === 'ACTIVE' && time > now && time <= now + 30 * 86400000;
  });
  const attention = [...new Map([...expired, ...expiring].map((batch) => [batch.id, batch])).values()]
    .sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime());
  const skuCount = new Set(stock.filter((item) => Number(item.quantity) > 0).map((item) => item.batch.productId)).size;
  const occupied = new Set(stock.filter((item) => Number(item.quantity) > 0).map((item) => item.locationId)).size;
  const openInbound = (inboundQuery.data || []).filter((order) => ['DRAFT', 'IN_PROGRESS'].includes(order.status)).length;
  const openOutbound = (outboundQuery.data || []).filter((order) => ['DRAFT', 'IN_PROGRESS'].includes(order.status)).length;
  const stats = [
    { label: 'Товарів на складі', value: skuCount, detail: 'Унікальних артикулів / SKU', icon: Boxes },
    { label: 'Зайнято комірок', value: occupied + ' / ' + locations.length, detail: locations.length ? Math.round(occupied / locations.length * 100) + '% адрес із залишками' : 'Комірки ще не створені', icon: MapPin },
    { label: 'Очікують приймання', value: openInbound, detail: 'Незавершених накладних', icon: ArrowDownToLine },
    { label: 'До відвантаження', value: openOutbound, detail: 'Незавершених замовлень', icon: ArrowUpFromLine },
  ];
  if (queries.some((q) => q.isError)) return <div className="space-y-5"><h1 className="page-title">Огляд складу</h1><QueryError onRetry={() => { queries.forEach((q) => void q.refetch()); }} /></div>;

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="page-title">Огляд складу</h1><p className="page-description">Запаси, поточні операції та партії, що потребують уваги.</p></div>
        <Link to="/inbound" className="btn-secondary"><ArrowDownToLine size={15} />Перейти до приймання</Link>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, detail, icon: Icon }) => (
          <div key={label} className="panel p-5">
            <div className="flex items-center justify-between gap-2"><p className="text-xs text-neutral-500">{label}</p><Icon size={16} strokeWidth={1.5} className="text-neutral-400" /></div>
            <p className="mt-5 text-3xl font-semibold tracking-tight">{loading ? '…' : value}</p>
            <p className="mt-2 text-[11px] text-neutral-500">{detail}</p>
          </div>
        ))}
      </div>
      <section className="panel overflow-hidden" aria-labelledby="replenishment-title">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-200 p-5">
          <div><h2 id="replenishment-title" className="text-sm font-semibold">Нижче мінімального запасу <span className="ml-1 text-neutral-500">{loading ? '…' : (replenishmentQuery.data || []).length}</span></h2>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-neutral-500">Доступний до відбору товар без резервів, карантину, прострочених партій і заблокованих комірок. Очікуване приймання ще не включено до доступного залишку.</p></div>
          <Link to="/inbound" className="flex items-center gap-1 text-xs font-medium">Надходження<ArrowRight size={14} /></Link>
        </div>
        <div className="overflow-x-auto"><table className="w-full text-left text-xs">
          <thead className="border-b border-neutral-200 text-[10px] uppercase tracking-wider text-neutral-500"><tr><th className="px-5 py-3">Товар</th><th className="px-4 py-3 text-right">Доступно</th><th className="px-4 py-3 text-right">Мінімум</th><th className="px-4 py-3 text-right">До мінімуму</th><th className="px-5 py-3 text-right">Очікується</th></tr></thead>
          <tbody className="divide-y divide-neutral-100">{loading ? <tr><td colSpan={5} className="p-7 text-neutral-500">Завантаження…</td></tr> : !(replenishmentQuery.data?.length) ? <tr><td colSpan={5} className="p-7 text-neutral-500">Товари із заданим мінімальним запасом забезпечені.</td></tr> : replenishmentQuery.data.map((product) => <tr key={product.id} className="hover:bg-neutral-50">
            <td className="px-5 py-3"><Link className="font-medium underline-offset-4 hover:underline" to={'/inventory?search=' + encodeURIComponent(product.sku)}>{product.name}</Link><p className="mt-1 font-mono text-[10px] text-neutral-500">{product.sku} · {unitLabel(product.unit)}</p></td>
            <td className="px-4 py-3 text-right">{formatQuantity(product.availableQty)}</td><td className="px-4 py-3 text-right">{formatQuantity(product.minStock)}</td><td className="px-4 py-3 text-right font-semibold">{formatQuantity(product.shortageQty)}</td><td className="px-5 py-3 text-right text-neutral-500">{formatQuantity(product.incomingQty)}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 p-5">
            <div><h2 className="text-sm font-semibold">Терміни придатності</h2><p className="mt-1 text-xs text-neutral-500">Партії із залишком · найближчі 30 днів і прострочені</p></div>
            <Link to="/inventory" className="flex items-center gap-1 text-xs font-medium">Усі партії<ArrowRight size={14} /></Link>
          </div>
          <div className="flex gap-5 border-b border-neutral-200 bg-neutral-50 px-5 py-3 text-xs">
            <span className="flex items-center gap-1.5"><AlertTriangle size={13} />Прострочені: <b>{loading ? '…' : expired.length}</b></span>
            <span>Спливають до 30 днів: <b>{loading ? '…' : expiring.length}</b></span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 text-[10px] uppercase tracking-wider text-neutral-500"><tr><th className="px-5 py-3 font-medium">Товар / партія</th><th className="px-4 py-3 font-medium">Придатний до</th><th className="px-4 py-3 text-right font-medium">Залишок</th><th className="px-5 py-3 font-medium">Стан</th></tr></thead>
              <tbody className="divide-y divide-neutral-100">
                {loading ? <tr><td colSpan={4} className="p-10 text-center text-neutral-500">Завантаження даних…</td></tr> :
                  attention.length === 0 ? <tr><td colSpan={4} className="p-10 text-center text-neutral-500">Партій із критичним терміном немає.</td></tr> :
                  attention.map((batch) => {
                    const days = Math.ceil((new Date(batch.expiryDate).getTime() - now) / 86400000);
                    const isExpired = new Date(batch.expiryDate).getTime() <= now || batch.status === 'EXPIRED';
                    return <tr key={batch.id} className="hover:bg-neutral-50">
                      <td className="px-5 py-4"><p className="font-medium">{batch.product?.name}</p><p className="mt-1 font-mono text-[10px] text-neutral-500">{batch.batchNumber}</p></td>
                      <td className="whitespace-nowrap px-4 py-4">{new Date(batch.expiryDate).toLocaleDateString('uk-UA')}</td>
                      <td className="px-4 py-4 text-right font-medium">{formatQuantity((batch.stockItems || []).reduce((sum, item) => sum + Number(item.quantity), 0))} <span className="font-normal text-neutral-500">{unitLabel(batch.product?.unit)}</span></td>
                      <td className="px-5 py-4"><span className={isExpired ? 'badge border-neutral-600 bg-neutral-100 text-neutral-900' : 'badge'}>{isExpired && <AlertTriangle size={12} />}{isExpired ? 'Прострочено' : days + ' дн.'}</span></td>
                    </tr>;
                  })}
              </tbody>
            </table>
          </div>
          <p className="border-t border-neutral-200 px-5 py-3 text-[11px] leading-relaxed text-neutral-500">FEFO резервує активні непрострочені партії з найближчим терміном. Прострочені партії потребують перевірки та списання.</p>
        </section>
        <section className="panel">
          <div className="flex items-center justify-between border-b border-neutral-200 p-5"><h2 className="text-sm font-semibold">Останні операції</h2><Clock3 size={15} className="text-neutral-400" /></div>
          <div className="divide-y divide-neutral-100 px-5">
            {loading ? <p className="py-8 text-xs text-neutral-500">Завантаження…</p> : !(movementQuery.data?.length) ? <p className="py-8 text-xs text-neutral-500">Операцій ще не зафіксовано.</p> :
              movementQuery.data.map((movement) => (
                <div key={movement.id} className="py-4">
                  <div className="flex items-center justify-between gap-3"><p className="text-xs font-medium">{movementLabels[movement.type]}</p><time className="whitespace-nowrap text-[10px] text-neutral-500">{new Date(movement.createdAt).toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit' })} · {new Date(movement.createdAt).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}</time></div>
                  <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">{movement.batch?.product?.name} · {formatQuantity(movement.quantity)} {unitLabel(movement.batch?.product?.unit)}</p>
                  <p className="mt-1 text-[10px] text-neutral-500">{movement.user?.fullName}</p>
                </div>
              ))}
          </div>
          <Link to="/movements" className="flex items-center justify-between border-t border-neutral-200 px-5 py-3.5 text-xs font-medium">Відкрити журнал<ArrowRight size={14} /></Link>
        </section>
      </div>
    </div>
  );
}
