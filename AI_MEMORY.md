# AI Memory & Project Context — WMS Warehouse

> Актуальний довідник для швидкого онбордингу ШІ або розробника в кодову базу **WMS Warehouse**.
> Оновлено під поточний стан проєкту: повний цикл складу з каталогом товарів, партійним FEFO-резервуванням, збереженим планом відбору, скасуванням замовлень, клієнтськими поверненнями, контролем якості в карантині та списанням відхиленого товару.

---

## Оновлення 03.12.2026: базові щоденні операції

- Додано `GET /stock/replenishment` і блок «Нижче мінімального запасу» на огляді. Враховуються всі SKU з minStock > 0, навіть без партій; доступно тільки ACTIVE + непрострочене + відкрита STORAGE/PICKING мінус резерв. Очікувані незакриті надходження окремі й не додаються до доступності. Кеш `['stock', 'replenishment']` оновлюється всіма наявними інвалідаціями stock.
- `POST /stock/write-off` — ADMIN/MANAGER, UUID requestId, batchId, locationId, quantity, reason. Використовує StockMovement як збережений результат запиту: id=requestId, referenceDoc=WO-<UUID>, note=точна причина. Атомарно списує тільки physical - reserved - qualityHeld. Повтор тієї ж операції ідемпотентний; інший вміст UUID — 409. Не замінює списання OutboundReturn у контролі якості. UI: StockWriteOffDialog, кнопка в залишках, перехід до запису журналу.
- Журнал: новий `GET /movements/page` з cursor/limit, search/type/batchId/userId/from/to, відповідь items/nextCursor. Стабільне сортування createdAt DESC, id DESC. Старий GET /movements лишився масивом для огляду. MovementsLogPage використовує useInfiniteQuery, форму пошуку й періоду, 50 записів на сторінку; історія партії доступна із залишків.
- Дати у формі журналу — нативні некеровані поля; значення читаються через FormData при submit і скидаються form.reset(). Це запобігає втраті введеної нативної дати при зміні текстового пошуку. API-міждень to — виключний, UI «До» — включно весь місцевий день.
- Міграція `20261203170000_unicode_search` створює детерміновану ICU-collation wms_unicode і застосовує до восьми полів пошуку. Виправляє український ILIKE у локалі C; унікальні коди залишаються чутливими до регістру. Потрібна підтримка ICU. У демобазі застосовано; Prisma migrate diff зі схемою — без відмінностей.
- Актуальний набір: 65 успішних перевірок (62 сценарії, 3 загальні). Новий файл tests/operations.test.ts охоплює списання, дефіцит, понад 100 записів історії, дату/тип/текст, Unicode, гонки й відкат. Файли тестів запускаються послідовно через спільну тестову БД; конкурентні операції всередині тестів залишені паралельними.
- Сід додає звичайне списання 4 прострочених пляшок кефіру. Початковий набір тепер має 84 рухи; у поточній демобазі запис додано без очищення наявних даних. Інтерактивні перевірки можуть додати подальші рухи. Основний server/.env не змінено.
- Орієнтири обсягу — стандартні Odoo Scrap Inventory, Reordering Rules і Moves History; посилання є в README. Розширені закупівлі, маршрутизація, хвилі й багатоскладність не додавалися.

## 1. Загальна інформація про проєкт

**WMS Warehouse** — вебсистема (SPA + REST API) управління одним складом з адресним зберіганням і партійним обліком (Batch/Lot Tracking).

- **Структура репозиторію:** `server/` (Express + Prisma + TS) та `client/` (React + Vite + TS), без npm/pnpm workspaces.
- **Мова інтерфейсу, помилок API і документації:** українська.
- **Стилістика UI:** монохромна утилітарна палітра (`#fafafa` / білий фон, темні основні кнопки `bg-neutral-900`, без декоративних градієнтів/тіней, адаптивне меню для вузьких екранів).
- **Джерела детальної документації:** [README.md](README.md) (повна специфікація сценаріїв, API, міграцій і перевірок) та [DEMO_GUIDE.md](DEMO_GUIDE.md) (покроковий сценарій демонстрації з демодокументами).

---

## 2. Технологічний стек (верифіковані версії)

### Backend (`server/`)
- **Runtime / Мова:** Node.js (22+ рекомендовано), TypeScript `^5.7.3` (`module: "NodeNext"`, `strict: true`).
- **Фреймворк:** Express `^4.21.2`, `cors`, `dotenv`.
- **ORM / БД:** Prisma `^6.4.1` (`@prisma/client`), PostgreSQL 16 (`postgres:16-alpine`).
- **Точна арифметика:** `decimal.js ^10.5.0` + Prisma `Decimal` (`@db.Decimal(12, 3)` — до 3 десяткових знаків).
- **Валідація та безпека:** `zod ^3.24.2`, `jsonwebtoken ^9.0.2`, `bcryptjs ^3.0.2`.
- **Тести та dev-запуск:** `tsx ^4.19.3`, інтеграційні тести через `npm test` (`tsx --test --test-concurrency=1 tests/*.test.ts`).

### Frontend (`client/`)
- **UI / Збірка:** React `^18.3.1`, TypeScript `^5.7.3`, Vite `^6.1.0`, Tailwind CSS `^3.4.17`, `lucide-react ^0.475.0`.
- **Маршрутизація та стан:** `react-router-dom ^7.1.5`, `zustand ^5.0.3`.
- **Дані та таблиці:** `@tanstack/react-query ^5.66.0`, `@tanstack/react-table ^8.21.2`, `axios ^1.7.9`.

### Інфраструктура (`docker-compose.yml`)
- `wms_postgres` — PostgreSQL 16 (`localhost:5432`, `postgres` / `postgrespassword`, БД `wms_db`).
- `wms_pgadmin` — PgAdmin 4 (`localhost:5050`, `admin@wms.local` / `admin`).

---

## 3. Архітектура та карта файлів

### Кореневі файли
- [README.md](README.md) — актуальний опис можливостей, ER-діаграма, правила транзакцій, повернень, контролю якості, списань та інструкції запуску/тестування.
- [DEMO_GUIDE.md](DEMO_GUIDE.md) — інструкція демонстрації та перелік сідованих сценаріїв (`INB-DEMO-*`, `OUT-DEMO-*`).
- [docker-compose.yml](docker-compose.yml) — PostgreSQL 16 (з healthcheck) + PgAdmin.
- [.env.example](.env.example) — шаблон змінних оточення (`server/.env` ігнорується в `.gitignore`).
- [.gitignore](.gitignore) — виключає `node_modules/`, `dist/`, `build/`, `.env`, `postgres_data/`, `.local-test/`.

### Backend (`server/`)
Потік обробки запиту: **`routes/` → `middlewares/` → `controllers/` → `services/` → `prisma`**.

- [server/src/index.ts](server/src/index.ts) — Express app, `GET /health`, `/api`, `errorHandler`, `SIGTERM` graceful shutdown.
- [server/src/config/index.ts](server/src/config/index.ts) — парсинг env (`config`) та інстанс `prisma`.
- [server/src/utils/](server/src/utils/):
  - `app-error.ts` — клас `AppError(message, statusCode = 409)` для бізнес-помилок.
  - `transaction.ts` — `inventoryTransaction(work)` виконує `prisma.$transaction(..., { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })` з повторенням (до 3 спроб) при конфлікті `P2034`.
  - `quality-hold.ts` — `qualityHeldQuantity(tx, batchId, locationId)` рахує утриману кількість у карантині: `SUM(quantity - approvedQty - writtenOffQty)` для повернень з `qualityRequired: true`.
- [server/src/middlewares/](server/src/middlewares/):
  - `auth.middleware.ts` — перевірка JWT (`Bearer`), встановлює `req.user`.
  - `rbac.middleware.ts` — `authorize(allowedRoles: Role[])`.
  - `validate.middleware.ts` — `validateBody`, `validateQuery` на Zod.
  - `error.middleware.ts` — мапить Prisma-коди (`P2002`→409, `P2025`→404, `P2003`→409, `P2034`→409) та `AppError`; помилки `>= 500` маскуються як `'Внутрішня помилка сервера'`.
- [server/src/schemas/index.ts](server/src/schemas/index.ts) — Zod-схеми для auth, products (create/update), batches, locations, stock (transfer/allocate/adjust), inbound, outbound (create/pick/cancel/return), quality (inspect/write-off).
- [server/src/routes/index.ts](server/src/routes/index.ts) монтує під `/api`:
  - `/auth` (`auth.routes.ts`)
  - `/products` (`product.routes.ts`)
  - `/batches` (`batch.routes.ts`)
  - `/locations` (`location.routes.ts`)
  - `/stock` (`stock.routes.ts`)
  - `/inbound` (`inbound.routes.ts`)
  - `/outbound` (`outbound.routes.ts`)
  - `/movements` (`movement.routes.ts`)
  - `/quality` (`quality.routes.ts`)
- [server/prisma/](server/prisma/):
  - `schema.prisma` — актуальна схема БД.
  - `migrations/` — 5 міграцій:
    1. `20261021103820_init`
    2. `20261201090000_outbound_allocations`
    3. `20261201120000_cancellation_and_returns`
    4. `20261201130000_return_quality`
    5. `20261201140000_rejected_return_write_off`
  - `seed.ts` — ідемпотентне (через очищення БД!) наповнення реалістичними сценаріями (6 користувачів, 5 категорій, 6 постачальників, 15 товарів, 21 комірка, 26 партій, 3 надходження, 14 замовлень, 8 повернень, 84 записи журналу усіх 13 типів) + автоматична самоперевірка інваріантів наприкінці.
  - `demo-validation.ts` — допоміжний скрипт валідації демоданих.
- [server/tests/](server/tests/):
  - `warehouse.test.ts` — інтеграційні тести складських операцій проти тестової БД (`*_test`).
  - `session.test.ts` — тести клієнтської сесії (Axios + Zustand без браузера/мережі).

### Frontend (`client/src/`)
- [client/vite.config.ts](client/vite.config.ts) — dev-проксі `/api` → `http://localhost:5000`.
- [client/src/api/client.ts](client/src/api/client.ts) — Axios `api` + окремий `sessionApi` для refresh. При `401` робить **один спільний запит** на `/auth/refresh` для одночасних звернень, захищається від replay запитів попереднього користувача через `sessionKey`, і зберігає сесію при тимчасовій мережевій помилці (завершує лише при повторному `401`).
- [client/src/store/authStore.ts](client/src/store/authStore.ts) — Zustand-стор (`user`, `token`, `refreshToken`, `setAuth`, `refreshSession`, `logout`).
- [client/src/lib/warehouse.ts](client/src/lib/warehouse.ts) — українські лейбли ролей, зон, статусів, типів рухів та хелпери форматування.
- [client/src/components/](client/src/components/):
  - `Modal.tsx` — базове діалогове вікно.
  - `QueryError.tsx` — уніфікований блок помилки запитів React Query.
  - `OutboundActions.tsx` — модалки/дії скасування замовлення та повернення товару.
  - `ReturnWriteOffDialog.tsx` — діалог списання відхиленого залишку в контролі якості.
- [client/src/App.tsx](client/src/App.tsx) + [client/src/layouts/AppLayout.tsx](client/src/layouts/AppLayout.tsx) — роути та бічна навігація:
  - `/` (`DashboardPage.tsx`) — огляд складу, KPI, терміни придатності, останні рухи.
  - `/products` (`ProductsPage.tsx`) — каталог товарів (пошук по назві/SKU/штрихкоду, створення, редагування).
  - `/inventory` (`InventoryPage.tsx`) — залишки, фільтри статусів (`Карантин`, `Прострочені` тощо), колонка контролю якості, переміщення та коригування залишків з причиною.
  - `/locations` (`LocationsPage.tsx`) — зони, вміст комірок, створення (лише `ADMIN`), блокування/розблокування (`ADMIN`, `MANAGER`).
  - `/inbound` (`InboundPage.tsx`) — багаторядкові накладні, часткове приймання, вибір відкритої комірки `RECEIVING`.
  - `/picking` (`PickingPage.tsx`) — багаторядкові замовлення, резервування за FEFO, збережений план `OutboundAllocation`, частковий/повний відбір, відвантаження, скасування та повернення.
  - `/quality` (`QualityPage.tsx`) — черга карантинних повернень (`qualityRequired: true`), частковий допуск (`APPROVE` з 3 обов'язковими чеками та переміщенням у `STORAGE`/`PICKING`), відхилення (`REJECT`), списання відхиленого залишку (`WRITE_OFF`) та історія рішень.
  - `/scanner` (`ScannerPage.tsx`) — покроковий сканер (комірка джерело → штрихкод/SKU/партія → цільова комірка), дробові кількості.
  - `/movements` (`MovementsLogPage.tsx`) — аудит-журнал з фільтром по всіх 13 типах `MovementType`.

---

## 4. Модель даних і критичні інваріанти

1. **Точні кількості (`Decimal(12, 3)`):** усі кількості в PostgreSQL мають тип `NUMERIC(12, 3)` (Prisma `Decimal`). Крок — до `0.001`. Ніколи не замінювати на `Float`.
2. **Пара «партія + комірка» (`StockItem`):** унікальна за `@@unique([batchId, locationId])`.
   - При обнуленні (`quantity == 0 && reservedQuantity == 0`) запис `StockItem` видаляється.
   - `reservedQuantity` належить планам `OutboundAllocation`. Звичайне переміщення і коригування не можуть чіпати зарезервовану кількість.
3. **Утримання якості (`qualityHeldQuantity`):**
   - Для пари `(batchId, locationId)` у карантині утримана кількість = `SUM(quantity - approvedQty - writtenOffQty)` по `OutboundReturn` з `qualityRequired = true`.
   - Звичайне переміщення та коригування не можуть зменшити фізичний залишок нижче суми резервів та утримань якості.
4. **Збережений план відбору та повернень:**
   - `OutboundAllocation` (`@@unique([lineId, batchId, locationId])`) зберігає `allocatedQty`, `pickedQty`, `releasedQty`, `returnedQty` для повної простежуваності навіть після відвантаження.
   - `OutboundReturn`, `ReturnQualityInspection`, `ReturnWriteOff` використовують **клієнтський UUID у полі `id` (`requestId`)** для ідемпотентності: повтор того самого запиту з ідентичним вмістом безпечний, а повтор з тим самим `requestId` і іншим вмістом повертає `409 Conflict`.
5. **13 типів `MovementType` у `StockMovement`:**
   `INBOUND_RECEIVE`, `PUTAWAY` (переміщення з `RECEIVING` у `STORAGE`/`PICKING`), `INTERNAL_TRANSFER`, `PICKING_RESERVATION`, `RESERVATION_RELEASE`, `PICKING_CONFIRM`, `PICKING_RETURN`, `OUTBOUND_DISPATCH`, `CUSTOMER_RETURN`, `RETURN_QUALITY_RELEASE`, `RETURN_QUALITY_REJECT`, `INVENTORY_ADJUSTMENT`, `WRITE_OFF`.
6. **Конкурентність:** усі зміни залишків проходять через `inventoryTransaction` (`Serializable` + retry до 3 разів на `P2034`).

---

## 5. Конвенції кодування та правила репозиторію

- **Імпорти з `.js`:** і в `server/src/`, і в `client/src/` локальні TypeScript-імпорти пишуться з суфіксом `.js` (наприклад, `import { AppError } from '../utils/app-error.js';`).
- **Express v5 параметри:** у контролерах параметри маршруту явно приводяться до рядка (`String(req.params.id)`).
- **Помилки бізнес-логіки:** у сервісах кидається `AppError(message, statusCode)` (дефолт `409`, для валідації `400`, для відсутності `404`), а не голий `new Error(...)`.
- **На Windows перед `prisma generate`:** зупиняйте запущений API (`server`), щоб Prisma могла перезаписати query engine DLL.
- **Git-політика:** не додавати у коміт `node_modules`, `dist`, `.env`, `.local-test`, логи; коміти робляться лише від імені автора репозиторію без `Co-authored-by`.

---

## 6. Відомі обмеження поточного стану

- **Сканер:** підтримує код комірки, штрихкод товару, SKU та звичайний номер партії; парсинг форматів **GS1-128 / DataMatrix** ще не реалізований.
- **Контроль якості:** повторний допуск уже відхиленої кількості та редагування/відкат фінального рішення перевірки якості не реалізовані (відхилений товар може бути лише списаний через `WRITE_OFF`).
- **Архівні дані до міграцій:** старі замовлення без записів `OutboundAllocation` або старі карантинні повернення з розбіжностями потребують ручної звірки.
- **Автоматичний статус `EXPIRED`:** cron-задачі для фонової зміни статусу партій немає; перевірка терміну придатності виконується при прийомі, FEFO-алокації, переміщенні/поверненні та відображенні.
- **Ідемпотентність сканувань відбору:** `OutboundService.pickLine` перевіряє залишок резерву, але окремого `requestId` як у поверненнях/якості для нього ще немає.

---

## 7. Команди запуску, сіду та перевірок

```powershell
# 1. PostgreSQL + PgAdmin
docker compose up -d
if (!(Test-Path server/.env)) { Copy-Item .env.example server/.env }

# 2. Backend (порт 5000)
cd server
npm ci
npm run prisma:generate
npx prisma migrate deploy
npm run dev

# Окремо для демонстраційних даних (УВАГА: очищає обрану БД!)
npm run prisma:seed

# 3. Frontend (порт 5173)
cd client
npm ci
npm run dev
```

### Перевірки та інтеграційні тести
```powershell
# Білд сервер / клієнт
cd server && npm run build
cd client && npm run build

# Інтеграційні тести (вимагають окремої БД, назва якої закінчується на _test)
cd server
$env:DATABASE_URL = 'postgresql://postgres:postgrespassword@localhost:5432/wms_test?schema=public'
npx prisma migrate deploy
$env:TEST_DATABASE_URL = $env:DATABASE_URL
npm test
```

### Тестові акаунти (`server/prisma/seed.ts`)
- **Admin:** `admin@wms.local` / `admin123`
- **Manager:** `manager@wms.local` / `manager123`
- **Operator:** `operator@wms.local` / `operator123`
- **Auditor:** `auditor@wms.local` / `admin123`
