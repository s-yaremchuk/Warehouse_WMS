import { PrismaClient, Role, ZoneType, BatchStatus, MovementType, OrderStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { Decimal } from '@prisma/client/runtime/library';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Початок генерації розширеного набору Mock-даних для WMS...');

  // 1. Очищення бази даних
  await prisma.stockMovement.deleteMany();
  await prisma.stockItem.deleteMany();
  await prisma.inboundLine.deleteMany();
  await prisma.inboundOrder.deleteMany();
  await prisma.outboundLine.deleteMany();
  await prisma.outboundOrder.deleteMany();
  await prisma.batch.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.location.deleteMany();
  await prisma.user.deleteMany();

  // 2. Користувачі складу
  const passAdmin = await bcrypt.hash('admin123', 10);
  const passManager = await bcrypt.hash('manager123', 10);
  const passOperator = await bcrypt.hash('operator123', 10);

  const admin = await prisma.user.create({
    data: {
      email: 'admin@wms.local',
      fullName: 'Максим Завадський (Начальник складу)',
      passwordHash: passAdmin,
      role: Role.ADMIN,
    },
  });

  const manager1 = await prisma.user.create({
    data: {
      email: 'manager@wms.local',
      fullName: 'Оксана Коваленко (Диспетчер логістики)',
      passwordHash: passManager,
      role: Role.MANAGER,
    },
  });

  const manager2 = await prisma.user.create({
    data: {
      email: 'manager2@wms.local',
      fullName: 'Андрій Романюк (Менеджер приймання)',
      passwordHash: passManager,
      role: Role.MANAGER,
    },
  });

  const operator1 = await prisma.user.create({
    data: {
      email: 'operator@wms.local',
      fullName: 'Василь Мельник (Старший комірник)',
      passwordHash: passOperator,
      role: Role.OPERATOR,
    },
  });

  const operator2 = await prisma.user.create({
    data: {
      email: 'picker@wms.local',
      fullName: 'Дмитро Шевченко (Комплектувальник)',
      passwordHash: passOperator,
      role: Role.OPERATOR,
    },
  });

  const auditor = await prisma.user.create({
    data: {
      email: 'auditor@wms.local',
      fullName: 'Олена Сидоренко (Інспектор якості)',
      passwordHash: passAdmin,
      role: Role.AUDITOR,
    },
  });

  console.log('✅ Створено 6 співробітників з різними ролями');

  // 3. Категорії товарів
  const catPharma = await prisma.category.create({ data: { name: 'Фармацевтичні препарати' } });
  const catDairy = await prisma.category.create({ data: { name: 'Молочна продукція' } });
  const catGroceries = await prisma.category.create({ data: { name: 'Бакалія та напої' } });
  const catChemical = await prisma.category.create({ data: { name: 'Побутова хімія та гігієна' } });
  const catMedical = await prisma.category.create({ data: { name: 'Медичні вироби та засоби захисту' } });

  // 4. Постачальники
  const suppFarmak = await prisma.supplier.create({
    data: { name: 'АТ "Фармак"', contactInfo: '+380 44 496-87-87, м. Київ' },
  });
  const suppDarnytsia = await prisma.supplier.create({
    data: { name: 'ПрАТ "Фармацевтична фірма Дарниця"', contactInfo: '+380 44 207-73-00, м. Київ' },
  });
  const suppHalych = await prisma.supplier.create({
    data: { name: 'АТ "Галичфарм" (Корпорація Артеріум)', contactInfo: '+380 32 294-91-00, м. Львів' },
  });
  const suppGalychyna = await prisma.supplier.create({
    data: { name: 'ТОВ "Молочна компанія Галичина"', contactInfo: '+380 32 242-20-42, м. Радехів' },
  });
  const suppChumak = await prisma.supplier.create({
    data: { name: 'ПрАТ "Чумак"', contactInfo: '+380 55 365-33-33, м. Каховка' },
  });
  const suppBiolik = await prisma.supplier.create({
    data: { name: 'ТОВ "Біолік"', contactInfo: '+380 57 700-34-45, м. Харків' },
  });

  console.log('✅ Створено категорії та 6 перевірених постачальників');

  // 5. Номенклатура товарів (15 позицій)
  const productsData = [
    // Фармацевтика
    { sku: 'MED-001', barcode: '4820000010011', name: 'Парацетамол 500 мг (№10)', unit: 'уп', minStock: 200, categoryId: catPharma.id },
    { sku: 'MED-002', barcode: '4820000010028', name: 'Ібупрофен 400 мг (№20)', unit: 'уп', minStock: 150, categoryId: catPharma.id },
    { sku: 'MED-003', barcode: '4820000010035', name: 'Амоксицилін 500 мг капсули (№20)', unit: 'уп', minStock: 100, categoryId: catPharma.id },
    { sku: 'MED-004', barcode: '4820000010042', name: 'Спрей назальний Евказолін Аква 10мл', unit: 'фл', minStock: 80, categoryId: catPharma.id },
    { sku: 'MED-005', barcode: '4820000010059', name: 'Ацетилсаліцилова кислота 500мг (№10)', unit: 'уп', minStock: 300, categoryId: catPharma.id },

    // Молочка (швидкопсувна продукція)
    { sku: 'MLK-001', barcode: '4820000020010', name: 'Молоко ультрапастеризоване 2.5% 1л', unit: 'шт', minStock: 250, categoryId: catDairy.id },
    { sku: 'MLK-002', barcode: '4820000020027', name: 'Кефір Галичина 2.5% 900г', unit: 'пляш', minStock: 120, categoryId: catDairy.id },
    { sku: 'MLK-003', barcode: '4820000020034', name: 'Масло вершкове Селянське 73% 200г', unit: 'пач', minStock: 100, categoryId: catDairy.id },
    { sku: 'MLK-004', barcode: '4820000020041', name: 'Йогурт питний Чорниця 1% 870г', unit: 'пляш', minStock: 90, categoryId: catDairy.id },

    // Бакалія
    { sku: 'GRC-001', barcode: '4820000030019', name: 'Кава натуральна в зернах Espresso 1кг', unit: 'кг', minStock: 60, categoryId: catGroceries.id },
    { sku: 'GRC-002', barcode: '4820000030026', name: 'Чай чорний байховий цейлонський 100г', unit: 'пач', minStock: 100, categoryId: catGroceries.id },
    { sku: 'GRC-003', barcode: '4820000030033', name: 'Олія соняшникова рафінована 850мл', unit: 'пляш', minStock: 150, categoryId: catGroceries.id },

    // Хімія & Медвироби
    { sku: 'CHM-001', barcode: '4820000040018', name: 'Антисептик для рук Стерилліум 500мл', unit: 'фл', minStock: 100, categoryId: catChemical.id },
    { sku: 'MED-EXP-1', barcode: '4820000050017', name: 'Маска медична захисна 3-шарова (уп. 50)', unit: 'уп', minStock: 300, categoryId: catMedical.id },
    { sku: 'MED-EXP-2', barcode: '4820000050024', name: 'Рукавички нітрилові оглядові р.M (уп. 100)', unit: 'уп', minStock: 150, categoryId: catMedical.id },
  ];

  const products: Record<string, any> = {};
  for (const p of productsData) {
    products[p.sku] = await prisma.product.create({ data: p });
  }

  console.log(`✅ Створено ${productsData.length} товарних позицій`);

  // 6. Топологія складу (Адресне зберігання)
  const locationsData = [
    // Зона приймання (Receiving)
    { code: 'RCV-01', barcode: 'LOC-RCV-01', zone: ZoneType.RECEIVING, maxWeightKg: new Decimal(2000) },
    { code: 'RCV-02', barcode: 'LOC-RCV-02', zone: ZoneType.RECEIVING, maxWeightKg: new Decimal(2000) },

    // Зона відвантаження (Shipping)
    { code: 'SHP-01', barcode: 'LOC-SHP-01', zone: ZoneType.SHIPPING, maxWeightKg: new Decimal(3000) },
    { code: 'SHP-02', barcode: 'LOC-SHP-02', zone: ZoneType.SHIPPING, maxWeightKg: new Decimal(3000) },

    // Зона основного зберігання: Ряд A (A-01 to A-04)
    { code: 'A-01-01', barcode: 'LOC-A-01-01', zone: ZoneType.STORAGE, aisle: 'A', rack: '01', shelf: '01', maxWeightKg: new Decimal(800) },
    { code: 'A-01-02', barcode: 'LOC-A-01-02', zone: ZoneType.STORAGE, aisle: 'A', rack: '01', shelf: '02', maxWeightKg: new Decimal(800) },
    { code: 'A-01-03', barcode: 'LOC-A-01-03', zone: ZoneType.STORAGE, aisle: 'A', rack: '01', shelf: '03', maxWeightKg: new Decimal(500) },
    { code: 'A-02-01', barcode: 'LOC-A-02-01', zone: ZoneType.STORAGE, aisle: 'A', rack: '02', shelf: '01', maxWeightKg: new Decimal(800) },
    { code: 'A-02-02', barcode: 'LOC-A-02-02', zone: ZoneType.STORAGE, aisle: 'A', rack: '02', shelf: '02', maxWeightKg: new Decimal(800) },
    { code: 'A-03-01', barcode: 'LOC-A-03-01', zone: ZoneType.STORAGE, aisle: 'A', rack: '03', shelf: '01', maxWeightKg: new Decimal(800) },

    // Зона основного зберігання: Ряд B (B-01 to B-03)
    { code: 'B-01-01', barcode: 'LOC-B-01-01', zone: ZoneType.STORAGE, aisle: 'B', rack: '01', shelf: '01', maxWeightKg: new Decimal(1000) },
    { code: 'B-01-02', barcode: 'LOC-B-01-02', zone: ZoneType.STORAGE, aisle: 'B', rack: '01', shelf: '02', maxWeightKg: new Decimal(1000) },
    { code: 'B-02-01', barcode: 'LOC-B-02-01', zone: ZoneType.STORAGE, aisle: 'B', rack: '02', shelf: '01', maxWeightKg: new Decimal(1000) },
    { code: 'B-02-02', barcode: 'LOC-B-02-02', zone: ZoneType.STORAGE, aisle: 'B', rack: '02', shelf: '02', maxWeightKg: new Decimal(1000) },

    // Зона швидкого відбору (Picking - перший ярус для зручного доступу)
    { code: 'PCK-01', barcode: 'LOC-PCK-01', zone: ZoneType.PICKING, aisle: 'P', rack: '01', shelf: '01', maxWeightKg: new Decimal(300) },
    { code: 'PCK-02', barcode: 'LOC-PCK-02', zone: ZoneType.PICKING, aisle: 'P', rack: '01', shelf: '02', maxWeightKg: new Decimal(300) },
    { code: 'PCK-03', barcode: 'LOC-PCK-03', zone: ZoneType.PICKING, aisle: 'P', rack: '02', shelf: '01', maxWeightKg: new Decimal(300) },
    { code: 'PCK-04', barcode: 'LOC-PCK-04', zone: ZoneType.PICKING, aisle: 'P', rack: '02', shelf: '02', maxWeightKg: new Decimal(300) },
    { code: 'PCK-05', barcode: 'LOC-PCK-05', zone: ZoneType.PICKING, aisle: 'P', rack: '03', shelf: '01', maxWeightKg: new Decimal(300) },

    // Зона карантину (Quarantine - ізольована зона браку та лабораторного контролю)
    { code: 'QRN-01', barcode: 'LOC-QRN-01', zone: ZoneType.QUARANTINE, maxWeightKg: new Decimal(1000) },
    { code: 'QRN-02', barcode: 'LOC-QRN-02', zone: ZoneType.QUARANTINE, maxWeightKg: new Decimal(1000), isBlocked: true }, // Заблокована комірка
  ];

  const locations: Record<string, any> = {};
  for (const l of locationsData) {
    locations[l.code] = await prisma.location.create({ data: l });
  }

  console.log(`✅ Створено ${locationsData.length} комірок складу за 5 функціональними зонами`);

  // 7. Товарні партії (Batches) з різними датами для повноцінної перевірки FEFO
  const now = new Date();

  const addDays = (d: number) => {
    const res = new Date(now);
    res.setDate(now.getDate() + d);
    return res;
  };

  const batchesData = [
    // Парацетамол: 3 партії (одна критична спливає через 8 днів, друга через 40 днів, третя свіжа на 2 роки)
    {
      productId: products['MED-001'].id,
      batchNumber: 'LOT-PARA-2401',
      manufactureDate: new Date('2024-03-01'),
      expiryDate: addDays(8), // КРИТИЧНО ДЛЯ FEFO: 8 днів!
      supplierId: suppFarmak.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'PCK-01',
      qty: 120,
      reserved: 20,
    },
    {
      productId: products['MED-001'].id,
      batchNumber: 'LOT-PARA-2503',
      manufactureDate: new Date('2025-05-10'),
      expiryDate: addDays(45), // Помірна тривалість
      supplierId: suppFarmak.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'A-01-01',
      qty: 400,
      reserved: 0,
    },
    {
      productId: products['MED-001'].id,
      batchNumber: 'LOT-PARA-2601',
      manufactureDate: new Date('2026-01-15'),
      expiryDate: addDays(600), // Свіжа партія
      supplierId: suppDarnytsia.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'A-01-02',
      qty: 800,
      reserved: 0,
    },

    // Ібупрофен: 2 партії
    {
      productId: products['MED-002'].id,
      batchNumber: 'LOT-IBU-9902',
      manufactureDate: new Date('2024-08-01'),
      expiryDate: addDays(22), // Спливає через 22 дні!
      supplierId: suppDarnytsia.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'PCK-02',
      qty: 90,
      reserved: 10,
    },
    {
      productId: products['MED-002'].id,
      batchNumber: 'LOT-IBU-0014',
      manufactureDate: new Date('2026-02-01'),
      expiryDate: addDays(550),
      supplierId: suppDarnytsia.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'A-02-01',
      qty: 350,
      reserved: 0,
    },

    // Амоксицилін: 1 партія на карантині (надійшла без сертифіката аналізу)
    {
      productId: products['MED-003'].id,
      batchNumber: 'LOT-AMOX-Q77',
      manufactureDate: new Date('2026-01-10'),
      expiryDate: addDays(360),
      supplierId: suppHalych.id,
      status: BatchStatus.QUARANTINE, // КАРАНТИН!
      locationCode: 'QRN-01',
      qty: 150,
      reserved: 0,
    },
    {
      productId: products['MED-003'].id,
      batchNumber: 'LOT-AMOX-STD1',
      manufactureDate: new Date('2025-11-20'),
      expiryDate: addDays(400),
      supplierId: suppHalych.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'A-02-02',
      qty: 200,
      reserved: 0,
    },

    // Спрей Евказолін: партія в зоні відбору
    {
      productId: products['MED-004'].id,
      batchNumber: 'LOT-EVC-554',
      manufactureDate: new Date('2025-06-01'),
      expiryDate: addDays(180),
      supplierId: suppFarmak.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'PCK-03',
      qty: 85,
      reserved: 0,
    },

    // Молоко: ультракороткі терміни
    {
      productId: products['MLK-001'].id,
      batchNumber: 'LOT-MLK-EXP-SOON',
      manufactureDate: new Date('2026-10-01'),
      expiryDate: addDays(4), // Спливає через 4 дні!
      supplierId: suppGalychyna.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'PCK-04',
      qty: 95,
      reserved: 30,
    },
    {
      productId: products['MLK-001'].id,
      batchNumber: 'LOT-MLK-FRESH',
      manufactureDate: new Date('2026-10-18'),
      expiryDate: addDays(80),
      supplierId: suppGalychyna.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'B-01-01',
      qty: 400,
      reserved: 0,
    },

    // Кефір
    {
      productId: products['MLK-002'].id,
      batchNumber: 'LOT-KEF-1102',
      manufactureDate: new Date('2026-10-12'),
      expiryDate: addDays(12), // Спливає через 12 днів
      supplierId: suppGalychyna.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'PCK-05',
      qty: 60,
      reserved: 0,
    },

    // Масло Селянське
    {
      productId: products['MLK-003'].id,
      batchNumber: 'LOT-BTR-708',
      manufactureDate: new Date('2026-09-01'),
      expiryDate: addDays(60),
      supplierId: suppGalychyna.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'B-01-02',
      qty: 180,
      reserved: 0,
    },

    // Кава в зернах (довготривале зберігання)
    {
      productId: products['GRC-001'].id,
      batchNumber: 'LOT-COF-2026-A',
      manufactureDate: new Date('2026-08-15'),
      expiryDate: addDays(700),
      supplierId: suppChumak.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'B-02-01',
      qty: 85,
      reserved: 5,
    },

    // Олія соняшникова
    {
      productId: products['GRC-003'].id,
      batchNumber: 'LOT-OIL-091',
      manufactureDate: new Date('2026-07-01'),
      expiryDate: addDays(330),
      supplierId: suppChumak.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'B-02-02',
      qty: 240,
      reserved: 0,
    },

    // Антисептик Стерилліум
    {
      productId: products['CHM-001'].id,
      batchNumber: 'LOT-STER-889',
      manufactureDate: new Date('2025-10-01'),
      expiryDate: addDays(400),
      supplierId: suppBiolik.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'A-03-01',
      qty: 160,
      reserved: 0,
    },

    // Маски медичні
    {
      productId: products['MED-EXP-1'].id,
      batchNumber: 'LOT-MSK-2025',
      manufactureDate: new Date('2025-01-10'),
      expiryDate: addDays(900),
      supplierId: suppBiolik.id,
      status: BatchStatus.ACTIVE,
      locationCode: 'A-01-03',
      qty: 500,
      reserved: 0,
    },
  ];

  const batches: Record<string, any> = {};

  for (const b of batchesData) {
    const batch = await prisma.batch.create({
      data: {
        productId: b.productId,
        batchNumber: b.batchNumber,
        manufactureDate: b.manufactureDate,
        expiryDate: b.expiryDate,
        supplierId: b.supplierId,
        status: b.status,
      },
    });
    batches[b.batchNumber] = batch;

    // Фізичний залишок у комірці
    await prisma.stockItem.create({
      data: {
        batchId: batch.id,
        locationId: locations[b.locationCode].id,
        quantity: new Decimal(b.qty),
        reservedQuantity: new Decimal(b.reserved),
      },
    });
  }

  console.log(`✅ Створено ${batchesData.length} товарних партій та фізичних залишків у комірках`);

  // 8. Документи надходження (Inbound Orders)
  // Накладна 1: Виконана
  const inbound1 = await prisma.inboundOrder.create({
    data: {
      documentNumber: 'INB-2026-1001',
      status: OrderStatus.COMPLETED,
      note: 'Поставка фармпрепаратів від АТ "Фармак"',
      createdAt: new Date('2026-10-10T08:30:00Z'),
      completedAt: new Date('2026-10-10T11:45:00Z'),
      lines: {
        create: [
          {
            productId: products['MED-001'].id,
            batchId: batches['LOT-PARA-2503'].id,
            expectedQty: new Decimal(400),
            receivedQty: new Decimal(400),
          },
          {
            productId: products['MED-004'].id,
            batchId: batches['LOT-EVC-554'].id,
            expectedQty: new Decimal(85),
            receivedQty: new Decimal(85),
          },
        ],
      },
    },
  });

  // Накладна 2: В процесі приймання (In Progress)
  const inbound2 = await prisma.inboundOrder.create({
    data: {
      documentNumber: 'INB-2026-1014',
      status: OrderStatus.IN_PROGRESS,
      note: 'Свіжа партія молочної продукції від ТОВ "Галичина"',
      createdAt: new Date('2026-10-21T06:15:00Z'),
      lines: {
        create: [
          {
            productId: products['MLK-001'].id,
            batchId: batches['LOT-MLK-FRESH'].id,
            expectedQty: new Decimal(500),
            receivedQty: new Decimal(400), // Ще 100 очікується
          },
          {
            productId: products['MLK-003'].id,
            batchId: batches['LOT-BTR-708'].id,
            expectedQty: new Decimal(180),
            receivedQty: new Decimal(180),
          },
        ],
      },
    },
  });

  // Накладна 3: Очікує приймання (Чернетка)
  await prisma.inboundOrder.create({
    data: {
      documentNumber: 'INB-2026-1020',
      status: OrderStatus.DRAFT,
      note: 'Очікується машина з бакалією від ПрАТ "Чумак" (ТТН №7721)',
      createdAt: new Date('2026-10-21T10:00:00Z'),
      lines: {
        create: [
          {
            productId: products['GRC-001'].id,
            expectedQty: new Decimal(100),
            receivedQty: new Decimal(0),
          },
          {
            productId: products['GRC-003'].id,
            expectedQty: new Decimal(200),
            receivedQty: new Decimal(0),
          },
        ],
      },
    },
  });

  console.log('✅ Створено документи надходження (Completed, In Progress, Draft)');

  // 9. Документи відвантаження (Outbound Orders)
  // Замовлення 1: Відвантажено клієнту (Completed)
  await prisma.outboundOrder.create({
    data: {
      documentNumber: 'OUT-2026-0812',
      status: OrderStatus.COMPLETED,
      note: 'Аптечна мережа "Подорожник", Київ-Центр',
      createdAt: new Date('2026-10-18T09:00:00Z'),
      completedAt: new Date('2026-10-18T14:30:00Z'),
      lines: {
        create: [
          {
            productId: products['MED-001'].id,
            batchId: batches['LOT-PARA-2401'].id,
            requestedQty: new Decimal(50),
            pickedQty: new Decimal(50),
          },
          {
            productId: products['MED-002'].id,
            batchId: batches['LOT-IBU-9902'].id,
            requestedQty: new Decimal(30),
            pickedQty: new Decimal(30),
          },
        ],
      },
    },
  });

  // Замовлення 2: В процесі відбору (In Progress - зарезервовано за FEFO)
  await prisma.outboundOrder.create({
    data: {
      documentNumber: 'OUT-2026-0850',
      status: OrderStatus.IN_PROGRESS,
      note: 'Супермаркет "Сільпо" №14 (терміновий рейс)',
      createdAt: new Date('2026-10-21T07:45:00Z'),
      lines: {
        create: [
          {
            productId: products['MLK-001'].id,
            batchId: batches['LOT-MLK-EXP-SOON'].id, // FEFO виділило партію, де 4 дні!
            requestedQty: new Decimal(30),
            pickedQty: new Decimal(0),
          },
          {
            productId: products['MED-001'].id,
            batchId: batches['LOT-PARA-2401'].id,
            requestedQty: new Decimal(20),
            pickedQty: new Decimal(0),
          },
        ],
      },
    },
  });

  // Замовлення 3: Чернетка для тестування кнопки FEFO
  await prisma.outboundOrder.create({
    data: {
      documentNumber: 'OUT-2026-0899',
      status: OrderStatus.DRAFT,
      note: 'Клініка "Добробут" — планове замовлення медикаментів',
      createdAt: new Date('2026-10-21T11:20:00Z'),
      lines: {
        create: [
          {
            productId: products['MED-001'].id,
            requestedQty: new Decimal(40),
            pickedQty: new Decimal(0),
          },
          {
            productId: products['MED-002'].id,
            requestedQty: new Decimal(25),
            pickedQty: new Decimal(0),
          },
        ],
      },
    },
  });

  console.log('✅ Створено замовлення на відвантаження');

  // 10. Детальний журнал рухів (Audit Trail - 8 записів)
  const movementHistory = [
    {
      type: MovementType.INBOUND_RECEIVE,
      batchId: batches['LOT-PARA-2401'].id,
      targetLocId: locations['RCV-01'].id,
      quantity: new Decimal(170),
      userId: operator1.id,
      referenceDoc: 'INB-2026-0980',
      note: 'Первинне приймання товару від постачальника в зону RCV',
      createdAt: new Date('2026-10-05T09:15:00Z'),
    },
    {
      type: MovementType.PUTAWAY,
      batchId: batches['LOT-PARA-2401'].id,
      sourceLocId: locations['RCV-01'].id,
      targetLocId: locations['PCK-01'].id,
      quantity: new Decimal(170),
      userId: operator1.id,
      referenceDoc: 'PUTAWAY-01',
      note: 'Розміщення партії у зону швидкого відбору PCK-01',
      createdAt: new Date('2026-10-05T10:30:00Z'),
    },
    {
      type: MovementType.PICKING_CONFIRM,
      batchId: batches['LOT-PARA-2401'].id,
      sourceLocId: locations['PCK-01'].id,
      quantity: new Decimal(50),
      userId: operator2.id,
      referenceDoc: 'OUT-2026-0812',
      note: 'Відбір 50 уп за алгоритмом FEFO для замовлення OUT-2026-0812',
      createdAt: new Date('2026-10-18T11:20:00Z'),
    },
    {
      type: MovementType.OUTBOUND_DISPATCH,
      batchId: batches['LOT-PARA-2401'].id,
      sourceLocId: locations['PCK-01'].id,
      targetLocId: locations['SHP-01'].id,
      quantity: new Decimal(50),
      userId: manager1.id,
      referenceDoc: 'OUT-2026-0812',
      note: 'Відвантаження водію через ворота SHP-01',
      createdAt: new Date('2026-10-18T14:30:00Z'),
    },
    {
      type: MovementType.INTERNAL_TRANSFER,
      batchId: batches['LOT-PARA-2503'].id,
      sourceLocId: locations['RCV-01'].id,
      targetLocId: locations['A-01-01'].id,
      quantity: new Decimal(400),
      userId: operator1.id,
      referenceDoc: 'INB-2026-1001',
      note: 'Переміщення на верхній ярус довготривалого зберігання',
      createdAt: new Date('2026-10-10T12:00:00Z'),
    },
    {
      type: MovementType.INTERNAL_TRANSFER,
      batchId: batches['LOT-AMOX-Q77'].id,
      sourceLocId: locations['RCV-02'].id,
      targetLocId: locations['QRN-01'].id,
      quantity: new Decimal(150),
      userId: auditor.id,
      referenceDoc: 'QUAL-ACT-44',
      note: 'Ізоляція в зону карантину QRN-01 до отримання сертифіката аналізу',
      createdAt: new Date('2026-10-15T15:10:00Z'),
    },
    {
      type: MovementType.INBOUND_RECEIVE,
      batchId: batches['LOT-MLK-EXP-SOON'].id,
      targetLocId: locations['PCK-04'].id,
      quantity: new Decimal(95),
      userId: operator2.id,
      referenceDoc: 'INB-2026-1010',
      note: 'Оприбуткування молока з коротким строком одразу в зону відбору',
      createdAt: new Date('2026-10-19T07:00:00Z'),
    },
    {
      type: MovementType.INVENTORY_ADJUSTMENT,
      batchId: batches['LOT-COF-2026-A'].id,
      sourceLocId: null,
      targetLocId: locations['B-02-01'].id,
      quantity: new Decimal(5),
      userId: manager1.id,
      referenceDoc: 'INV-2026-Q3',
      note: 'Планова інвентаризація ряду B: виявлено надлишок +5 кг кави',
      createdAt: new Date('2026-10-20T16:40:00Z'),
    },
  ];

  for (const m of movementHistory) {
    await prisma.stockMovement.create({ data: m });
  }

  console.log('✅ Створено історію аудит-журналу рухів');
  console.log('🎉 Повне наповнення Mock-даними успішно завершено!');
}

main()
  .catch((e) => {
    console.error('❌ Помилка сідування:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
