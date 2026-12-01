import type { BatchStatus, MovementType, OrderStatus, Role, ZoneType, StockItem } from '../types/index.js';

export const roleLabels: Record<Role, string> = {
  ADMIN: 'Адміністратор', MANAGER: 'Менеджер', OPERATOR: 'Комірник', AUDITOR: 'Аудитор',
};
export const zoneLabels: Record<ZoneType, string> = {
  RECEIVING: 'Приймання', STORAGE: 'Зберігання', PICKING: 'Відбір', SHIPPING: 'Відвантаження', QUARANTINE: 'Карантин',
};
export const movementLabels: Record<MovementType, string> = {
  INBOUND_RECEIVE: 'Приймання', PUTAWAY: 'Розміщення', INTERNAL_TRANSFER: 'Переміщення',
  PICKING_RESERVATION: 'Резервування', PICKING_CONFIRM: 'Відбір', OUTBOUND_DISPATCH: 'Відвантаження',
  RESERVATION_RELEASE: 'Звільнення резерву', PICKING_RETURN: 'Повернення після відбору', CUSTOMER_RETURN: 'Повернення від клієнта',
  RETURN_QUALITY_RELEASE: 'Допуск після перевірки якості', RETURN_QUALITY_REJECT: 'Відхилення після перевірки якості',
  INVENTORY_ADJUSTMENT: 'Інвентаризація', WRITE_OFF: 'Списання',
};
export const batchLabels: Record<BatchStatus, string> = {
  ACTIVE: 'Активна', QUARANTINE: 'Карантин', EXPIRED: 'Прострочена', BLOCKED: 'Заблокована',
};
export const orderLabels: Record<OrderStatus, string> = {
  DRAFT: 'Чернетка', IN_PROGRESS: 'У роботі', COMPLETED: 'Завершено', CANCELLED: 'Скасовано',
};
export const formatQuantity = (value: string | number) => Number(value).toLocaleString('uk-UA', { maximumFractionDigits: 3 });
export const freeQuantity = (quantity: string | number, reserved: string | number) => Number((Number(quantity) - Number(reserved)).toFixed(3));
export const movableQuantity = (stock: Pick<StockItem, 'quantity' | 'reservedQuantity' | 'qualityHeldQuantity'>) =>
  Math.max(0, Number((Number(stock.quantity) - Number(stock.reservedQuantity) - Number(stock.qualityHeldQuantity || 0)).toFixed(3)));
export const unitLabel = (unit?: string) => ({ pcs: 'шт.', kg: 'кг', l: 'л', pack: 'уп.' }[unit || 'pcs'] || unit);
