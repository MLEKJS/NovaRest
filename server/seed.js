const { recordPurchase, createOrder, createWasteRecord, createStocktakeSession, updateAndPostStocktake, recordStockMovement } = require('./services');

async function seedIfEmpty(db) {
  const countRow = await Promise.resolve(db.prepare('SELECT COUNT(*) AS c FROM inventory_departments').get());
  const count = countRow ? Number(countRow.c) : 0;
  if (count > 0) return false;

  // 1. Departments
  const depts = [
    { name: 'لحوم ودواجن', description: 'لحوم طازجة ودواجن مبردة', color: '#ef4444' },
    { name: 'خضروات وفواكه', description: 'خضروات يومية طازجة', color: '#22c55e' },
    { name: 'ألبان وأجبان', description: 'أجبان ومشتقات حليب', color: '#f59e0b' },
    { name: 'مخبوزات وحبوب', description: 'خبز برجر، تورتيلا، أرز ودقيق', color: '#d97706' },
    { name: 'توابل وزيوت وصوصات', description: 'زيوت قلي وصوصات وتوابل', color: '#8b5cf6' },
    { name: 'مشروبات وتغليف', description: 'مشروبات غازية وعبوات تيك أواي', color: '#06b6d4' }
  ];
  const deptIds = {};
  for (const d of depts) {
    const r = await db.prepare('INSERT INTO inventory_departments (name, description, color) VALUES (?, ?, ?)').run(d.name, d.description, d.color);
    deptIds[d.name] = Number(r.lastInsertRowid);
  }

  // 2. Suppliers
  const suppliers = [
    { name: 'شركة المراعي الطازجة للحوم', contact_person: 'أحمد العتيبي', phone: '0501234567', email: 'sales@marai-meat.example', address: 'الرياض - حي السلي', tax_number: '300112233400003', payment_terms: 'آجل 15 يوم', notes: 'مورد رئيسي للحوم والدواجن' },
    { name: 'مؤسسة خيرات الطبيعة للخضار', contact_person: 'خالد السبيعي', phone: '0559876543', email: 'orders@khairat.example', address: 'جدة - سوق الخضار المركزي', tax_number: '300445566700003', payment_terms: 'نقدي', notes: 'توريد يومي صباحي' },
    { name: 'مصنع النخبة للألبان والمخبوزات', contact_person: 'سعيد القحطاني', phone: '0543217890', email: 'b2b@elitebakery.example', address: 'الدمام - المنطقة الصناعية', tax_number: '300778899000003', payment_terms: 'تحويل بنكي', notes: 'خبز طازج يومياً وأجبان' },
    { name: 'شركة التوريدات الذهبية للزيوت والمشروبات', contact_person: 'فهد الدوسري', phone: '0567891234', email: 'supply@golden.example', address: 'الرياض - طريق الخرج', tax_number: '300998877600003', payment_terms: 'آجل 30 يوم', notes: 'مشروبات وزيوت ومواد تغليف' }
  ];
  const supIds = [];
  for (const s of suppliers) {
    const r = await db.prepare('INSERT INTO suppliers (name, contact_person, phone, email, address, tax_number, payment_terms, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      s.name, s.contact_person, s.phone, s.email, s.address, s.tax_number, s.payment_terms, s.notes
    );
    supIds.push(Number(r.lastInsertRowid));
  }

  // 3. Inventory Items + Custom Unit Conversions
  const invItems = [
    {
      sku: 'ING-001', name: 'لحم بقري مفروم طازج', dept: 'لحوم ودواجن', group: 'لحوم حمراء',
      base_unit: 'g', display_unit: 'kg', purchase_unit: 'kg', purchase_unit_factor: 1000, min_stock: 5000,
      customUnits: [{ code: 'كرتونة', name: 'كرتونة (10 كيلو)', factor: 10000 }]
    },
    {
      sku: 'ING-002', name: 'صدور دجاج فيليه', dept: 'لحوم ودواجن', group: 'دواجن',
      base_unit: 'g', display_unit: 'kg', purchase_unit: 'كرتونة', purchase_unit_factor: 12000, min_stock: 6000,
      customUnits: [{ code: 'كرتونة', name: 'كرتونة (12 كيلو)', factor: 12000 }]
    },
    {
      sku: 'ING-003', name: 'طماطم طازجة', dept: 'خضروات وفواكه', group: 'خضار طازج',
      base_unit: 'g', display_unit: 'kg', purchase_unit: 'كرتونة', purchase_unit_factor: 5000, min_stock: 4000,
      customUnits: [{ code: 'كرتونة', name: 'كرتونة (5 كيلو)', factor: 5000 }]
    },
    {
      sku: 'ING-004', name: 'خس آيسبرج', dept: 'خضروات وفواكه', group: 'ورقيات',
      base_unit: 'g', display_unit: 'kg', purchase_unit: 'kg', purchase_unit_factor: 1000, min_stock: 3000,
      customUnits: []
    },
    {
      sku: 'ING-005', name: 'بطاطس للقلي', dept: 'خضروات وفواكه', group: 'مجمدات',
      base_unit: 'g', display_unit: 'kg', purchase_unit: 'كرتونة', purchase_unit_factor: 10000, min_stock: 8000,
      customUnits: [{ code: 'كرتونة', name: 'كرتونة (10 كيلو)', factor: 10000 }, { code: 'كيس', name: 'كيس (2.5 كيلو)', factor: 2500 }]
    },
    {
      sku: 'ING-006', name: 'جبنة شيدر شرائح', dept: 'ألبان وأجبان', group: 'أجبان',
      base_unit: 'pcs', display_unit: 'pcs', purchase_unit: 'عبوة', purchase_unit_factor: 84, min_stock: 50,
      customUnits: [{ code: 'عبوة', name: 'عبوة (84 شريحة)', factor: 84 }]
    },
    {
      sku: 'ING-007', name: 'خبز بريوش برجر', dept: 'مخبوزات وحبوب', group: 'مخبوزات',
      base_unit: 'pcs', display_unit: 'pcs', purchase_unit: 'كيس', purchase_unit_factor: 24, min_stock: 60,
      customUnits: [{ code: 'كيس', name: 'كيس (24 قطعة)', factor: 24 }]
    },
    {
      sku: 'ING-008', name: 'أرز بسمتي هندي', dept: 'مخبوزات وحبوب', group: 'حبوب',
      base_unit: 'g', display_unit: 'kg', purchase_unit: 'شيكارة', purchase_unit_factor: 25000, min_stock: 10000,
      customUnits: [{ code: 'شيكارة', name: 'شيكارة (25 كيلو)', factor: 25000 }]
    },
    {
      sku: 'ING-009', name: 'زيت قلي نباتي', dept: 'توابل وزيوت وصوصات', group: 'زيوت',
      base_unit: 'ml', display_unit: 'L', purchase_unit: 'جالون', purchase_unit_factor: 5000, min_stock: 10000,
      customUnits: [{ code: 'جالون', name: 'جالون (5 لتر)', factor: 5000 }, { code: 'كرتونة', name: 'كرتونة (4 جالون)', factor: 20000 }]
    },
    {
      sku: 'ING-010', name: 'صوص شيف سري', dept: 'توابل وزيوت وصوصات', group: 'صوصات',
      base_unit: 'ml', display_unit: 'L', purchase_unit: 'جالون', purchase_unit_factor: 3785, min_stock: 3000,
      customUnits: [{ code: 'جالون', name: 'جالون (3.785 لتر)', factor: 3785 }]
    },
    {
      sku: 'ING-011', name: 'بيبسي كانز 330 مل', dept: 'مشروبات وتغليف', group: 'مشروبات غازية',
      base_unit: 'pcs', display_unit: 'pcs', purchase_unit: 'كرتونة', purchase_unit_factor: 24, min_stock: 48,
      customUnits: [{ code: 'كرتونة', name: 'كرتونة (24 علبة)', factor: 24 }]
    },
    {
      sku: 'ING-012', name: 'مياه معدنية 500 مل', dept: 'مشروبات وتغليف', group: 'مياه',
      base_unit: 'pcs', display_unit: 'pcs', purchase_unit: 'كرتونة', purchase_unit_factor: 24, min_stock: 36,
      customUnits: [{ code: 'كرتونة', name: 'كرتونة (24 زجاجة)', factor: 24 }]
    },
    {
      sku: 'ING-013', name: 'علبة تغليف برجر كرتون', dept: 'مشروبات وتغليف', group: 'مواد تغليف',
      base_unit: 'pcs', display_unit: 'pcs', purchase_unit: 'كرتونة', purchase_unit_factor: 200, min_stock: 120,
      customUnits: [{ code: 'كرتونة', name: 'كرتونة (200 علبة)', factor: 200 }]
    }
  ];

  const itemIds = {};
  for (const it of invItems) {
    const r = await db.prepare(`
      INSERT INTO inventory_items (
        sku, name, department_id, group_name, base_unit, display_unit,
        purchase_unit, purchase_unit_factor, current_stock, min_stock
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      it.sku, it.name, deptIds[it.dept], it.group, it.base_unit, it.display_unit,
      it.purchase_unit, it.purchase_unit_factor, it.min_stock
    );
    const id = Number(r.lastInsertRowid);
    itemIds[it.sku] = id;
    for (const cu of it.customUnits) {
      await db.prepare('INSERT INTO item_unit_conversions (item_id, unit_code, unit_name, factor_to_base) VALUES (?, ?, ?, ?)')
        .run(id, cu.code, cu.name, cu.factor);
    }
  }

  // Date helpers relative to today
  const dOffset = (daysAgo) => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    const pad = (v) => String(v).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  // 4. Purchase Invoices (including price variations to demonstrate price tracking!)
  await recordPurchase(db, {
    invoice_number: 'PUR-2026-001',
    supplier_id: supIds[0],
    department_id: deptIds['لحوم ودواجن'],
    invoice_date: dOffset(7),
    payment_method: 'transfer',
    payment_status: 'paid',
    notes: 'توريد أسبوعي لحوم ودواجن',
    items: [
      { item_id: itemIds['ING-001'], unit_name: 'kg', quantity: 25, unit_price: 42 },
      { item_id: itemIds['ING-002'], unit_name: 'كرتونة', quantity: 3, unit_price: 264 }
    ]
  });

  await recordPurchase(db, {
    invoice_number: 'PUR-2026-002',
    supplier_id: supIds[1],
    department_id: deptIds['خضروات وفواكه'],
    invoice_date: dOffset(5),
    payment_method: 'cash',
    payment_status: 'paid',
    notes: 'خضروات وبطاطس',
    items: [
      { item_id: itemIds['ING-003'], unit_name: 'كرتونة', quantity: 3, unit_price: 28 },
      { item_id: itemIds['ING-004'], unit_name: 'kg', quantity: 8, unit_price: 9 },
      { item_id: itemIds['ING-005'], unit_name: 'كرتونة', quantity: 4, unit_price: 75 }
    ]
  });

  await recordPurchase(db, {
    invoice_number: 'PUR-2026-003',
    supplier_id: supIds[2],
    department_id: deptIds['ألبان وأجبان'],
    invoice_date: dOffset(4),
    payment_method: 'transfer',
    payment_status: 'paid',
    notes: 'أجبان وخبز وأرز',
    items: [
      { item_id: itemIds['ING-006'], unit_name: 'عبوة', quantity: 4, unit_price: 42 },
      { item_id: itemIds['ING-007'], unit_name: 'كيس', quantity: 6, unit_price: 24 },
      { item_id: itemIds['ING-008'], unit_name: 'شيكارة', quantity: 1, unit_price: 185 }
    ]
  });

  await recordPurchase(db, {
    invoice_number: 'PUR-2026-004',
    supplier_id: supIds[3],
    department_id: deptIds['مشروبات وتغليف'],
    invoice_date: dOffset(3),
    payment_method: 'cash',
    payment_status: 'paid',
    notes: 'زيوت وصوصات ومشروبات',
    items: [
      { item_id: itemIds['ING-009'], unit_name: 'جالون', quantity: 6, unit_price: 55 },
      { item_id: itemIds['ING-010'], unit_name: 'جالون', quantity: 3, unit_price: 68 },
      { item_id: itemIds['ING-011'], unit_name: 'كرتونة', quantity: 5, unit_price: 54 },
      { item_id: itemIds['ING-012'], unit_name: 'كرتونة', quantity: 2, unit_price: 18 },
      { item_id: itemIds['ING-013'], unit_name: 'كرتونة', quantity: 1, unit_price: 90 }
    ]
  });

  // Second purchase of beef & oil at updated prices -> creates real price history delta!
  await recordPurchase(db, {
    invoice_number: 'PUR-2026-005',
    supplier_id: supIds[0],
    department_id: deptIds['لحوم ودواجن'],
    invoice_date: dOffset(1),
    payment_method: 'transfer',
    payment_status: 'paid',
    notes: 'توريد إضافي - تحديث أسعار',
    items: [
      { item_id: itemIds['ING-001'], unit_name: 'kg', quantity: 15, unit_price: 45 },
      { item_id: itemIds['ING-009'], unit_name: 'جالون', quantity: 2, unit_price: 52 }
    ]
  });

  // Reduce stock on two items (ING-012 water & ING-004 lettuce) slightly so Low Stock alerts trigger cleanly
  await recordStockMovement(db, {
    itemId: itemIds['ING-004'],
    movementType: 'manual_out',
    inputQty: 5.5,
    inputUnit: 'kg',
    baseQtyChange: -5500,
    notes: 'سحب تحضير سلطات بداية التشغيل'
  });
  await recordStockMovement(db, {
    itemId: itemIds['ING-012'],
    movementType: 'manual_out',
    inputQty: 22,
    inputUnit: 'pcs',
    baseQtyChange: -22,
    notes: 'سحب ضيافة ومطبخ'
  });

  // 5. Menu Categories & Menu Items + Recipes
  const menuCats = [
    { name: 'برجر وساندويتشات', color: '#ea580c', sort: 1 },
    { name: 'مشويات وأطباق رئيسية', color: '#dc2626', sort: 2 },
    { name: 'مقبلات وجانبية', color: '#eab308', sort: 3 },
    { name: 'مشروبات', color: '#0284c7', sort: 4 }
  ];
  const mCatIds = {};
  for (const c of menuCats) {
    const r = await db.prepare('INSERT INTO menu_categories (name, color, sort_order) VALUES (?, ?, ?)').run(c.name, c.color, c.sort);
    mCatIds[c.name] = Number(r.lastInsertRowid);
  }

  const menuDefs = [
    {
      sku: 'MNU-101', name: 'كلاسيك سماش برجر', cat: 'برجر وساندويتشات', price: 32, prep: 10,
      desc: 'شريحتا لحم بقري طازج مع جبن شيدر وصوص الشيف',
      recipe: [
        { sku: 'ING-001', qty: 180, unit: 'g', factor: 1 },
        { sku: 'ING-007', qty: 1, unit: 'pcs', factor: 1 },
        { sku: 'ING-006', qty: 2, unit: 'pcs', factor: 1 },
        { sku: 'ING-003', qty: 40, unit: 'g', factor: 1 },
        { sku: 'ING-004', qty: 25, unit: 'g', factor: 1 },
        { sku: 'ING-010', qty: 25, unit: 'ml', factor: 1 },
        { sku: 'ING-013', qty: 1, unit: 'pcs', factor: 1 }
      ]
    },
    {
      sku: 'MNU-102', name: 'دبل تشيز برجر', cat: 'برجر وساندويتشات', price: 42, prep: 12,
      desc: 'دبل لحم بقري 280 جم مع 3 شرائح جبن شيدر',
      recipe: [
        { sku: 'ING-001', qty: 280, unit: 'g', factor: 1 },
        { sku: 'ING-007', qty: 1, unit: 'pcs', factor: 1 },
        { sku: 'ING-006', qty: 3, unit: 'pcs', factor: 1 },
        { sku: 'ING-010', qty: 35, unit: 'ml', factor: 1 },
        { sku: 'ING-013', qty: 1, unit: 'pcs', factor: 1 }
      ]
    },
    {
      sku: 'MNU-103', name: 'كريسبي تشيكن برجر', cat: 'برجر وساندويتشات', price: 29, prep: 11,
      desc: 'صدر دجاج مقرمش مع خس وجبن وصوص خاص',
      recipe: [
        { sku: 'ING-002', qty: 170, unit: 'g', factor: 1 },
        { sku: 'ING-007', qty: 1, unit: 'pcs', factor: 1 },
        { sku: 'ING-006', qty: 1, unit: 'pcs', factor: 1 },
        { sku: 'ING-004', qty: 30, unit: 'g', factor: 1 },
        { sku: 'ING-009', qty: 35, unit: 'ml', factor: 1 },
        { sku: 'ING-010', qty: 25, unit: 'ml', factor: 1 },
        { sku: 'ING-013', qty: 1, unit: 'pcs', factor: 1 }
      ]
    },
    {
      sku: 'MNU-201', name: 'وجبة دجاج مشوي مع أرز', cat: 'مشويات وأطباق رئيسية', price: 48, prep: 16,
      desc: 'صدر دجاج مشوي متبل يقدم مع أرز بسمتي وسلطة',
      recipe: [
        { sku: 'ING-002', qty: 260, unit: 'g', factor: 1 },
        { sku: 'ING-008', qty: 220, unit: 'g', factor: 1 },
        { sku: 'ING-003', qty: 60, unit: 'g', factor: 1 },
        { sku: 'ING-004', qty: 40, unit: 'g', factor: 1 },
        { sku: 'ING-009', qty: 20, unit: 'ml', factor: 1 }
      ]
    },
    {
      sku: 'MNU-202', name: 'كباب لحم مشوي مع أرز', cat: 'مشويات وأطباق رئيسية', price: 58, prep: 18,
      desc: 'أسياخ لحم بقري مشوي على الفحم مع أرز بسمتي',
      recipe: [
        { sku: 'ING-001', qty: 280, unit: 'g', factor: 1 },
        { sku: 'ING-008', qty: 220, unit: 'g', factor: 1 },
        { sku: 'ING-003', qty: 70, unit: 'g', factor: 1 }
      ]
    },
    {
      sku: 'MNU-301', name: 'بطاطس مقلية مقرمشة', cat: 'مقبلات وجانبية', price: 14, prep: 6,
      desc: 'بطاطس ذهبية مقرمشة مع صوص',
      recipe: [
        { sku: 'ING-005', qty: 220, unit: 'g', factor: 1 },
        { sku: 'ING-009', qty: 30, unit: 'ml', factor: 1 },
        { sku: 'ING-010', qty: 20, unit: 'ml', factor: 1 }
      ]
    },
    {
      sku: 'MNU-302', name: 'تشيز فرايز باللحم', cat: 'مقبلات وجانبية', price: 24, prep: 8,
      desc: 'بطاطس مقلية مغطاة باللحم المفروم والجبن والصوص',
      recipe: [
        { sku: 'ING-005', qty: 240, unit: 'g', factor: 1 },
        { sku: 'ING-001', qty: 80, unit: 'g', factor: 1 },
        { sku: 'ING-006', qty: 2, unit: 'pcs', factor: 1 },
        { sku: 'ING-009', qty: 30, unit: 'ml', factor: 1 },
        { sku: 'ING-010', qty: 30, unit: 'ml', factor: 1 }
      ]
    },
    {
      sku: 'MNU-401', name: 'بيبسي بارد 330 مل', cat: 'مشروبات', price: 6, prep: 1,
      desc: 'عبوة بيبسي باردة',
      recipe: [{ sku: 'ING-011', qty: 1, unit: 'pcs', factor: 1 }]
    },
    {
      sku: 'MNU-402', name: 'مياه معدنية 500 مل', cat: 'مشروبات', price: 3, prep: 1,
      desc: 'زجاجة مياه معدنية',
      recipe: [{ sku: 'ING-012', qty: 1, unit: 'pcs', factor: 1 }]
    }
  ];

  const menuIds = {};
  for (const m of menuDefs) {
    const r = await db.prepare(`
      INSERT INTO menu_items (sku, name, category_id, selling_price, tax_rate, prep_time_min, description)
      VALUES (?, ?, ?, ?, 15, ?, ?)
    `).run(m.sku, m.name, mCatIds[m.cat], m.price, m.prep, m.desc);
    const mid = Number(r.lastInsertRowid);
    menuIds[m.sku] = mid;
    for (const ing of m.recipe) {
      await db.prepare(`
        INSERT INTO recipe_ingredients (menu_item_id, inventory_item_id, quantity, unit_name, conversion_factor)
        VALUES (?, ?, ?, ?, ?)
      `).run(mid, itemIds[ing.sku], ing.qty, ing.unit, ing.factor);
    }
  }

  // 6. Restaurant Tables
  const tables = [
    { num: 'T1', name: 'طاولة 1', zone: 'الصالة الرئيسية', cap: 4 },
    { num: 'T2', name: 'طاولة 2', zone: 'الصالة الرئيسية', cap: 4 },
    { num: 'T3', name: 'طاولة 3', zone: 'الصالة الرئيسية', cap: 2 },
    { num: 'T4', name: 'طاولة 4', zone: 'الصالة الرئيسية', cap: 6 },
    { num: 'T5', name: 'طاولة 5 (تراس)', zone: 'التراس الخارجي', cap: 4 },
    { num: 'T6', name: 'طاولة 6 (تراس)', zone: 'التراس الخارجي', cap: 4 },
    { num: 'V1', name: 'غرفة VIP 1', zone: 'قسم VIP', cap: 8 },
    { num: 'V2', name: 'غرفة VIP 2', zone: 'قسم VIP', cap: 10 }
  ];
  const tableIds = {};
  for (const t of tables) {
    const r = await db.prepare('INSERT INTO restaurant_tables (table_number, name, zone, capacity, status) VALUES (?, ?, ?, ?, ?)').run(
      t.num, t.name, t.zone, t.cap, 'available'
    );
    tableIds[t.num] = Number(r.lastInsertRowid);
  }

  // 7. Sample Completed Orders + 1 Open Dine-in Order on Table T2
  await createOrder(db, {
    order_type: 'dine_in',
    table_id: tableIds['T1'],
    discount_type: 'none',
    tax_rate: 15,
    complete_immediately: true,
    payment_method: 'cash',
    items: [
      { menu_item_id: menuIds['MNU-101'], quantity: 2 },
      { menu_item_id: menuIds['MNU-301'], quantity: 2 },
      { menu_item_id: menuIds['MNU-401'], quantity: 2 }
    ]
  });

  await createOrder(db, {
    order_type: 'takeaway',
    customer_name: 'محمد العلي',
    discount_type: 'percent',
    discount_value: 10,
    tax_rate: 15,
    complete_immediately: true,
    payment_method: 'transfer',
    items: [
      { menu_item_id: menuIds['MNU-202'], quantity: 2 },
      { menu_item_id: menuIds['MNU-401'], quantity: 2 }
    ]
  });

  await createOrder(db, {
    order_type: 'delivery',
    customer_name: 'سارة عبد الله',
    customer_phone: '0509988776',
    delivery_address: 'حي النرجس - شارع الأمير فيصل',
    delivery_fee: 15,
    tax_rate: 15,
    complete_immediately: true,
    payment_method: 'split',
    payments: [
      { method: 'cash', amount: 80, reference: '' },
      { method: 'card', amount: 79.85, reference: 'POS-9912' }
    ],
    items: [
      { menu_item_id: menuIds['MNU-102'], quantity: 2 },
      { menu_item_id: menuIds['MNU-103'], quantity: 1 },
      { menu_item_id: menuIds['MNU-302'], quantity: 1 }
    ]
  });

  // Open dine-in order on Table T2
  await createOrder(db, {
    order_type: 'dine_in',
    table_id: tableIds['T2'],
    customer_name: 'طاولة 2 - عائلات',
    tax_rate: 15,
    complete_immediately: false,
    items: [
      { menu_item_id: menuIds['MNU-201'], quantity: 2 },
      { menu_item_id: menuIds['MNU-101'], quantity: 1 },
      { menu_item_id: menuIds['MNU-301'], quantity: 1 },
      { menu_item_id: menuIds['MNU-401'], quantity: 3 }
    ]
  });

  // 8. Waste Records
  await createWasteRecord(db, {
    item_id: itemIds['ING-003'],
    quantity: 1.5,
    unit_name: 'kg',
    reason: 'تلف',
    notes: 'طماطم ناضجة زائدة غير صالحة للتقديم',
    recorded_by: 'الشيف التنفيذي'
  });

  // 9. Stocktake (1 posted daily stocktake)
  const st = await createStocktakeSession(db, {
    period_type: 'daily',
    department_id: deptIds['لحوم ودواجن'],
    notes: 'جرد يومي لقسم اللحوم والدواجن',
    created_by: 'أمين المخزن'
  });
  const stItemsUpdate = st.items.map((row, idx) => ({
    item_id: row.item_id,
    unit_name: row.unit_name,
    actual_qty: idx === 0 ? Math.max(0, Number((row.system_qty - 0.25).toFixed(2))) : row.system_qty,
    notes: idx === 0 ? 'فارق وزن طبيعي بالتنظيف' : 'مطابق'
  }));
  await updateAndPostStocktake(db, st.id, { items: stItemsUpdate, post: true });

  // 10. Operating Expenses
  const exps = [
    { cat: 'إيجار', desc: 'إيجار المطعم الشهري (حصة الأسبوع)', amt: 2500, method: 'transfer', date: dOffset(6) },
    { cat: 'رواتب وأجور', desc: 'سلف وبدلات طاقم المطبخ والكاشير', amt: 1800, method: 'transfer', date: dOffset(3) },
    { cat: 'كهرباء ومياه وغاز', desc: 'تعبئة أسطوانات غاز وفاتورة كهرباء', amt: 450, method: 'cash', date: dOffset(2) },
    { cat: 'تسويق وإعلانات', desc: 'حملة إعلانية على منصات التواصل', amt: 350, method: 'card', date: dOffset(1) }
  ];
  for (const e of exps) {
    await db.prepare('INSERT INTO expenses (category, description, amount, payment_method, expense_date) VALUES (?, ?, ?, ?, ?)')
      .run(e.cat, e.desc, e.amt, e.method, e.date);
  }

  return true;
}

module.exports = { seedIfEmpty };
