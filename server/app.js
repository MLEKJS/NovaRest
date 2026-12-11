const path = require('node:path');
const fs = require('node:fs');
const {
  STANDARD_UNITS,
  getUnitLabel,
  resolveConversionFactor,
  getAvailableUnitsForItem
} = require('./units');
const {
  round2,
  round4,
  todayLocal,
  recordStockMovement,
  calculateMenuItemCost,
  recordPurchase,
  createOrder,
  updateOpenOrder,
  checkoutOrder,
  cancelOrder,
  refundOrder,
  getOrderDetails,
  createWasteRecord,
  createStocktakeSession,
  updateAndPostStocktake,
  getStocktakeDetails,
  getFinancialReport
} = require('./services');
const {
  getUserFromToken,
  loginUser,
  logoutUser,
  listUsers,
  createUser,
  updateUser,
  deleteUser,
  canAccess,
  firstAllowedScreen,
  SCREENS,
  ROLE_DEFAULTS
} = require('./auth');
const { screenForApiPath, requiredLevelForMethod } = require('./permissions');

async function createApp(db) {
  const { createApp: createHttpApp } = require('./miniHttp');
  const app = createHttpApp();

  const asyncRoute = (fn) => (req, res) => {
    Promise.resolve()
      .then(() => fn(req, res))
      .catch((err) => {
        if (!res.writableEnded) {
          res.status(400).json({ error: err.message || 'حدث خطأ غير متوقع' });
        }
      });
  };

  function extractToken(req) {
    const header = req.headers.authorization || '';
    if (header.startsWith('Bearer ')) return header.slice(7).trim();
    return req.headers['x-auth-token'] || req.query.token || null;
  }

  app.use('/api', async (req, res, next) => {
    const fullPath = req.originalUrl.split('?')[0];
    const isPublic =
      fullPath === '/api/health' ||
      fullPath === '/api/auth/login' ||
      req.path === '/health' ||
      req.path === '/auth/login';
    if (isPublic) {
      return next();
    }
    try {
      const token = extractToken(req);
      const user = await getUserFromToken(db, token);
      if (!user) {
        return res.status(401).json({ error: 'unauthorized', message: 'يجب تسجيل الدخول' });
      }
      req.user = user;
      req.authToken = token;
      next();
    } catch (err) {
      return res.status(401).json({ error: 'unauthorized', message: err.message || 'يجب تسجيل الدخول' });
    }
  });

  // Permission gate for API (skip auth routes)
  app.use('/api', (req, res, next) => {
    const fullPath = req.originalUrl.split('?')[0];
    if (
      fullPath === '/api/health' ||
      fullPath === '/api/auth/login' ||
      fullPath === '/api/auth/logout' ||
      fullPath === '/api/auth/me' ||
      req.path === '/health' ||
      req.path.startsWith('/auth/')
    ) {
      return next();
    }
    if (!req.user) return next();
    const screen = screenForApiPath(req.method, fullPath);
    if (!screen) return next();
    const need = requiredLevelForMethod(req.method);
    if (!canAccess(req.user.permissions, screen, need)) {
      return res.status(403).json({
        error: 'forbidden',
        message: 'ليس لديك صلاحية لتنفيذ هذه العملية',
        screen,
        need
      });
    }
    next();
  });

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, time: new Date().toISOString(), brand: 'Nova POS' });
  });

  const loginFails = new Map();
  const LOGIN_LOCK_MS = 15 * 60 * 1000;
  app.post('/api/auth/login', asyncRoute(async (req, res) => {
    const body = req.body || {};
    const username = body.username || body.user || body.email || '';
    const password = body.password || body.pass || '';
    if (!String(username).trim() || password === '' || password == null) {
      return res.status(400).json({ error: 'missing_fields', message: 'اسم المستخدم وكلمة المرور مطلوبان', debug: { bodyKeys: Object.keys(body || {}) } });
    }
    const ip = req.ip || 'unknown';
    const keys = [[`u|${ip}|${String(username).toLowerCase().slice(0, 60)}`, 8], [`i|${ip}`, 30]];
    const nowMs = Date.now();
    for (const [k] of keys) {
      const r = loginFails.get(k);
      if (r && r.until > nowMs) {
        return res.status(429).json({ error: 'too_many_attempts', message: `محاولات دخول كثيرة. حاول بعد ${Math.ceil((r.until - nowMs) / 60000)} دقيقة` });
      }
    }
    const result = await loginUser(db, username, password);
    if (result.error) {
      if (loginFails.size > 5000) loginFails.clear();
      for (const [k, max] of keys) {
        let r = loginFails.get(k);
        if (!r || r.reset < nowMs) r = { n: 0, reset: nowMs + LOGIN_LOCK_MS, until: 0 };
        r.n += 1;
        if (r.n >= max) r.until = nowMs + LOGIN_LOCK_MS;
        loginFails.set(k, r);
      }
      return res.status(401).json({ error: 'invalid_credentials', message: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }
    loginFails.delete(keys[0][0]);
    res.json(result);
  }));

  app.get('/api/auth/me', asyncRoute(async (req, res) => {
    res.json({ user: req.user });
  }));

  app.post('/api/auth/logout', asyncRoute(async (req, res) => {
    await logoutUser(db, req.authToken);
    res.json({ ok: true });
  }));

  app.get('/api/permissions/meta', asyncRoute(async (req, res) => {
    res.json({ screens: SCREENS, roles: Object.keys(ROLE_DEFAULTS), role_defaults: ROLE_DEFAULTS });
  }));

  app.get('/api/users', asyncRoute(async (req, res) => {
    if (!canAccess(req.user.permissions, 'users', 'view')) {
      return res.status(403).json({ error: 'forbidden', message: 'ليس لديك صلاحية إدارة المستخدمين' });
    }
    res.json({ users: await listUsers(db) });
  }));

  app.post('/api/users', asyncRoute(async (req, res) => {
    if (!canAccess(req.user.permissions, 'users', 'edit')) {
      return res.status(403).json({ error: 'forbidden', message: 'ليس لديك صلاحية إضافة مستخدمين' });
    }
    const user = await createUser(db, req.body || {});
    res.json({ user });
  }));

  app.put('/api/users/:id', asyncRoute(async (req, res) => {
    if (!canAccess(req.user.permissions, 'users', 'edit')) {
      return res.status(403).json({ error: 'forbidden', message: 'ليس لديك صلاحية تعديل المستخدمين' });
    }
    const user = await updateUser(db, req.params.id, req.body || {});
    res.json({ user });
  }));

  app.delete('/api/users/:id', asyncRoute(async (req, res) => {
    if (!canAccess(req.user.permissions, 'users', 'edit')) {
      return res.status(403).json({ error: 'forbidden', message: 'ليس لديك صلاحية حذف المستخدمين' });
    }
    res.json(await deleteUser(db, req.params.id, req.user.id));
  }));

  // Dashboard summary
  app.get('/api/dashboard', asyncRoute(async (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const monthStart = today.slice(0, 8) + '01';

    const salesToday = await db.prepare(`
      SELECT COALESCE(SUM(total_amount),0) AS sales,
             COUNT(*) AS orders_count,
             COALESCE(SUM(total_amount - COALESCE(total_cost,0)),0) AS profit
      FROM orders
      WHERE status = 'completed' AND CAST(created_at AS TEXT) LIKE ?
    `).get(today + '%');

    const salesMonth = await db.prepare(`
      SELECT COALESCE(SUM(total_amount),0) AS sales,
             COALESCE(SUM(total_amount - COALESCE(total_cost,0)),0) AS profit
      FROM orders
      WHERE status = 'completed' AND CAST(created_at AS TEXT) >= ?
    `).get(monthStart);

    const purchasesMonth = await db.prepare(`
      SELECT COALESCE(SUM(total_amount),0) AS total
      FROM purchase_invoices
      WHERE invoice_date >= ?
    `).get(monthStart);

    const lowStockItems = await db.prepare(`
      SELECT id, name, current_stock, min_stock, base_unit
      FROM inventory_items
      WHERE CAST(is_active AS INTEGER) = 1 AND current_stock <= min_stock
      ORDER BY current_stock ASC
      LIMIT 20
    `).all();

    const tables = await db.prepare('SELECT status FROM restaurant_tables').all();

    const recentOrders = await db.prepare(`
      SELECT o.id, o.invoice_number, o.order_type, o.status, o.total_amount, o.created_at, rt.name AS table_name
      FROM orders o
      LEFT JOIN restaurant_tables rt ON rt.id = o.table_id
      ORDER BY o.id DESC LIMIT 8
    `).all();

    const invValRow = await db.prepare(`
      SELECT COALESCE(SUM(current_stock * avg_cost_per_base), 0) AS val
      FROM inventory_items WHERE CAST(is_active AS INTEGER) = 1
    `).get();

    const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

    res.json({
      today,
      today_sales: round2(salesToday && salesToday.sales),
      today_orders: Number(salesToday && salesToday.orders_count) || 0,
      today_profit: round2(salesToday && salesToday.profit),
      month_sales: round2(salesMonth && salesMonth.sales),
      month_profit: round2(salesMonth && salesMonth.profit),
      month_purchases: round2(purchasesMonth && purchasesMonth.total),
      inventory_value: round2(invValRow && invValRow.val),
      low_stock_count: lowStockItems.length,
      low_stock_items: lowStockItems,
      tables_summary: {
        total: tables.length,
        occupied: tables.filter((x) => x.status === 'occupied').length,
        available: tables.filter((x) => x.status === 'available').length
      },
      recent_orders: recentOrders
    });
  }));

  // Units & Converter & Converter
  app.get('/api/units', asyncRoute(async (req, res) => {
    res.json({ units: STANDARD_UNITS });
  }));

  app.post('/api/units/convert', asyncRoute(async (req, res) => {
    const { item_id, quantity, from_unit, to_unit } = req.body;
    const qty = Number(quantity);
    if (Number.isNaN(qty)) throw new Error('الكمية غير صالحة');

    if (item_id) {
      const item = await db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(item_id);
      if (!item) throw new Error('الصنف غير موجود');
      const fFrom = await resolveConversionFactor(db, item, from_unit);
      const fTo = await resolveConversionFactor(db, item, to_unit);
      const result = round4((qty * fFrom) / fTo);
      return res.json({
        quantity: qty,
        from_unit,
        to_unit,
        result,
        base_unit: item.base_unit,
        base_quantity: round4(qty * fFrom)
      });
    }

    const fakeItem = { id: -1, base_unit: from_unit, purchase_unit: '', purchase_unit_factor: 1 };
    const { findStandardUnit } = require('./units');
    const uFrom = findStandardUnit(from_unit);
    const uTo = findStandardUnit(to_unit);
    if (!uFrom || !uTo || uFrom.family !== uTo.family) {
      throw new Error('لا يمكن التحويل بين وحدتين من عائلات قياس مختلفة بدون تحديد الصنف');
    }
    const result = round4((qty * uFrom.toBase) / uTo.toBase);
    res.json({ quantity: qty, from_unit, to_unit, result });
  }));

  // Departments
  app.get('/api/departments', asyncRoute(async (req, res) => {
    const rows = await db.prepare(`
      SELECT d.*, COUNT(ii.id) AS items_count
      FROM inventory_departments d
      LEFT JOIN inventory_items ii ON ii.department_id = d.id AND ii.is_active = 1
      GROUP BY d.id
      ORDER BY d.id
    `).all();
    res.json(rows);
  }));

  app.post('/api/departments', asyncRoute(async (req, res) => {
    const { name, description = '', color = '#2563eb' } = req.body;
    if (!name) throw new Error('اسم القسم مطلوب');
    const r = await db.prepare('INSERT INTO inventory_departments (name, description, color) VALUES (?, ?, ?)').run(name, description, color);
    res.status(201).json(await db.prepare('SELECT * FROM inventory_departments WHERE id = ?').get(r.lastInsertRowid));
  }));

  app.put('/api/departments/:id', asyncRoute(async (req, res) => {
    const { name, description = '', color = '#2563eb' } = req.body;
    await db.prepare('UPDATE inventory_departments SET name = ?, description = ?, color = ? WHERE id = ?').run(name, description, color, req.params.id);
    res.json(await db.prepare('SELECT * FROM inventory_departments WHERE id = ?').get(req.params.id));
  }));

  app.delete('/api/departments/:id', asyncRoute(async (req, res) => {
    await db.prepare('DELETE FROM inventory_departments WHERE id = ?').run(req.params.id);
    res.json({ deleted: true });
  }));

  // Suppliers
  app.get('/api/suppliers', asyncRoute(async (req, res) => {
    const rows = await db.prepare(`
      SELECT s.*,
        COUNT(pi.id) AS invoices_count,
        COALESCE(SUM(pi.total_amount), 0) AS total_purchased
      FROM suppliers s
      LEFT JOIN purchase_invoices pi ON pi.supplier_id = s.id
      GROUP BY s.id
      ORDER BY s.id DESC
    `).all();
    res.json(rows);
  }));

  app.post('/api/suppliers', asyncRoute(async (req, res) => {
    const { name, contact_person = '', phone = '', email = '', address = '', tax_number = '', payment_terms = 'نقدي', notes = '' } = req.body;
    if (!name) throw new Error('اسم المورد مطلوب');
    const r = await db.prepare(`
      INSERT INTO suppliers (name, contact_person, phone, email, address, tax_number, payment_terms, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(name, contact_person, phone, email, address, tax_number, payment_terms, notes);
    res.status(201).json(await db.prepare('SELECT * FROM suppliers WHERE id = ?').get(r.lastInsertRowid));
  }));

  app.put('/api/suppliers/:id', asyncRoute(async (req, res) => {
    const { name, contact_person = '', phone = '', email = '', address = '', tax_number = '', payment_terms = 'نقدي', notes = '' } = req.body;
    await db.prepare(`
      UPDATE suppliers SET name = ?, contact_person = ?, phone = ?, email = ?, address = ?, tax_number = ?, payment_terms = ?, notes = ?
      WHERE id = ?
    `).run(name, contact_person, phone, email, address, tax_number, payment_terms, notes, req.params.id);
    res.json(await db.prepare('SELECT * FROM suppliers WHERE id = ?').get(req.params.id));
  }));

  app.delete('/api/suppliers/:id', asyncRoute(async (req, res) => {
    await db.prepare('DELETE FROM suppliers WHERE id = ?').run(req.params.id);
    res.json({ deleted: true });
  }));

  // Inventory Items
  async function enrichInventoryItem(database, it) {
    const dispFactor = await resolveConversionFactor(database, it, it.display_unit);
    const displayStock = round4(Number(it.current_stock) / dispFactor);
    const displayMin = round4(Number(it.min_stock) / dispFactor);
    const avgCostDisplay = round2(Number(it.avg_cost_per_base) * dispFactor);
    const stockValue = round2(Number(it.current_stock) * Number(it.avg_cost_per_base));
    const availableUnits = await getAvailableUnitsForItem(database, it);

    return {
      ...it,
      base_unit_label: getUnitLabel(it.base_unit),
      display_unit_label: getUnitLabel(it.display_unit),
      purchase_unit_label: getUnitLabel(it.purchase_unit),
      display_stock: displayStock,
      display_min_stock: displayMin,
      avg_cost_display: avgCostDisplay,
      stock_value: stockValue,
      is_low_stock: Number(it.current_stock) <= Number(it.min_stock),
      available_units: availableUnits
    };
  }

  app.get('/api/inventory', asyncRoute(async (req, res) => {
    const { department_id, low_stock, search } = req.query;
    let sql = `
      SELECT ii.*, d.name AS department_name, d.color AS department_color
      FROM inventory_items ii
      LEFT JOIN inventory_departments d ON d.id = ii.department_id
      WHERE ii.is_active = 1
    `;
    const params = [];
    if (department_id) {
      sql += ' AND ii.department_id = ?';
      params.push(Number(department_id));
    }
    if (low_stock === 'true') {
      sql += ' AND ii.current_stock <= ii.min_stock';
    }
    if (search) {
      sql += ' AND (ii.name LIKE ? OR ii.sku LIKE ? OR ii.group_name LIKE ?)';
      const q = `%${search}%`;
      params.push(q, q, q);
    }
    sql += ' ORDER BY d.name, ii.name';
    const rawItems = await db.prepare(sql).all(...params);
    const items = [];
    for (const it of rawItems) {
      items.push(await enrichInventoryItem(db, it));
    }
    res.json(items);
  }));

  app.post('/api/inventory', asyncRoute(async (req, res) => {
    const {
      sku,
      name,
      department_id = null,
      group_name = 'عام',
      base_unit = 'g',
      display_unit = 'kg',
      purchase_unit = 'kg',
      purchase_unit_factor = 1000,
      min_stock_display = 0,
      opening_stock_display = 0,
      opening_unit_cost_display = 0,
      custom_units = []
    } = req.body;

    if (!name) throw new Error('اسم الصنف مطلوب');
    const finalSku = sku || `ING-${Date.now().toString().slice(-5)}`;

    const fakeItem = { id: -1, base_unit, display_unit, purchase_unit, purchase_unit_factor };
    const dispFactor = await resolveConversionFactor(db, fakeItem, display_unit);
    const minBase = round4(Number(min_stock_display || 0) * dispFactor);
    const openBase = round4(Number(opening_stock_display || 0) * dispFactor);
    const avgCostBase = dispFactor > 0 ? round4(Number(opening_unit_cost_display || 0) / dispFactor) : 0;

    const r = await db.prepare(`
      INSERT INTO inventory_items (
        sku, name, department_id, group_name, base_unit, display_unit,
        purchase_unit, purchase_unit_factor, current_stock, min_stock, avg_cost_per_base, last_cost_per_base
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
    `).run(
      finalSku, name, department_id || null, group_name, base_unit, display_unit,
      purchase_unit, Number(purchase_unit_factor || 1), minBase, avgCostBase, avgCostBase
    );

    const itemId = Number(r.lastInsertRowid);
    if (Array.isArray(custom_units)) {
      for (const cu of custom_units) {
        if (cu.unit_name && cu.factor_to_base > 0) {
          await db.prepare('INSERT OR REPLACE INTO item_unit_conversions (item_id, unit_code, unit_name, factor_to_base) VALUES (?, ?, ?, ?)')
            .run(itemId, cu.unit_code || cu.unit_name, cu.unit_name, Number(cu.factor_to_base));
        }
      }
    }

    if (openBase > 0) {
      await recordStockMovement(db, {
        itemId,
        movementType: 'opening',
        inputQty: Number(opening_stock_display),
        inputUnit: display_unit,
        baseQtyChange: openBase,
        unitCost: avgCostBase,
        notes: 'رصيد افتتاحي'
      });
    }

    const created = await db.prepare(`
      SELECT ii.*, d.name AS department_name
      FROM inventory_items ii LEFT JOIN inventory_departments d ON d.id = ii.department_id
      WHERE ii.id = ?
    `).get(itemId);
    res.status(201).json(await enrichInventoryItem(db, created));
  }));

  app.put('/api/inventory/:id', asyncRoute(async (req, res) => {
    const existing = await db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(req.params.id);
    if (!existing) throw new Error('الصنف غير موجود');

    const {
      name = existing.name,
      department_id = existing.department_id,
      group_name = existing.group_name,
      display_unit = existing.display_unit,
      purchase_unit = existing.purchase_unit,
      purchase_unit_factor = existing.purchase_unit_factor,
      min_stock_display
    } = req.body;

    let minBase = existing.min_stock;
    if (min_stock_display !== undefined) {
      const dispFactor = await resolveConversionFactor(db, { ...existing, display_unit }, display_unit);
      minBase = round4(Number(min_stock_display) * dispFactor);
    }

    await db.prepare(`
      UPDATE inventory_items
      SET name = ?, department_id = ?, group_name = ?, display_unit = ?,
          purchase_unit = ?, purchase_unit_factor = ?, min_stock = ?
      WHERE id = ?
    `).run(name, department_id || null, group_name, display_unit, purchase_unit, Number(purchase_unit_factor), minBase, existing.id);

    const updated = await db.prepare(`
      SELECT ii.*, d.name AS department_name
      FROM inventory_items ii LEFT JOIN inventory_departments d ON d.id = ii.department_id
      WHERE ii.id = ?
    `).get(existing.id);
    res.json(await enrichInventoryItem(db, updated));
  }));

  app.delete('/api/inventory/:id', asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    const refs =
      await db.prepare('SELECT COUNT(*) AS c FROM purchase_items WHERE item_id = ?').get(id).c +
      (await db.prepare('SELECT COUNT(*) AS c FROM recipe_ingredients WHERE inventory_item_id = ?').get(id)).c;
    if (refs > 0) {
      await db.prepare('UPDATE inventory_items SET is_active = 0 WHERE id = ?').run(id);
      return res.json({ deleted: true, archived: true });
    }
    await db.prepare('DELETE FROM inventory_items WHERE id = ?').run(id);
    res.json({ deleted: true, archived: false });
  }));

  app.post('/api/inventory/:id/conversions', asyncRoute(async (req, res) => {
    const { unit_name, unit_code, factor_to_base } = req.body;
    if (!unit_name || !(Number(factor_to_base) > 0)) {
      throw new Error('اسم الوحدة ومعامل التحويل مطلوبان');
    }
    await db.prepare('INSERT OR REPLACE INTO item_unit_conversions (item_id, unit_code, unit_name, factor_to_base) VALUES (?, ?, ?, ?)')
      .run(req.params.id, unit_code || unit_name, unit_name, Number(factor_to_base));
    const item = await db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(req.params.id);
    res.json(await enrichInventoryItem(db, item));
  }));

  app.post('/api/inventory/:id/adjust', asyncRoute(async (req, res) => {
    const { direction = 'in', quantity, unit_name, notes = 'تسوية يدوية' } = req.body;
    const item = await db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(req.params.id);
    if (!item) throw new Error('الصنف غير موجود');
    const qty = Number(quantity);
    if (!(qty > 0)) throw new Error('الكمية يجب أن تكون أكبر من صفر');
    const unit = unit_name || item.display_unit;
    const factor = await resolveConversionFactor(db, item, unit);
    const baseQty = round4(qty * factor);
    const signed = direction === 'out' ? -baseQty : baseQty;

    await recordStockMovement(db, {
      itemId: item.id,
      movementType: direction === 'out' ? 'manual_out' : 'manual_in',
      inputQty: qty,
      inputUnit: unit,
      baseQtyChange: signed,
      notes
    });

    const updated = await db.prepare(`
      SELECT ii.*, d.name AS department_name
      FROM inventory_items ii LEFT JOIN inventory_departments d ON d.id = ii.department_id
      WHERE ii.id = ?
    `).get(item.id);
    res.json(await enrichInventoryItem(db, updated));
  }));

  app.get('/api/stock-movements', asyncRoute(async (req, res) => {
    const { item_id, movement_type, limit = 150 } = req.query;
    let sql = `
      SELECT sm.*, ii.name AS item_name, ii.base_unit, ii.display_unit
      FROM stock_movements sm
      JOIN inventory_items ii ON ii.id = sm.item_id
      WHERE 1=1
    `;
    const params = [];
    if (item_id) {
      sql += ' AND sm.item_id = ?';
      params.push(Number(item_id));
    }
    if (movement_type) {
      sql += ' AND sm.movement_type = ?';
      params.push(movement_type);
    }
    sql += ' ORDER BY sm.id DESC LIMIT ?';
    params.push(Number(limit));
    const rows = (await db.prepare(sql).all(...params)).map((r) => ({
      ...r,
      input_unit_label: getUnitLabel(r.input_unit),
      base_unit_label: getUnitLabel(r.base_unit)
    }));
    res.json(rows);
  }));

  app.get('/api/waste', asyncRoute(async (req, res) => {
    const rowsRaw = await db.prepare(`
      SELECT wr.*, ii.name AS item_name, d.name AS department_name
      FROM waste_records wr
      JOIN inventory_items ii ON ii.id = wr.item_id
      LEFT JOIN inventory_departments d ON d.id = ii.department_id
      ORDER BY wr.id DESC
    `).all();
    const rows = rowsRaw.map((r) => ({ ...r, unit_label: getUnitLabel(r.unit_name) }));
    res.json(rows);
  }));

  app.post('/api/waste', asyncRoute(async (req, res) => {
    const record = await createWasteRecord(db, req.body);
    res.status(201).json(record);
  }));

  // Purchases & Price Tracking
  app.get('/api/purchases', asyncRoute(async (req, res) => {
    const { department_id, supplier_id } = req.query;
    let sql = `
      SELECT p.*, s.name AS supplier_name, d.name AS department_name
      FROM purchase_invoices p
      LEFT JOIN suppliers s ON s.id = p.supplier_id
      LEFT JOIN inventory_departments d ON d.id = p.department_id
      WHERE 1=1
    `;
    const params = [];
    if (department_id) {
      sql += ' AND p.department_id = ?';
      params.push(Number(department_id));
    }
    if (supplier_id) {
      sql += ' AND p.supplier_id = ?';
      params.push(Number(supplier_id));
    }
    sql += ' ORDER BY p.id DESC';
    const invoiceRows = await db.prepare(sql).all(...params);
    const invoices = [];
    for (const inv of invoiceRows) {
      const itemRows = await db.prepare(`
        SELECT pi.*, ii.name AS item_name, d.name AS department_name
        FROM purchase_items pi
        JOIN inventory_items ii ON ii.id = pi.item_id
        LEFT JOIN inventory_departments d ON d.id = pi.department_id
        WHERE pi.purchase_id = ?
      `).all(inv.id);
      const items = itemRows.map((it) => ({ ...it, unit_label: getUnitLabel(it.unit_name) }));
      invoices.push({ ...inv, items });
    }
    res.json(invoices);
  }));

  app.post('/api/purchases', asyncRoute(async (req, res) => {
    const created = await recordPurchase(db, req.body);
    res.status(201).json(created);
  }));

  app.get('/api/price-history', asyncRoute(async (req, res) => {
    const { item_id } = req.query;
    let sql = `
      SELECT pph.*, ii.name AS item_name, ii.base_unit, s.name AS supplier_name, inv.invoice_number
      FROM purchase_price_history pph
      JOIN inventory_items ii ON ii.id = pph.item_id
      LEFT JOIN suppliers s ON s.id = pph.supplier_id
      LEFT JOIN purchase_invoices inv ON inv.id = pph.purchase_id
      WHERE 1=1
    `;
    const params = [];
    if (item_id) {
      sql += ' AND pph.item_id = ?';
      params.push(Number(item_id));
    }
    sql += ' ORDER BY pph.id DESC LIMIT 100';
    const rows = (await db.prepare(sql).all(...params)).map((r) => ({
      ...r,
      unit_label: getUnitLabel(r.unit_name),
      base_unit_label: getUnitLabel(r.base_unit)
    }));
    res.json(rows);
  }));

  // Menu Categories & Items + Recipes
  app.get('/api/menu-categories', asyncRoute(async (req, res) => {
    res.json(await db.prepare('SELECT * FROM menu_categories ORDER BY sort_order, id').all());
  }));

  app.post('/api/menu-categories', asyncRoute(async (req, res) => {
    const { name, color = '#ea580c', sort_order = 0 } = req.body;
    if (!name) throw new Error('اسم التصنيف مطلوب');
    const r = await db.prepare('INSERT INTO menu_categories (name, color, sort_order) VALUES (?, ?, ?)').run(name, color, sort_order);
    res.status(201).json(await db.prepare('SELECT * FROM menu_categories WHERE id = ?').get(r.lastInsertRowid));
  }));

  app.put('/api/menu-categories/:id', asyncRoute(async (req, res) => {
    const existing = await db.prepare('SELECT * FROM menu_categories WHERE id = ?').get(req.params.id);
    if (!existing) throw new Error('التصنيف غير موجود');
    const { name = existing.name, color = existing.color, sort_order = existing.sort_order } = req.body;
    await db.prepare('UPDATE menu_categories SET name = ?, color = ?, sort_order = ? WHERE id = ?')
      .run(name, color, Number(sort_order), existing.id);
    res.json(await db.prepare('SELECT * FROM menu_categories WHERE id = ?').get(existing.id));
  }));

  app.delete('/api/menu-categories/:id', asyncRoute(async (req, res) => {
    await db.prepare('DELETE FROM menu_categories WHERE id = ?').run(req.params.id);
    res.json({ deleted: true });
  }));

  app.get('/api/menu-items', asyncRoute(async (req, res) => {
    const rows = await db.prepare(`
      SELECT mi.*, mc.name AS category_name, mc.color AS category_color
      FROM menu_items mi
      LEFT JOIN menu_categories mc ON mc.id = mi.category_id
      ORDER BY mc.sort_order, mi.id
    `).all();
    const enriched = await Promise.all(rows.map(async (r) => {
      const costInfo = await calculateMenuItemCost(db, r.id);
      return { ...r, ...costInfo };
    }));
    res.json(enriched);
  }));

  app.post('/api/menu-items', asyncRoute(async (req, res) => {
    const { sku, name, category_id, selling_price, tax_rate = 15, prep_time_min = 10, description = '', ingredients = [] } = req.body;
    if (!name) throw new Error('اسم الوجبة مطلوب');
    const finalSku = sku || `MNU-${Date.now().toString().slice(-5)}`;
    const r = await db.prepare(`
      INSERT INTO menu_items (sku, name, category_id, selling_price, tax_rate, prep_time_min, description)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(finalSku, name, category_id || null, Number(selling_price || 0), Number(tax_rate), Number(prep_time_min), description);
    const menuItemId = Number(r.lastInsertRowid);

    for (const ing of ingredients) {
      const invItem = await db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(ing.inventory_item_id);
      if (!invItem) continue;
      const unit = ing.unit_name || invItem.base_unit;
      const factor = await resolveConversionFactor(db, invItem, unit);
      await db.prepare(`
        INSERT INTO recipe_ingredients (menu_item_id, inventory_item_id, quantity, unit_name, conversion_factor, notes)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(menuItemId, invItem.id, Number(ing.quantity), unit, factor, ing.notes || '');
    }

    res.status(201).json(await calculateMenuItemCost(db, menuItemId));
  }));

  app.put('/api/menu-items/:id', asyncRoute(async (req, res) => {
    const existing = await db.prepare('SELECT * FROM menu_items WHERE id = ?').get(req.params.id);
    if (!existing) throw new Error('الصنف غير موجود');
    const {
      name = existing.name,
      category_id = existing.category_id,
      selling_price = existing.selling_price,
      tax_rate = existing.tax_rate,
      prep_time_min = existing.prep_time_min,
      is_available = existing.is_available,
      description = existing.description,
      ingredients
    } = req.body;

    await db.prepare(`
      UPDATE menu_items SET name = ?, category_id = ?, selling_price = ?, tax_rate = ?, prep_time_min = ?, is_available = ?, description = ?
      WHERE id = ?
    `).run(name, category_id, Number(selling_price), Number(tax_rate), Number(prep_time_min), is_available ? 1 : 0, description, existing.id);

    if (Array.isArray(ingredients)) {
      await db.prepare('DELETE FROM recipe_ingredients WHERE menu_item_id = ?').run(existing.id);
      for (const ing of ingredients) {
        const invItem = await db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(ing.inventory_item_id);
        if (!invItem) continue;
        const unit = ing.unit_name || invItem.base_unit;
        const factor = await resolveConversionFactor(db, invItem, unit);
        await db.prepare(`
          INSERT INTO recipe_ingredients (menu_item_id, inventory_item_id, quantity, unit_name, conversion_factor, notes)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(existing.id, invItem.id, Number(ing.quantity), unit, factor, ing.notes || '');
      }
    }

    res.json(await calculateMenuItemCost(db, existing.id));
  }));

  app.delete('/api/menu-items/:id', asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    const used = (await db.prepare('SELECT COUNT(*) AS c FROM order_items WHERE menu_item_id = ?').get(id)).c;
    if (used > 0) {
      await db.prepare('UPDATE menu_items SET is_available = 0 WHERE id = ?').run(id);
      return res.json({ deleted: true, archived: true });
    }
    await db.prepare('DELETE FROM menu_items WHERE id = ?').run(id);
    res.json({ deleted: true, archived: false });
  }));

  // Tables
  app.get('/api/tables', asyncRoute(async (req, res) => {
    const rows = await db.prepare(`
      SELECT rt.*, o.invoice_number AS current_invoice, o.total_amount AS current_total, o.created_at AS order_started_at
      FROM restaurant_tables rt
      LEFT JOIN orders o ON o.id = rt.current_order_id
      ORDER BY rt.id
    `).all();
    res.json(rows);
  }));

  app.post('/api/tables', asyncRoute(async (req, res) => {
    const { table_number, name, zone = 'الصالة الرئيسية', capacity = 4 } = req.body;
    if (!table_number || !name) throw new Error('رقم واسم الطاولة مطلوبان');
    const r = await db.prepare('INSERT INTO restaurant_tables (table_number, name, zone, capacity, status) VALUES (?, ?, ?, ?, ?)')
      .run(table_number, name, zone, Number(capacity), 'available');
    res.status(201).json(await db.prepare('SELECT * FROM restaurant_tables WHERE id = ?').get(r.lastInsertRowid));
  }));

  app.put('/api/tables/:id', asyncRoute(async (req, res) => {
    const existing = await db.prepare('SELECT * FROM restaurant_tables WHERE id = ?').get(req.params.id);
    if (!existing) throw new Error('الطاولة غير موجودة');
    const {
      table_number = existing.table_number,
      name = existing.name,
      zone = existing.zone,
      capacity = existing.capacity,
      status = existing.status
    } = req.body;
    await db.prepare('UPDATE restaurant_tables SET table_number = ?, name = ?, zone = ?, capacity = ?, status = ? WHERE id = ?')
      .run(table_number, name, zone, Number(capacity), status, existing.id);
    res.json(await db.prepare('SELECT * FROM restaurant_tables WHERE id = ?').get(existing.id));
  }));

  app.delete('/api/tables/:id', asyncRoute(async (req, res) => {
    const existing = await db.prepare('SELECT * FROM restaurant_tables WHERE id = ?').get(req.params.id);
    if (!existing) throw new Error('الطاولة غير موجودة');
    if (existing.status === 'occupied') throw new Error('لا يمكن حذف طاولة مشغولة بطلب مفتوح');
    await db.prepare('UPDATE orders SET table_id = NULL WHERE table_id = ?').run(existing.id);
    await db.prepare('DELETE FROM restaurant_tables WHERE id = ?').run(existing.id);
    res.json({ deleted: true });
  }));

  // Orders & POS
  app.get('/api/orders', asyncRoute(async (req, res) => {
    const { status, order_type, from, to, has_discount } = req.query;
    let sql = `
      SELECT o.*, rt.name AS table_name, rt.table_number
      FROM orders o
      LEFT JOIN restaurant_tables rt ON rt.id = o.table_id
      WHERE 1=1
    `;
    const params = [];
    if (status) {
      sql += ' AND o.status = ?';
      params.push(status);
    }
    if (order_type) {
      sql += ' AND o.order_type = ?';
      params.push(order_type);
    }
    if (from && to) {
      sql += ' AND substr(o.created_at, 1, 10) BETWEEN ? AND ?';
      params.push(from, to);
    }
    if (has_discount === 'true') {
      sql += ' AND o.discount_amount > 0';
    }
    sql += ' ORDER BY o.id DESC LIMIT 200';
    const orderRows = await db.prepare(sql).all(...params);
    const orders = [];
    for (const o of orderRows) {
      const items = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(o.id);
      const payments = await db.prepare('SELECT * FROM order_payments WHERE order_id = ?').all(o.id);
      orders.push({ ...o, items, payments });
    }
    res.json(orders);
  }));

  app.get('/api/orders/:id', asyncRoute(async (req, res) => {
    const order = await getOrderDetails(db, Number(req.params.id));
    if (!order) return res.status(404).json({ error: 'الطلب غير موجود' });
    res.json(order);
  }));

  app.post('/api/orders', asyncRoute(async (req, res) => {
    const order = await createOrder(db, req.body);
    res.status(201).json(order);
  }));

  app.put('/api/orders/:id', asyncRoute(async (req, res) => {
    const order = await updateOpenOrder(db, Number(req.params.id), req.body);
    res.json(order);
  }));

  app.post('/api/orders/:id/checkout', asyncRoute(async (req, res) => {
    const order = await checkoutOrder(db, Number(req.params.id), req.body);
    res.json(order);
  }));

  app.post('/api/orders/:id/cancel', asyncRoute(async (req, res) => {
    const order = await cancelOrder(db, Number(req.params.id), req.body.reason);
    res.json(order);
  }));

  app.post('/api/orders/:id/refund', asyncRoute(async (req, res) => {
    const order = await refundOrder(db, Number(req.params.id), req.body);
    res.json(order);
  }));

  // Stocktakes
  app.get('/api/stocktakes', asyncRoute(async (req, res) => {
    const stocktakeRows = await db.prepare(`SELECT * FROM stocktakes ORDER BY id DESC`).all();
    const detailed = [];
    for (const s of stocktakeRows) {
      detailed.push(await getStocktakeDetails(db, s.id));
    }
    res.json(detailed);
  }));

  app.get('/api/stocktakes/:id', asyncRoute(async (req, res) => {
    const st = await getStocktakeDetails(db, Number(req.params.id));
    if (!st) return res.status(404).json({ error: 'جلسة الجرد غير موجودة' });
    res.json(st);
  }));

  app.post('/api/stocktakes', asyncRoute(async (req, res) => {
    const st = await createStocktakeSession(db, req.body);
    res.status(201).json(st);
  }));

  app.put('/api/stocktakes/:id', asyncRoute(async (req, res) => {
    const st = await updateAndPostStocktake(db, Number(req.params.id), req.body);
    res.json(st);
  }));

  // Expenses
  app.get('/api/expenses', asyncRoute(async (req, res) => {
    const { from, to } = req.query;
    let sql = 'SELECT * FROM expenses WHERE 1=1';
    const params = [];
    if (from && to) {
      sql += ' AND expense_date BETWEEN ? AND ?';
      params.push(from, to);
    }
    sql += ' ORDER BY expense_date DESC, id DESC';
    res.json(await db.prepare(sql).all(...params));
  }));

  app.post('/api/expenses', asyncRoute(async (req, res) => {
    const { category, description, amount, payment_method = 'cash', expense_date = todayLocal(), notes = '' } = req.body;
    if (!category || !description || !(Number(amount) > 0)) {
      throw new Error('الفئة والوصف والمبلغ مطلوبة');
    }
    const r = await db.prepare(`
      INSERT INTO expenses (category, description, amount, payment_method, expense_date, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(category, description, round2(amount), payment_method, expense_date, notes);
    res.status(201).json(await db.prepare('SELECT * FROM expenses WHERE id = ?').get(r.lastInsertRowid));
  }));

  app.delete('/api/expenses/:id', asyncRoute(async (req, res) => {
    await db.prepare('DELETE FROM expenses WHERE id = ?').run(req.params.id);
    res.json({ deleted: true });
  }));

  // Financial & Costing Report
  app.get('/api/reports/financial', asyncRoute(async (req, res) => {
    const today = todayLocal();
    const monthStart = `${today.slice(0, 7)}-01`;
    const fromDate = req.query.from || monthStart;
    const toDate = req.query.to || today;
    res.json(await getFinancialReport(db, { fromDate, toDate }));
  }));

  // Data Export, Reset, Demo Seed & Bulk Import
  app.get('/api/data/export', asyncRoute(async (req, res) => {
    const tables = [
      'inventory_departments', 'suppliers', 'inventory_items', 'item_unit_conversions',
      'menu_categories', 'menu_items', 'recipe_ingredients', 'restaurant_tables',
      'purchase_invoices', 'purchase_items', 'purchase_price_history',
      'orders', 'order_items', 'order_payments',
      'stock_movements', 'waste_records', 'stocktakes', 'stocktake_items', 'expenses'
    ];
    const dump = { app: 'Nova POS', format: 'nova-backup', version: 1, exported_at: new Date().toISOString(), tables: {} };
    for (const t of tables) {
      dump.tables[t] = await db.prepare(`SELECT * FROM ${t}`).all();
    }
    res.json(dump);
  }));

  app.post('/api/data/reset', asyncRoute(async (req, res) => {
    const { mode = 'all' } = req.body || {};
    const { withTransaction } = require('./db');
    await withTransaction(db, async () => {
      db.exec('PRAGMA foreign_keys = OFF;');
      try {
        const txTables = [
          'order_payments', 'order_items', 'orders',
          'purchase_price_history', 'purchase_items', 'purchase_invoices',
          'stocktake_items', 'stocktakes',
          'waste_records', 'stock_movements', 'expenses'
        ];
        for (const t of txTables) {
          await db.prepare(`DELETE FROM ${t}`).run();
        }
        if (mode === 'all') {
          const masterTables = [
            'recipe_ingredients', 'menu_items', 'menu_categories',
            'item_unit_conversions', 'inventory_items', 'suppliers',
            'inventory_departments', 'restaurant_tables'
          ];
          for (const t of masterTables) {
            await db.prepare(`DELETE FROM ${t}`).run();
          }
          await db.prepare("DELETE FROM sqlite_sequence").run();
          await db.prepare("INSERT OR REPLACE INTO app_settings (`key`, value) VALUES ('skip_auto_seed', 'true')").run();
        } else {
          await db.prepare('UPDATE inventory_items SET current_stock = 0').run();
          await db.prepare("UPDATE restaurant_tables SET status = 'available', current_order_id = NULL").run();
        }
      } finally {
        db.exec('PRAGMA foreign_keys = ON;');
      }
    });
    res.json({ ok: true, mode });
  }));

  // Restore a full backup (replaces all business data; users & settings are kept)
  app.post('/api/data/restore', asyncRoute(async (req, res) => {
    const fs = require('node:fs');
    const path = require('node:path');
    const { withTransaction } = require('./db');
    const ORDER = [
      'inventory_departments', 'suppliers', 'inventory_items', 'item_unit_conversions',
      'menu_categories', 'menu_items', 'recipe_ingredients', 'restaurant_tables',
      'purchase_invoices', 'purchase_items', 'purchase_price_history',
      'orders', 'order_items', 'order_payments',
      'stock_movements', 'waste_records', 'stocktakes', 'stocktake_items', 'expenses'
    ];
    const incoming = (req.body && req.body.tables) || null;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      throw new Error('ملف النسخة الاحتياطية غير صالح: لا يحتوي على جداول بيانات');
    }
    if (!ORDER.some((t) => Array.isArray(incoming[t]))) {
      throw new Error('ملف النسخة الاحتياطية غير صالح: لم يتم العثور على أي جدول معروف');
    }
    for (const t of ORDER) {
      const rows = incoming[t];
      if (rows === undefined) continue;
      if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) {
        throw new Error(`بيانات الجدول ${t} في الملف غير صالحة`);
      }
    }

    // Safety snapshot of the current data before replacing it
    const baseDir = process.env.DB_PATH ? path.dirname(process.env.DB_PATH) : path.join(__dirname, '..', 'data');
    const backupDir = path.join(baseDir, 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const snap = { app: 'Nova POS', format: 'nova-backup', version: 1, exported_at: new Date().toISOString(), tables: {} };
    for (const t of ORDER) snap.tables[t] = await db.prepare(`SELECT * FROM ${t}`).all();
    const snapName = `pre-restore-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    fs.writeFileSync(path.join(backupDir, snapName), JSON.stringify(snap));

    const restored = {};
    await withTransaction(db, async () => {
      try { db.exec('PRAGMA defer_foreign_keys = ON;'); } catch (_) {}
      for (const t of [...ORDER].reverse()) await db.prepare(`DELETE FROM ${t}`).run();
      for (const t of ORDER) {
        const rows = incoming[t] || [];
        let known = null;
        try {
          const info = await db.prepare(`PRAGMA table_info(${t})`).all();
          if (info.length) known = new Set(info.map((c) => c.name));
        } catch (_) {}
        let n = 0;
        for (const row of rows) {
          const cols = Object.keys(row).filter((c) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(c) && (!known || known.has(c)));
          if (!cols.length) continue;
          await db.prepare(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
            .run(...cols.map((c) => row[c]));
          n += 1;
        }
        restored[t] = n;
      }
      await db.prepare("INSERT OR REPLACE INTO app_settings (`key`, value) VALUES ('skip_auto_seed', 'true')").run();
    });
    res.json({ ok: true, restored, snapshot: snapName });
  }));

  app.post('/api/data/seed-demo', asyncRoute(async (req, res) => {
    const { seedIfEmpty } = require('./seed');
    await db.prepare("INSERT OR REPLACE INTO app_settings (`key`, value) VALUES ('skip_auto_seed', 'false')").run();
    const seeded = seedIfEmpty(db);
    res.json({ ok: true, seeded });
  }));

  app.post('/api/data/import', asyncRoute(async (req, res) => {
    const { entity, rows = [] } = req.body || {};
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error('لا توجد صفوف صالحة للاستيراد');
    }
    const { withTransaction } = require('./db');
    let inserted = 0;
    const errors = [];

    await withTransaction(db, async () => {
      if (entity === 'departments') {
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const name = (r.name || r['الاسم'] || r['القسم'] || '').trim();
          if (!name) { errors.push(`سطر ${i + 1}: اسم القسم فارغ`); continue; }
          const desc = (r.description || r['الوصف'] || '').trim();
          await db.prepare('INSERT OR IGNORE INTO inventory_departments (name, description) VALUES (?, ?)').run(name, desc);
          inserted++;
        }
      } else if (entity === 'suppliers') {
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const name = (r.name || r['اسم المورد'] || r['الاسم'] || '').trim();
          if (!name) { errors.push(`سطر ${i + 1}: اسم المورد فارغ`); continue; }
          await db.prepare(`
            INSERT INTO suppliers (name, contact_person, phone, email, address, tax_number, payment_terms, notes)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            name,
            r.contact_person || r['المسؤول'] || '',
            r.phone || r['الهاتف'] || '',
            r.email || r['البريد'] || '',
            r.address || r['العنوان'] || '',
            r.tax_number || r['الرقم الضريبي'] || '',
            r.payment_terms || r['شروط الدفع'] || 'نقدي',
            r.notes || r['ملاحظات'] || ''
          );
          inserted++;
        }
      } else if (entity === 'tables') {
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const tableNumber = String(r.table_number || r['رقم الطاولة'] || '').trim();
          const name = String(r.name || r['اسم الطاولة'] || tableNumber).trim();
          if (!tableNumber || !name) { errors.push(`سطر ${i + 1}: رقم واسم الطاولة مطلوبان`); continue; }
          await db.prepare('INSERT OR IGNORE INTO restaurant_tables (table_number, name, zone, capacity, status) VALUES (?, ?, ?, ?, ?)')
            .run(tableNumber, name, r.zone || r['المنطقة'] || 'الصالة الرئيسية', Number(r.capacity || r['السعة'] || 4), 'available');
          inserted++;
        }
      } else if (entity === 'inventory') {
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const name = String(r.name || r['اسم الصنف'] || '').trim();
          if (!name) { errors.push(`سطر ${i + 1}: اسم الصنف فارغ`); continue; }
          const deptName = String(r.department || r['القسم'] || '').trim();
          let deptId = null;
          if (deptName) {
            let dept = await db.prepare('SELECT id FROM inventory_departments WHERE name = ?').get(deptName);
            if (!dept) {
              const dr = await db.prepare('INSERT INTO inventory_departments (name) VALUES (?)').run(deptName);
              deptId = Number(dr.lastInsertRowid);
            } else {
              deptId = dept.id;
            }
          }
          const baseUnit = String(r.base_unit || r['الوحدة الأساسية'] || 'g').trim();
          const displayUnit = String(r.display_unit || r['وحدة العرض'] || (baseUnit === 'g' ? 'kg' : baseUnit === 'ml' ? 'L' : 'pcs')).trim();
          const purchaseUnit = String(r.purchase_unit || r['وحدة الشراء'] || displayUnit).trim();
          const purchaseFactor = Number(r.purchase_unit_factor || r['معامل الشراء'] || (baseUnit === 'g' && purchaseUnit === 'kg' ? 1000 : baseUnit === 'ml' && purchaseUnit === 'L' ? 1000 : 1));
          const fake = { id: -1, base_unit: baseUnit, display_unit: displayUnit, purchase_unit: purchaseUnit, purchase_unit_factor: purchaseFactor };
          const dispFactor = await resolveConversionFactor(db, fake, displayUnit);
          const minBase = round4(Number(r.min_stock || r['الحد الأدنى'] || 0) * dispFactor);
          const openBase = round4(Number(r.opening_stock || r['الرصيد الافتتاحي'] || 0) * dispFactor);
          const costPerDisp = Number(r.unit_cost || r['التكلفة'] || 0);
          const costPerBase = dispFactor > 0 ? round4(costPerDisp / dispFactor) : 0;
          const sku = String(r.sku || r['الكود'] || `ING-${Date.now().toString().slice(-4)}-${i + 1}`).trim();

          const resInv = await db.prepare(`
            INSERT INTO inventory_items (
              sku, name, department_id, group_name, base_unit, display_unit,
              purchase_unit, purchase_unit_factor, current_stock, min_stock, avg_cost_per_base, last_cost_per_base
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
          `).run(
            sku, name, deptId, r.group_name || r['المجموعة'] || 'عام', baseUnit, displayUnit,
            purchaseUnit, purchaseFactor, minBase, costPerBase, costPerBase
          );
          const itemId = Number(resInv.lastInsertRowid);
          if (openBase > 0) {
            await recordStockMovement(db, {
              itemId,
              movementType: 'opening',
              inputQty: Number(r.opening_stock || r['الرصيد الافتتاحي'] || 0),
              inputUnit: displayUnit,
              baseQtyChange: openBase,
              unitCost: costPerBase,
              notes: 'استيراد رصيد افتتاحي'
            });
          }
          inserted++;
        }
      } else if (entity === 'menu') {
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const name = String(r.name || r['اسم الوجبة'] || '').trim();
          if (!name) { errors.push(`سطر ${i + 1}: اسم الوجبة فارغ`); continue; }
          const catName = String(r.category || r['التصنيف'] || '').trim();
          let catId = null;
          if (catName) {
            let cat = await db.prepare('SELECT id FROM menu_categories WHERE name = ?').get(catName);
            if (!cat) {
              const cr = await db.prepare('INSERT INTO menu_categories (name) VALUES (?)').run(catName);
              catId = Number(cr.lastInsertRowid);
            } else {
              catId = cat.id;
            }
          }
          const sku = String(r.sku || r['الكود'] || `MNU-${Date.now().toString().slice(-4)}-${i + 1}`).trim();
          await db.prepare(`
            INSERT INTO menu_items (sku, name, category_id, selling_price, tax_rate, prep_time_min, description)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).run(
            sku,
            name,
            catId,
            Number(r.selling_price || r['سعر البيع'] || 0),
            Number(r.tax_rate || r['الضريبة'] || 15),
            Number(r.prep_time_min || r['وقت التحضير'] || 10),
            r.description || r['الوصف'] || ''
          );
          inserted++;
        }
      } else {
        throw new Error('نوع البيانات غير مدعوم للاستيراد');
      }
    });

    res.json({ ok: true, inserted, errors });
  }));

  // Static dist is served by miniHttp fallback
  return app;
}

module.exports = { createApp };
