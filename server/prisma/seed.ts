import { Role, ZoneType, BatchStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { Decimal } from '@prisma/client/runtime/library';
import { InboundService } from '../src/services/inbound.service.js';
import { StockService } from '../src/services/stock.service.js';
import { QualityService } from '../src/services/quality.service.js';
import { verifyDemoData } from './demo-validation.js';
import { randomUUID } from 'node:crypto';
import { OutboundService } from '../src/services/outbound.service.js';
import { prisma } from '../src/config/index.js';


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

  console.log('✅ Створено категорії та 6 демонстраційних постачальників');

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

  // Початкові залишки мають власні події інвентаризації. Подальші зміни
  // виконуються тільки сервісами застосунку, включно з резервами та якістю.
  const day = (offset: number) => {
    const date = new Date(); date.setUTCHours(12, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() + offset); return date;
  };
  const opening: Array<[string, string, string, number, number, BatchStatus?]> = [
    ['MED-001', 'LOT-PARA-SOON', 'PCK-01', 60, 8],
    ['MED-001', 'LOT-PARA-NORMAL', 'A-01-01', 240, 90],
    ['MED-001', 'LOT-PARA-FRESH', 'A-01-02', 500, 600],
    ['MED-002', 'LOT-IBU-SOON', 'PCK-02', 100, 22],
    ['MED-002', 'LOT-IBU-FRESH', 'A-02-01', 350, 550],
    ['MED-003', 'LOT-AMOX-QUARANTINE', 'QRN-01', 60, 360, BatchStatus.QUARANTINE],
    ['MED-003', 'LOT-AMOX-ACTIVE', 'A-02-02', 200, 400],
    ['MED-004', 'LOT-SPRAY-01', 'PCK-03', 85, 180],
    ['MED-005', 'LOT-ASPIRIN-01', 'A-01-03', 40, 420],
    ['MLK-001', 'LOT-MILK-SOON', 'PCK-04', 150, 4],
    ['MLK-001', 'LOT-MILK-FRESH', 'B-01-01', 400, 80],
    ['MLK-002', 'LOT-KEFIR-ACTIVE', 'PCK-05', 48, 12],
    ['MLK-002', 'LOT-KEFIR-EXPIRED', 'QRN-01', 24, -5, BatchStatus.EXPIRED],
    ['MLK-003', 'LOT-BUTTER-01', 'B-01-02', 125, 65],
    ['MLK-004', 'LOT-YOGURT-01', 'B-01-02', 36, 9],
    ['GRC-001', 'LOT-COFFEE-01', 'B-02-01', 72.5, 240],
    ['GRC-002', 'LOT-TEA-01', 'B-02-01', 120, 300],
    ['GRC-003', 'LOT-OIL-01', 'B-02-02', 180, 270],
    ['CHM-001', 'LOT-ANTISEPTIC-01', 'A-03-01', 75, 500],
    ['MED-EXP-1', 'LOT-MASK-01', 'A-03-01', 240, 700],
    ['MED-EXP-2', 'LOT-GLOVE-01', 'A-03-01', 160, 650],
    ['MED-EXP-1', 'LOT-MASK-BLOCKED', 'QRN-02', 12, 200, BatchStatus.BLOCKED],
    ['MED-005', 'LOT-ASPIRIN-BLOCKED-LOCATION', 'A-01-03', 15, 120],
  ];
  for (const [sku, lot, locationCode, quantity, expiryDays, status = BatchStatus.ACTIVE] of opening) {
    const batch = await prisma.batch.create({ data: {
      productId: products[sku].id, batchNumber: lot, expiryDate: day(expiryDays),
      manufactureDate: day(-180), status,
      supplierId: sku.startsWith('MLK') ? suppGalychyna.id : sku.startsWith('GRC') ? suppChumak.id : suppFarmak.id,
    } });
    await StockService.adjust({ batchId: batch.id, locationId: locations[locationCode].id,
      newQuantity: quantity, userId: admin.id, reason: 'Початковий перерахунок демонстраційного складу' });
  }
  await prisma.location.update({ where: { id: locations['A-01-03'].id }, data: { isBlocked: true } });

  const expiredKefir = await prisma.batch.findUniqueOrThrow({ where: { productId_batchNumber: {
    productId: products['MLK-002'].id, batchNumber: 'LOT-KEFIR-EXPIRED',
  } } });
  await StockService.writeOff({ requestId: randomUUID(), batchId: expiredKefir.id,
    locationId: locations['QRN-01'].id, quantity: 4, userId: manager1.id,
    reason: 'Закінчився термін придатності; чотири пляшки кефіру вилучено зі складу' });

  // Приймання: завершений, частково прийнятий і ще не розпочатий документи.
  const inbound = async (number: string, note: string, lines: Array<[string, number]>) => InboundService.createOrder({
    documentNumber: number, note,
    lines: lines.map(([sku, expectedQty]) => ({ productId: products[sku].id, expectedQty })),
  });
  const received = await inbound('INB-DEMO-001', 'Поставка бакалії: прийнято, частину вже розміщено на зберігання', [['GRC-001', 12.5], ['GRC-002', 40]]);
  for (const line of received.lines) {
    const result = await InboundService.receiveLine({
      lineId: line.id, batchNumber: line.product.sku === 'GRC-001' ? 'LOT-COFFEE-INBOUND' : 'LOT-TEA-INBOUND',
      expiryDate: day(365).toISOString(), receivedQty: line.expectedQty.toNumber(),
      receivingLocationId: locations['RCV-01'].id, userId: operator1.id,
    });
    await StockService.transfer({ batchId: result.batch.id, sourceLocationId: locations['RCV-01'].id,
      targetLocationId: locations['B-02-01'].id, quantity: line.product.sku === 'GRC-001' ? 10 : 30,
      userId: operator1.id, note: 'Розміщення після приймання; залишок у RCV-01 готовий для демонстрації сканера' });
  }
  const partial = await inbound('INB-DEMO-002', 'Часткове надходження: доприйміть молоко й антисептик у будь-яку відкриту комірку приймання', [['MLK-001', 60], ['CHM-001', 30]]);
  const milkLine = partial.lines.find((line) => line.product.sku === 'MLK-001')!;
  await InboundService.receiveLine({ lineId: milkLine.id, batchNumber: 'LOT-MILK-INBOUND',
    expiryDate: day(45).toISOString(), receivedQty: 20, receivingLocationId: locations['RCV-02'].id, userId: operator2.id });
  await inbound('INB-DEMO-003', 'Очікувана поставка: дві позиції для демонстрації приймання з нуля', [['MED-002', 50], ['MLK-003', 25]]);
  await StockService.transfer({ batchId: (await prisma.batch.findUniqueOrThrow({ where: { productId_batchNumber: { productId: products['GRC-001'].id, batchNumber: 'LOT-COFFEE-01' } } })).id,
    sourceLocationId: locations['B-02-01'].id, targetLocationId: locations['PCK-05'].id,
    quantity: 5.125, userId: operator1.id, note: 'Поповнення комірки відбору; приклад дробової кількості' });

  const outbound = async (number: string, note: string, lines: Array<[string, number]>) => OutboundService.createOrder({
    documentNumber: number, note, lines: lines.map(([sku, requestedQty]) => ({ productId: products[sku].id, requestedQty })),
  });
  const plan = async (number: string, note: string, lines: Array<[string, number]>) => {
    const order = await outbound(number, note, lines);
    return OutboundService.allocateOrder(order.id, manager1.id);
  };
  const pickAll = async (order: Awaited<ReturnType<typeof plan>>) => {
    for (const line of order.lines) for (const allocation of line.allocations) {
      await OutboundService.pickLine({ orderId: order.id, lineId: line.id, batchId: allocation.batchId,
        locationId: allocation.locationId, pickedQty: allocation.allocatedQty.toNumber(), userId: operator2.id });
    }
  };
  const ship = async (number: string, note: string, sku: string, quantity: number) => {
    const order = await plan(number, note, [[sku, quantity]]);
    await pickAll(order); await OutboundService.dispatchOrder(order.id, manager1.id); return order;
  };
  const returnGoods = async (order: Awaited<ReturnType<typeof plan>>, quantity: number, reason: string, target = 'QRN-01') => {
    const id = randomUUID();
    await OutboundService.returnStock({ orderId: order.id, allocationId: order.lines[0].allocations[0].id,
      requestId: id, targetLocationId: locations[target].id, quantity, reason, userId: operator1.id });
    return id;
  };
  const inspect = async (returnId: string, quantity: number, decision: 'APPROVE' | 'REJECT', note: string) => {
    await QualityService.inspect({ returnId, requestId: randomUUID(), quantity, decision,
      ...(decision === 'APPROVE' ? { targetLocationId: locations['A-02-02'].id } : {}),
      checks: { identityMatched: true, packagingIntact: decision === 'APPROVE', conditionAcceptable: decision === 'APPROVE' },
      note, inspectorId: manager2.id });
  };
  const writeOff = async (returnId: string, quantity: number, reason: string) => {
    await QualityService.writeOff({ returnId, requestId: randomUUID(), quantity, reason, userId: manager2.id });
  };

  await ship('OUT-DEMO-101', 'Відвантажено: доступне оформлення нового повернення від клієнта', 'MED-002', 20);
  const pending = await ship('OUT-DEMO-201', 'Повернення спрею: очікує первинного контролю якості', 'MED-004', 12);
  await returnGoods(pending, 6, 'Клієнт повернув зайві упаковки; стан ще не перевіряли');
  const mixed = await ship('OUT-DEMO-202', 'Частковий контроль молока: 3 допущено, 4 відхилено, 2 списано, 3 ще очікують', 'MLK-001', 24);
  const mixedReturn = await returnGoods(mixed, 10, 'Повернення з магазину після пошкодження транспортної тари');
  await inspect(mixedReturn, 3, 'APPROVE', 'Ідентичність, герметичність і стан підтверджено; допущено до повторного відбору');
  await inspect(mixedReturn, 4, 'REJECT', 'Порушено герметичність упаковки; повторна реалізація неможлива');
  await writeOff(mixedReturn, 2, 'Дві пошкоджені упаковки молока вилучено та передано на утилізацію');
  const approved = await ship('OUT-DEMO-203', 'Повернення ібупрофену повністю перевірено та повернуто у доступні залишки', 'MED-002', 8);
  const approvedReturn = await returnGoods(approved, 4, 'Клієнт помилково замовив більшу кількість');
  await inspect(approvedReturn, 4, 'APPROVE', 'Упаковки цілі, партія і термін придатності збігаються; товар допущено');
  const rejected = await ship('OUT-DEMO-204', 'Відхилені маски очікують підтвердження списання', 'MED-EXP-1', 12);
  const rejectedReturn = await returnGoods(rejected, 8, 'Пошкоджено індивідуальне пакування під час доставки');
  await inspect(rejectedReturn, 8, 'REJECT', 'Порушена цілісність упаковок; товар залишено в карантині для списання');
  const partialOff = await ship('OUT-DEMO-205', 'Рукавички відхилено: 2 упаковки списано, 4 залишилися до списання', 'MED-EXP-2', 10);
  const partialOffReturn = await returnGoods(partialOff, 6, 'Виявлено сліди намокання картонних коробок');
  await inspect(partialOffReturn, 6, 'REJECT', 'Пошкоджена упаковка й сумнівний стан; усі повернені упаковки відхилено');
  await writeOff(partialOffReturn, 2, 'Мокрі упаковки рукавичок фізично вилучено з карантинної комірки');
  const fullyOff = await ship('OUT-DEMO-206', 'Повернену олію повністю списано; історія збережена', 'GRC-003', 8);
  const fullyOffReturn = await returnGoods(fullyOff, 3, 'Пляшки протікають після транспортування');
  await inspect(fullyOffReturn, 3, 'REJECT', 'Пошкоджено кришки, виявлено протікання; товар непридатний');
  await writeOff(fullyOffReturn, 3, 'Три негерметичні пляшки олії вилучено з карантину та утилізовано');

  const cancelled = await plan('OUT-DEMO-301', 'Скасовано без відбору: всі резерви автоматично звільнено', [['MED-EXP-1', 10]]);
  await OutboundService.cancelOrder(cancelled.id, manager1.id, 'Клієнт скасував замовлення до початку комплектації');
  const cancelledPicked = await plan('OUT-DEMO-302', 'Скасовано після часткового відбору: повернено 3 із 12, ще 9 потрібно повернути', [['MED-001', 30]]);
  const allocation = cancelledPicked.lines[0].allocations[0];
  await OutboundService.pickLine({ orderId: cancelledPicked.id, lineId: allocation.lineId,
    batchId: allocation.batchId, locationId: allocation.locationId, pickedQty: 12, userId: operator2.id });
  await OutboundService.cancelOrder(cancelledPicked.id, manager1.id, 'Покупець змінив дату поставки; резерв решти товару звільнено');
  await returnGoods(cancelledPicked, 3, 'Три цілі упаковки фактично повернуто на склад', 'PCK-01');
  const cancelledReturned = await plan('OUT-DEMO-303', 'Скасовано: весь відібраний товар фізично повернуто на склад', [['GRC-001', 2.5]]);
  const coffeeAllocation = cancelledReturned.lines[0].allocations[0];
  await OutboundService.pickLine({ orderId: cancelledReturned.id, lineId: coffeeAllocation.lineId,
    batchId: coffeeAllocation.batchId, locationId: coffeeAllocation.locationId, pickedQty: 1.25, userId: operator1.id });
  await OutboundService.cancelOrder(cancelledReturned.id, manager1.id, 'Заміна асортименту за запитом клієнта');
  await returnGoods(cancelledReturned, 1.25, 'Відібрану каву повернуто в цілих упаковках', 'B-02-01');

  await outbound('OUT-DEMO-401', 'Чернетка для демонстрації резервування кількох товарів', [['MED-001', 25], ['MED-002', 20]]);
  await plan('OUT-DEMO-402', 'FEFO: 75 упаковок із двох партій; почніть відбір із найближчим терміном', [['MED-001', 75]]);
  const partlyPicked = await plan('OUT-DEMO-403', 'Частково відібрано молоко: 15 із 50; продовжіть відбір і відвантажте', [['MLK-001', 50]]);
  let milkToPick = new Decimal(15);
  for (const milkAllocation of partlyPicked.lines[0].allocations) {
    if (milkToPick.isZero()) break;
    const quantity = Decimal.min(milkToPick, milkAllocation.allocatedQty);
    await OutboundService.pickLine({ orderId: partlyPicked.id, lineId: milkAllocation.lineId,
      batchId: milkAllocation.batchId, locationId: milkAllocation.locationId, pickedQty: quantity.toNumber(), userId: operator2.id });
    milkToPick = milkToPick.minus(quantity);
  }
  const ready = await plan('OUT-DEMO-404', 'Увесь чай відібрано: можна підтвердити відвантаження', [['GRC-002', 15]]);
  await pickAll(ready);

  const counts = await verifyDemoData(prisma);
  console.log('Демонстраційні дані створено. Залишки, резерви й журнал звірено:', counts);
}

main().catch((error) => {
  console.error('Помилка наповнення демонстраційної бази:', error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
