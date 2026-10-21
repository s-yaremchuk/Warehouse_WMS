export type Role = 'ADMIN' | 'MANAGER' | 'OPERATOR' | 'AUDITOR';

export type BatchStatus = 'ACTIVE' | 'QUARANTINE' | 'EXPIRED' | 'BLOCKED';

export type ZoneType = 'RECEIVING' | 'STORAGE' | 'PICKING' | 'SHIPPING' | 'QUARANTINE';

export type MovementType =
  | 'INBOUND_RECEIVE'
  | 'PUTAWAY'
  | 'INTERNAL_TRANSFER'
  | 'PICKING_RESERVATION'
  | 'PICKING_CONFIRM'
  | 'OUTBOUND_DISPATCH'
  | 'INVENTORY_ADJUSTMENT'
  | 'WRITE_OFF';

export type OrderStatus = 'DRAFT' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

export interface Category {
  id: string;
  name: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactInfo?: string;
}

export interface Product {
  id: string;
  sku: string;
  barcode?: string;
  name: string;
  description?: string;
  unit: string;
  minStock: number;
  categoryId?: string;
  category?: Category;
  batches?: Batch[];
}

export interface Batch {
  id: string;
  productId: string;
  product?: Product;
  batchNumber: string;
  manufactureDate?: string;
  expiryDate: string;
  supplierId?: string;
  supplier?: Supplier;
  certificateUrl?: string;
  status: BatchStatus;
  stockItems?: StockItem[];
}

export interface Location {
  id: string;
  code: string;
  zone: ZoneType;
  aisle?: string;
  rack?: string;
  shelf?: string;
  bin?: string;
  barcode: string;
  maxWeightKg?: number;
  isBlocked: boolean;
  stockItems?: StockItem[];
}

export interface StockItem {
  id: string;
  batchId: string;
  batch: Batch;
  locationId: string;
  location: Location;
  quantity: string | number;
  reservedQuantity: string | number;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  type: MovementType;
  batchId: string;
  batch: Batch;
  sourceLocId?: string;
  sourceLoc?: Location;
  targetLocId?: string;
  targetLoc?: Location;
  quantity: string | number;
  userId: string;
  user: User;
  referenceDoc?: string;
  note?: string;
  createdAt: string;
}

export interface InboundLine {
  id: string;
  orderId: string;
  productId: string;
  product: Product;
  batchId?: string;
  batch?: Batch;
  expectedQty: string | number;
  receivedQty: string | number;
}

export interface InboundOrder {
  id: string;
  documentNumber: string;
  status: OrderStatus;
  note?: string;
  createdAt: string;
  completedAt?: string;
  lines: InboundLine[];
}

export interface OutboundLine {
  id: string;
  orderId: string;
  productId: string;
  product: Product;
  batchId?: string;
  batch?: Batch;
  requestedQty: string | number;
  pickedQty: string | number;
}

export interface OutboundOrder {
  id: string;
  documentNumber: string;
  status: OrderStatus;
  note?: string;
  createdAt: string;
  completedAt?: string;
  lines: OutboundLine[];
}
