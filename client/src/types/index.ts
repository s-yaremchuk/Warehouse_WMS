export type Role = 'ADMIN' | 'MANAGER' | 'OPERATOR' | 'AUDITOR';

export type BatchStatus = 'ACTIVE' | 'QUARANTINE' | 'EXPIRED' | 'BLOCKED';

export type ZoneType = 'RECEIVING' | 'STORAGE' | 'PICKING' | 'SHIPPING' | 'QUARANTINE';

export type MovementType =
  | 'INBOUND_RECEIVE'
  | 'PUTAWAY'
  | 'INTERNAL_TRANSFER'
  | 'PICKING_RESERVATION'
  | 'RESERVATION_RELEASE'
  | 'PICKING_CONFIRM'
  | 'PICKING_RETURN'
  | 'OUTBOUND_DISPATCH'
  | 'CUSTOMER_RETURN'
  | 'RETURN_QUALITY_RELEASE'
  | 'RETURN_QUALITY_REJECT'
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
  qualityHeldQuantity?: string | number;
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

export interface ReplenishmentItem {
  id: string;
  sku: string;
  name: string;
  unit: string;
  minStock: number;
  availableQty: string | number;
  shortageQty: string | number;
  incomingQty: string | number;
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
  allocations: OutboundAllocation[];
}

export interface OutboundAllocation {
  id: string;
  lineId: string;
  batchId: string;
  batch: Batch;
  locationId: string;
  location: Location;
  allocatedQty: string | number;
  pickedQty: string | number;
  releasedQty: string | number;
  returnedQty: string | number;
  returns: OutboundReturn[];
}

export interface OutboundReturn {
  id: string;
  allocationId: string;
  locationId: string;
  location: Location;
  quantity: string | number;
  reason: string;
  user: User;
  createdAt: string;
  qualityRequired: boolean;
  approvedQty: string | number;
  rejectedQty: string | number;
  writtenOffQty: string | number;
  qualityInspections: ReturnQualityInspection[];
  writeOffs: ReturnWriteOff[];
}

export interface ReturnWriteOff {
  id: string;
  returnId: string;
  quantity: string | number;
  reason: string;
  user: User;
  createdAt: string;
}

export type QualityDecision = 'APPROVE' | 'REJECT';

export interface ReturnQualityInspection {
  id: string;
  returnId: string;
  decision: QualityDecision;
  quantity: string | number;
  targetLocation?: Location;
  identityMatched: boolean;
  packagingIntact: boolean;
  conditionAcceptable: boolean;
  note: string;
  inspector: User;
  createdAt: string;
}

export interface ReturnQualityItem extends OutboundReturn {
  allocation: {
    id: string;
    batch: Batch;
    line: {
      product: Product;
      order: { id: string; documentNumber: string; status: OrderStatus };
    };
  };
}

export interface OutboundOrder {
  id: string;
  documentNumber: string;
  status: OrderStatus;
  note?: string;
  createdAt: string;
  completedAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  cancelledBy?: User;
  lines: OutboundLine[];
}
