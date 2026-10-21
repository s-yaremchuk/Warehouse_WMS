# WMS Warehouse

Веб-система (SPA) для управління складськими запасами та обліку товарних партій.
Партійний облік (Batch/Lot Tracking), адресне зберігання, стратегії FEFO/FIFO,
простежуваність кожної операції від приймання до відвантаження.

---

## Стек технологій

```
Frontend:  React 18 · TypeScript · Vite · Tailwind CSS · Shadcn UI
           TanStack Query · TanStack Table · Zustand · React Router
Backend:   Node.js · Express.js · TypeScript · Zod
ORM / DB:  Prisma · PostgreSQL 16
Auth:      JWT (access + refresh) · bcrypt · RBAC (4 ролі)
DevOps:    Docker Compose (Postgres + PgAdmin)
```

---

## Архітектура

```
┌──────────────────────────────────────────────────────┐
│                    React SPA (Vite)                   │
│  Dashboard · Inbound · Inventory · Picking · Scanner  │
└──────────────────────┬───────────────────────────────┘
                       │ REST / JSON
┌──────────────────────▼───────────────────────────────┐
│              Express API  (Node.js / TS)              │
│   Routes → Middleware (JWT/RBAC/Zod) → Services       │
└──────────────────────┬───────────────────────────────┘
                       │ Prisma Client
┌──────────────────────▼───────────────────────────────┐
│                   PostgreSQL 16                       │
│  ACID transactions · Row-level locking · Indexes      │
└──────────────────────────────────────────────────────┘
```

---

## Модель бази даних

### ER-діаграма (ключові зв'язки)

```mermaid
erDiagram
    User ||--o{ StockMovement : "performs"
    Supplier ||--o{ Batch : "supplies"
    Category ||--o{ Product : "classifies"
    Product  ||--o{ Batch : "has batches"
    Batch    ||--o{ StockItem : "stored as"
    Location ||--o{ StockItem : "contains"
    Batch    ||--o{ StockMovement : "tracked in"
    Location ||--o{ StockMovement : "source"
    Location ||--o{ StockMovement : "target"
    InboundOrder  ||--o{ InboundLine : "has lines"
    Product  ||--o{ InboundLine : "received as"
    Batch    ||--o{ InboundLine : "creates"
    OutboundOrder ||--o{ OutboundLine : "has lines"
    Product  ||--o{ OutboundLine : "shipped as"
    Batch    ||--o{ OutboundLine : "picked from"
```

### Prisma Schema

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

// ─── Enums ────────────────────────────────────────────

enum Role {
  ADMIN
  MANAGER
  OPERATOR
  AUDITOR
}

enum BatchStatus {
  ACTIVE
  QUARANTINE
  EXPIRED
  BLOCKED
}

enum ZoneType {
  RECEIVING
  STORAGE
  PICKING
  SHIPPING
  QUARANTINE
}

enum MovementType {
  INBOUND_RECEIVE
  PUTAWAY
  INTERNAL_TRANSFER
  PICKING_RESERVATION
  PICKING_CONFIRM
  OUTBOUND_DISPATCH
  INVENTORY_ADJUSTMENT
  WRITE_OFF
}

enum OrderStatus {
  DRAFT
  IN_PROGRESS
  COMPLETED
  CANCELLED
}

// ─── Users ────────────────────────────────────────────

model User {
  id           String          @id @default(uuid())
  email        String          @unique
  passwordHash String
  fullName     String
  role         Role            @default(OPERATOR)
  isActive     Boolean         @default(true)
  createdAt    DateTime        @default(now())
  updatedAt    DateTime        @updatedAt
  movements    StockMovement[]
}

// ─── Product catalog ──────────────────────────────────

model Category {
  id       String    @id @default(uuid())
  name     String    @unique
  products Product[]
}

model Supplier {
  id        String   @id @default(uuid())
  name      String   @unique
  contactInfo String?
  batches   Batch[]
  createdAt DateTime @default(now())
}

model Product {
  id          String         @id @default(uuid())
  sku         String         @unique
  barcode     String?        @unique
  name        String
  description String?
  unit        String         @default("pcs")
  minStock    Int            @default(0)
  categoryId  String?
  category    Category?      @relation(fields: [categoryId], references: [id])
  batches     Batch[]
  inboundLines  InboundLine[]
  outboundLines OutboundLine[]
  createdAt   DateTime       @default(now())
  updatedAt   DateTime       @updatedAt
}

// ─── Batch / Lot tracking ─────────────────────────────

model Batch {
  id              String         @id @default(uuid())
  productId       String
  product         Product        @relation(fields: [productId], references: [id])
  batchNumber     String
  manufactureDate DateTime?
  expiryDate      DateTime
  supplierId      String?
  supplier        Supplier?      @relation(fields: [supplierId], references: [id])
  certificateUrl  String?
  status          BatchStatus    @default(ACTIVE)
  createdAt       DateTime       @default(now())
  stockItems      StockItem[]
  movements       StockMovement[]
  inboundLines    InboundLine[]
  outboundLines   OutboundLine[]

  @@unique([productId, batchNumber])
  @@index([expiryDate])
  @@index([status])
}

// ─── Warehouse topology ───────────────────────────────

model Location {
  id             String          @id @default(uuid())
  code           String          @unique
  zone           ZoneType        @default(STORAGE)
  aisle          String?
  rack           String?
  shelf          String?
  bin            String?
  barcode        String          @unique
  maxWeightKg    Decimal?
  isBlocked      Boolean         @default(false)
  stockItems     StockItem[]
  movementsFrom  StockMovement[] @relation("SourceLocation")
  movementsTo    StockMovement[] @relation("TargetLocation")
}

// ─── Stock on hand ────────────────────────────────────

model StockItem {
  id               String   @id @default(uuid())
  batchId          String
  batch            Batch    @relation(fields: [batchId], references: [id])
  locationId       String
  location         Location @relation(fields: [locationId], references: [id])
  quantity         Decimal  @default(0)
  reservedQuantity Decimal  @default(0)
  updatedAt        DateTime @updatedAt

  @@unique([batchId, locationId])
  @@index([locationId])
}

// ─── Inbound documents ────────────────────────────────

model InboundOrder {
  id           String      @id @default(uuid())
  documentNumber String    @unique
  status       OrderStatus @default(DRAFT)
  note         String?
  createdAt    DateTime    @default(now())
  completedAt  DateTime?
  lines        InboundLine[]
}

model InboundLine {
  id             String       @id @default(uuid())
  orderId        String
  order          InboundOrder @relation(fields: [orderId], references: [id])
  productId      String
  product        Product      @relation(fields: [productId], references: [id])
  batchId        String?
  batch          Batch?       @relation(fields: [batchId], references: [id])
  expectedQty    Decimal
  receivedQty    Decimal      @default(0)
}

// ─── Outbound documents ───────────────────────────────

model OutboundOrder {
  id             String       @id @default(uuid())
  documentNumber String       @unique
  status         OrderStatus  @default(DRAFT)
  note           String?
  createdAt      DateTime     @default(now())
  completedAt    DateTime?
  lines          OutboundLine[]
}

model OutboundLine {
  id          String        @id @default(uuid())
  orderId     String
  order       OutboundOrder @relation(fields: [orderId], references: [id])
  productId   String
  product     Product       @relation(fields: [productId], references: [id])
  batchId     String?
  batch       Batch?        @relation(fields: [batchId], references: [id])
  requestedQty Decimal
  pickedQty    Decimal      @default(0)
}

// ─── Audit log (immutable) ────────────────────────────

model StockMovement {
  id           String       @id @default(uuid())
  type         MovementType
  batchId      String
  batch        Batch        @relation(fields: [batchId], references: [id])
  sourceLocId  String?
  sourceLoc    Location?    @relation("SourceLocation", fields: [sourceLocId], references: [id])
  targetLocId  String?
  targetLoc    Location?    @relation("TargetLocation", fields: [targetLocId], references: [id])
  quantity     Decimal
  userId       String
  user         User         @relation(fields: [userId], references: [id])
  referenceDoc String?
  note         String?
  createdAt    DateTime     @default(now())

  @@index([batchId])
  @@index([createdAt])
  @@index([userId])
}
```

> **Чому `Decimal` замість `Float`?**
> Floating-point арифметика дає похибки (`0.1 + 0.2 ≠ 0.3`). Для обліку кількостей
> та фінансових розрахунків Prisma `Decimal` маппиться на PostgreSQL `NUMERIC` —
> точна арифметика без втрат.

---

## Ключові бізнес-правила

### Стратегії відбору

| Стратегія | Логіка | Коли використовувати |
|-----------|--------|----------------------|
| **FEFO** | `ORDER BY batch.expiryDate ASC` | Товари з терміном придатності (їжа, ліки, хімія) |
| **FIFO** | `ORDER BY batch.createdAt ASC` | Товари без терміну (електроніка, комплектуючі) |

Доступний залишок для відбору: `quantity - reservedQuantity > 0`, тільки партії зі статусом `ACTIVE`.

### Статуси партій

```
ACTIVE ──→ QUARANTINE ──→ ACTIVE (після перевірки)
  │              │
  │              └──→ BLOCKED (відкликання / брак)
  │
  └──→ EXPIRED (автоматично за cron або при перевірці expiryDate)
```

### Приймання товару (Inbound flow)

1. Менеджер створює `InboundOrder` (документ надходження) зі списком позицій.
2. Комірник сканує SKU, вводить номер партії та термін придатності.
3. Сервер у **одній транзакції**: створює `Batch` (якщо новий) → створює `StockItem` у зоні `RECEIVING` → пише `StockMovement`.
4. Комірник виконує розміщення (Putaway): сканує штрихкод комірки → `INTERNAL_TRANSFER` із `RECEIVING` → цільова комірка.

### Комплектація (Picking flow)

1. Менеджер створює `OutboundOrder`.
2. API алокує партії за FEFO: `SELECT ... WHERE status = 'ACTIVE' ORDER BY expiryDate ASC ... FOR UPDATE`.
3. `reservedQuantity` збільшується атомарно (row-level lock захищає від race condition).
4. Формується маршрутний лист для комірника — відсортований за зонами/рядами.
5. Комірник підтверджує кожну позицію скануванням комірки + партії.

---

## Структура проєкту

```
WMS_warehouse/
├── docker-compose.yml
├── .env.example
├── README.md
│
├── server/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── seed.ts
│   │   └── migrations/
│   ├── src/
│   │   ├── index.ts                  # Entry point
│   │   ├── config/                   # env parsing, constants
│   │   ├── middlewares/
│   │   │   ├── auth.middleware.ts     # JWT verification
│   │   │   ├── rbac.middleware.ts     # Role-based access
│   │   │   ├── validate.middleware.ts # Zod schema validation
│   │   │   └── error.middleware.ts    # Global error handler
│   │   ├── routes/
│   │   │   ├── auth.routes.ts
│   │   │   ├── products.routes.ts
│   │   │   ├── batches.routes.ts
│   │   │   ├── locations.routes.ts
│   │   │   ├── stock.routes.ts
│   │   │   ├── inbound.routes.ts
│   │   │   ├── outbound.routes.ts
│   │   │   └── movements.routes.ts
│   │   ├── services/                 # Business logic (transactions)
│   │   ├── schemas/                  # Zod request/response schemas
│   │   └── utils/
│   ├── package.json
│   └── tsconfig.json
│
└── client/
    ├── src/
    │   ├── main.tsx
    │   ├── App.tsx
    │   ├── api/                      # Axios instance + React Query hooks
    │   ├── components/               # Shadcn UI, tables, barcode scanner
    │   ├── hooks/                    # useBarcodeScanner, useAuth, useDebounce
    │   ├── layouts/                  # Shell with sidebar navigation
    │   ├── pages/
    │   │   ├── LoginPage.tsx
    │   │   ├── DashboardPage.tsx
    │   │   ├── InboundPage.tsx
    │   │   ├── InventoryPage.tsx
    │   │   ├── LocationsPage.tsx
    │   │   ├── PickingPage.tsx
    │   │   ├── ScannerPage.tsx
    │   │   └── MovementsLogPage.tsx
    │   ├── store/                    # Zustand (auth state, scan session)
    │   └── types/
    ├── package.json
    ├── tailwind.config.js
    └── vite.config.ts
```

---

## API Endpoints

### Auth
| Method | Endpoint | Description | Access |
|--------|----------|-------------|--------|
| POST | `/api/auth/login` | Login → JWT tokens | Public |
| POST | `/api/auth/refresh` | Refresh access token | Authenticated |

### Products
| Method | Endpoint | Description | Access |
|--------|----------|-------------|--------|
| GET | `/api/products` | List with search, pagination, category filter | All |
| GET | `/api/products/:id` | Get by ID with batches & stock | All |
| POST | `/api/products` | Create product | Manager, Admin |
| PATCH | `/api/products/:id` | Update product | Manager, Admin |

### Batches
| Method | Endpoint | Description | Access |
|--------|----------|-------------|--------|
| GET | `/api/batches` | List with expiry/status filters | All |
| PATCH | `/api/batches/:id/status` | Change batch status | Manager, Admin |

### Locations
| Method | Endpoint | Description | Access |
|--------|----------|-------------|--------|
| GET | `/api/locations` | List with zone filter & occupancy info | All |
| POST | `/api/locations` | Create / bulk-generate locations | Admin |
| PATCH | `/api/locations/:id` | Block/unblock | Manager, Admin |

### Stock Operations
| Method | Endpoint | Description | Access |
|--------|----------|-------------|--------|
| GET | `/api/stock` | Current stock grouped by product → batch → location | All |
| POST | `/api/stock/transfer` | Move stock between locations (transactional) | Operator, Manager |
| POST | `/api/stock/adjust` | Inventory adjustment (+/−) with reason | Manager, Admin |

### Inbound
| Method | Endpoint | Description | Access |
|--------|----------|-------------|--------|
| POST | `/api/inbound` | Create inbound order | Manager |
| POST | `/api/inbound/:id/receive` | Receive a line (creates batch + stock) | Operator, Manager |
| PATCH | `/api/inbound/:id/complete` | Complete inbound order | Manager |

### Outbound / Picking
| Method | Endpoint | Description | Access |
|--------|----------|-------------|--------|
| POST | `/api/outbound` | Create outbound order | Manager |
| POST | `/api/outbound/:id/allocate` | FEFO allocation (reserve stock) | Manager |
| POST | `/api/outbound/:id/pick` | Confirm pick for a line | Operator |
| PATCH | `/api/outbound/:id/dispatch` | Complete & dispatch | Manager |

### Audit
| Method | Endpoint | Description | Access |
|--------|----------|-------------|--------|
| GET | `/api/movements` | Movement log with date/batch/user filters | All |

---

## Quickstart

### Вимоги

- Node.js 18+
- Docker та Docker Compose

### 1. Запуск PostgreSQL та PgAdmin

```bash
docker compose up -d
```

Перевірити готовність БД:

```bash
docker compose ps
# postgres повинен мати статус "healthy"
```

PgAdmin буде доступний на `http://localhost:5050` (login: `admin@wms.local` / `admin`).

### 2. Backend

```bash
cd server
```

Створити `.env` з `.env.example`:

```bash
# Linux / macOS
cp .env.example .env

# Windows (CMD)
copy .env.example .env
```

```bash
npm install
npx prisma migrate dev --name init
npx prisma db seed
npm run dev
```

API: `http://localhost:5000`
Prisma Studio: `npx prisma studio` → `http://localhost:5555`

### 3. Frontend

```bash
cd client
npm install
npm run dev
```

SPA: `http://localhost:5173`

---

## Roadmap

### Фаза 1 — Фундамент

- [ ] Ініціалізація `server/` (Express + TS + Prisma) та `client/` (Vite + React + Tailwind)
- [ ] Prisma schema → перша міграція → seed (демо-склад: 3 зони, 50 комірок, 20 товарів, 30 партій)
- [ ] Auth: login / refresh / RBAC middleware
- [ ] CRUD: Products, Categories, Suppliers, Locations

**Deliverable:** API з авторизацією та базовими довідниками, Prisma Studio для верифікації.

### Фаза 2 — Партійний облік та складські операції

- [ ] Inbound flow: створення документа → приймання позицій → розміщення (Putaway)
- [ ] Stock transfer (транзакційне переміщення з row-lock)
- [ ] Picking flow: FEFO-алокація → резервування → підтвердження збору → dispatch
- [ ] StockMovement — логування кожної зміни (immutable audit)
- [ ] Inventory adjustment (коригування за результатами інвентаризації)

**Deliverable:** повний серверний цикл приймання → зберігання → відвантаження, перевірений через Postman/Thunder Client.

### Фаза 3 — Frontend SPA

- [ ] Layout: sidebar + header + routing
- [ ] Dashboard: зведені залишки, виділення товарів з критичним строком придатності
- [ ] Inbound page: форма приймання зі сканером
- [ ] Inventory page: таблиця залишків (group by product → batch → location)
- [ ] Picking page: маршрутний лист із покроковим підтвердженням
- [ ] Movements log: фільтрований журнал аудиту

**Deliverable:** працюючий SPA, підключений до API, з основними CRUD та складськими операціями.

### Фаза 4 — Сканер, друк, оптимізація

- [ ] `useBarcodeScanner` хук (USB HID-сканер як клавіатура + camera fallback)
- [ ] Генерація та друк етикеток (штрихкоди комірок, стікери партій) — bwip-js + PDF
- [ ] Responsive mobile layout для планшетів комірників
- [ ] Cron-задача: автоматична зміна статусу партій на `EXPIRED`
