const { withTransaction } = require('./db');
const { resolveConversionFactor, getUnitLabel, findStandardUnit } = require('./units');

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function round4(n) {
  return Math.round((Number(n) || 0) * 10000) / 10000;
}

function nowLocal() {
  const d = new Date();
  const pad = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function todayLocal() {
  return nowLocal().slice(0, 10);
}

function generateCode(prefix) {
  const d = new Date();
  const pad = (v) => String(v).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const rand = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${stamp}-${rand}`;
}

async function recordStockMovement(db, {
  itemId,
  movementType,
  referenceType = '',
  referenceId = null,
  inputQty,
  inputUnit,
  baseQtyChange,
  unitCost = null,
  notes = '',
  createdAt = null
}) {
  const item = await db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(itemId);
  if (!item) throw new Error(`الصنف غير موجود (ID: ${itemId})`);

  const effectiveUnitCost = unitCost !== null ? Number(unitCost) : Number(item.avg_cost_per_base || 0);
  const newBalance = round4(Number(item.current_stock) + Number(baseQtyChange));
  const totalCost = round2(Math.abs(Number(baseQtyChange)) * effectiveUnitCost);

  await db.prepare('UPDATE inventory_items SET current_stock = ? WHERE id = ?').run(newBalance, itemId);

  const ts = createdAt || nowLocal();
  await db.prepare(`
    INSERT INTO stock_movements (
      item_id, movement_type, reference_type, reference_id,
      input_qty, input_unit, base_qty_change, balance_after,
      unit_cost, total_cost, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    itemId,
    movementType,
    referenceType,
    referenceId,
    round4(inputQty),
    inputUnit,
    round4(baseQtyChange),
    newBalance,
    round4(effectiveUnitCost),
    totalCost,
    notes,
    ts
  );

  return newBalance;
}

async function calculateMenuItemCost(db, menuItemId) {
  const menuItem = await db.prepare('SELECT * FROM menu_items WHERE id = ?').get(menuItemId);
  if (!menuItem) return null;

  const ingredients = await db.prepare(`
    SELECT ri.*, ii.name AS item_name, ii.base_unit, ii.display_unit, ii.avg_cost_per_base, ii.current_stock
    FROM recipe_ingredients ri
    JOIN inventory_items ii ON ii.id = ri.inventory_item_id
    WHERE ri.menu_item_id = ?
  `).all(menuItemId);

  let totalCost = 0;
  const detailedIngredients = ingredients.map((ing) => {
    const baseQty = round4(ing.quantity * ing.conversion_factor);
    const lineCost = round2(baseQty * ing.avg_cost_per_base);
    totalCost += lineCost;
    return {
      ...ing,
      unit_label: getUnitLabel(ing.unit_name),
      base_quantity: baseQty,
      line_cost: lineCost
    };
  });

  totalCost = round2(totalCost);
  const sellingPrice = Number(menuItem.selling_price || 0);
  const grossProfit = round2(sellingPrice - totalCost);
  const foodCostPercent = sellingPrice > 0 ? round2((totalCost / sellingPrice) * 100) : 0;
  const marginPercent = sellingPrice > 0 ? round2((grossProfit / sellingPrice) * 100) : 0;

  return {
    ...menuItem,
    recipe_cost: totalCost,
    gross_profit: grossProfit,
    food_cost_percent: foodCostPercent,
    margin_percent: marginPercent,
    ingredients: detailedIngredients
  };
}

async function recordPurchase(db, payload) {
  return await withTransaction(db, async () => {
    const {
      invoice_number,
      supplier_id,
      department_id = null,
      invoice_date = todayLocal(),
      payment_method = 'cash',
      payment_status = 'paid',
      paid_amount = null,
      tax_amount = 0,
      discount_amount = 0,
      notes = '',
      items = []
    } = payload;

    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('يجب إضافة صنف واحد على الأقل في فاتورة المشتريات');
    }

    const invNum = invoice_number || generateCode('PUR');
    let subtotal = 0;
    const processedItems = [];

    for (const line of items) {
      const item = await db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(line.item_id);
      if (!item) throw new Error(`الصنف غير موجود (ID: ${line.item_id})`);
      const qty = Number(line.quantity);
      const unitPrice = Number(line.unit_price);
      if (!(qty > 0)) throw new Error(`الكمية يجب أن تكون أكبر من صفر للصنف: ${item.name}`);
      if (unitPrice < 0) throw new Error(`السعر غير صالح للصنف: ${item.name}`);

      const unitName = line.unit_name || item.purchase_unit || item.display_unit;
      const factor = line.conversion_factor > 0
        ? Number(line.conversion_factor)
        : await resolveConversionFactor(db, item, unitName);
      const baseQty = round4(qty * factor);
      const lineTotal = round2(qty * unitPrice);
      subtotal += lineTotal;

      processedItems.push({
        item,
        department_id: line.department_id || item.department_id || department_id,
        unitName,
        qty,
        factor,
        baseQty,
        unitPrice,
        lineTotal
      });
    }

    subtotal = round2(subtotal);
    const totalAmount = round2(subtotal + Number(tax_amount || 0) - Number(discount_amount || 0));
    const effectivePaid = paid_amount !== null && paid_amount !== undefined
      ? round2(paid_amount)
      : (payment_status === 'paid' ? totalAmount : 0);

    const primaryDeptId = department_id || processedItems[0].department_id || null;

    const invRes = await db.prepare(`
      INSERT INTO purchase_invoices (
        invoice_number, supplier_id, department_id, invoice_date,
        payment_method, payment_status, paid_amount,
        subtotal, tax_amount, discount_amount, total_amount, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      invNum,
      supplier_id || null,
      primaryDeptId,
      invoice_date,
      payment_method,
      payment_status,
      effectivePaid,
      subtotal,
      round2(tax_amount),
      round2(discount_amount),
      totalAmount,
      notes,
      `${invoice_date} ${nowLocal().slice(11)}`
    );

    const purchaseId = Number(invRes.lastInsertRowid);

    for (const p of processedItems) {
      await db.prepare(`
        INSERT INTO purchase_items (
          purchase_id, item_id, department_id, unit_name,
          quantity, conversion_factor, base_quantity, unit_price, total_price
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        purchaseId,
        p.item.id,
        p.department_id,
        p.unitName,
        p.qty,
        p.factor,
        p.baseQty,
        round2(p.unitPrice),
        p.lineTotal
      );

      // Re-fetch current item state in case same item appears twice in one invoice
      const freshItem = await db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(p.item.id);
      const pricePerBase = round4(p.lineTotal / p.baseQty);
      const prevBasePrice = Number(freshItem.last_cost_per_base || 0);
      const changePct = prevBasePrice > 0 ? round2(((pricePerBase - prevBasePrice) / prevBasePrice) * 100) : 0;

      const currentStock = Math.max(0, Number(freshItem.current_stock || 0));
      const newAvgCost = (currentStock + p.baseQty) > 0
        ? round4(((currentStock * Number(freshItem.avg_cost_per_base || 0)) + p.lineTotal) / (currentStock + p.baseQty))
        : pricePerBase;

      await db.prepare(`
        UPDATE inventory_items
        SET avg_cost_per_base = ?, last_cost_per_base = ?, last_purchase_price = ?
        WHERE id = ?
      `).run(newAvgCost, pricePerBase, round2(p.unitPrice), freshItem.id);

      await db.prepare(`
        INSERT INTO purchase_price_history (
          item_id, supplier_id, purchase_id, unit_name,
          unit_price, price_per_base, previous_price_per_base, change_percent, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        freshItem.id,
        supplier_id || null,
        purchaseId,
        p.unitName,
        round2(p.unitPrice),
        pricePerBase,
        prevBasePrice || null,
        changePct,
        `${invoice_date} ${nowLocal().slice(11)}`
      );

      await recordStockMovement(db, {
        itemId: freshItem.id,
        movementType: 'purchase_in',
        referenceType: 'purchase_invoice',
        referenceId: purchaseId,
        inputQty: p.qty,
        inputUnit: p.unitName,
        baseQtyChange: p.baseQty,
        unitCost: pricePerBase,
        notes: `فاتورة مشتريات ${invNum}`,
        createdAt: `${invoice_date} ${nowLocal().slice(11)}`
      });
    }

    return await db.prepare('SELECT * FROM purchase_invoices WHERE id = ?').get(purchaseId);
  });
}

function computeOrderTotals({ items, discount_type = 'none', discount_value = 0, tax_rate = 15, delivery_fee = 0 }) {
  let subtotal = 0;
  for (const it of items) {
    subtotal += round2(Number(it.quantity) * Number(it.unit_price));
  }
  subtotal = round2(subtotal);

  let discountAmount = 0;
  if (discount_type === 'percent') {
    discountAmount = round2(subtotal * (Math.min(100, Math.max(0, Number(discount_value))) / 100));
  } else if (discount_type === 'fixed') {
    discountAmount = round2(Math.min(subtotal, Math.max(0, Number(discount_value))));
  }

  const taxableBase = Math.max(0, round2(subtotal - discountAmount));
  const taxAmount = round2(taxableBase * (Number(tax_rate || 0) / 100));
  const totalAmount = round2(taxableBase + taxAmount + Number(delivery_fee || 0));

  return { subtotal, discountAmount, taxAmount, totalAmount };
}

async function deductOrderInventory(db, orderId, orderItems, invoiceNumber) {
  let orderTotalCost = 0;

  for (const line of orderItems) {
    const costInfo = await calculateMenuItemCost(db, line.menu_item_id);
    const unitCost = costInfo ? costInfo.recipe_cost : 0;
    const lineCost = round2(unitCost * line.quantity);
    orderTotalCost += lineCost;

    await db.prepare('UPDATE order_items SET unit_cost = ?, total_cost = ? WHERE id = ?').run(unitCost, lineCost, line.id);

    if (costInfo && costInfo.ingredients.length > 0) {
      for (const ing of costInfo.ingredients) {
        const deductBaseQty = round4(ing.base_quantity * line.quantity);
        if (deductBaseQty > 0) {
          await recordStockMovement(db, {
            itemId: ing.inventory_item_id,
            movementType: 'sale_out',
            referenceType: 'order',
            referenceId: orderId,
            inputQty: round4(ing.quantity * line.quantity),
            inputUnit: ing.unit_name,
            baseQtyChange: -deductBaseQty,
            notes: `خصم بيع - فاتورة ${invoiceNumber} (${line.item_name} × ${line.quantity})`
          });
        }
      }
    }
  }

  orderTotalCost = round2(orderTotalCost);
  await db.prepare('UPDATE orders SET total_cost = ? WHERE id = ?').run(orderTotalCost, orderId);
  return orderTotalCost;
}

async function createOrder(db, payload) {
  return await withTransaction(db, async () => {
    const {
      order_type = 'takeaway',
      table_id = null,
      customer_name = '',
      customer_phone = '',
      delivery_address = '',
      delivery_fee = 0,
      discount_type = 'none',
      discount_value = 0,
      tax_rate = 15,
      cashier_name = 'الكاشير الرئيسي',
      notes = '',
      items = [],
      complete_immediately = false,
      payment_method = 'cash',
      payments = []
    } = payload;

    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('يجب إضافة صنف واحد على الأقل للطلب');
    }

    if (order_type === 'dine_in' && table_id) {
      const table = await db.prepare('SELECT * FROM restaurant_tables WHERE id = ?').get(table_id);
      if (!table) throw new Error('الطاولة غير موجودة');
      if (table.status === 'occupied' && table.current_order_id && !complete_immediately) {
        throw new Error(`الطاولة ${table.name} مشغولة بطلب مفتوح حالياً`);
      }
    }

    const resolvedItems = [];
    for (const line of items) {
      const mi = await db.prepare('SELECT * FROM menu_items WHERE id = ?').get(line.menu_item_id);
      if (!mi) throw new Error(`صنف القائمة غير موجود (ID: ${line.menu_item_id})`);
      const qty = Number(line.quantity);
      if (!(qty > 0)) throw new Error(`الكمية غير صالحة للصنف: ${mi.name}`);
      const unitPrice = line.unit_price !== undefined ? Number(line.unit_price) : Number(mi.selling_price);
      resolvedItems.push({
        menu_item_id: mi.id,
        item_name: mi.name,
        quantity: qty,
        unit_price: unitPrice,
        total_price: round2(qty * unitPrice),
        notes: line.notes || ''
      });
    }

    const effectiveDeliveryFee = order_type === 'delivery' ? Number(delivery_fee || 0) : 0;
    const totals = computeOrderTotals({
      items: resolvedItems,
      discount_type,
      discount_value,
      tax_rate,
      delivery_fee: effectiveDeliveryFee
    });

    const invoiceNumber = generateCode('INV');
    const status = complete_immediately ? 'completed' : 'open';
    const ts = nowLocal();

    const res = await db.prepare(`
      INSERT INTO orders (
        invoice_number, order_type, table_id, customer_name, customer_phone,
        delivery_address, delivery_fee, status, subtotal, discount_type,
        discount_value, discount_amount, tax_rate, tax_amount, total_amount,
        payment_method, paid_amount, cashier_name, notes, created_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      invoiceNumber,
      order_type,
      table_id || null,
      customer_name,
      customer_phone,
      delivery_address,
      round2(effectiveDeliveryFee),
      status,
      totals.subtotal,
      discount_type,
      round2(discount_value),
      totals.discountAmount,
      Number(tax_rate || 0),
      totals.taxAmount,
      totals.totalAmount,
      complete_immediately ? payment_method : 'pending',
      complete_immediately ? totals.totalAmount : 0,
      cashier_name,
      notes,
      ts,
      complete_immediately ? ts : null
    );

    const orderId = Number(res.lastInsertRowid);
    const insertedItems = [];

    for (const line of resolvedItems) {
      const itemRes = await db.prepare(`
        INSERT INTO order_items (
          order_id, menu_item_id, item_name, quantity, unit_price, total_price, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(orderId, line.menu_item_id, line.item_name, line.quantity, line.unit_price, line.total_price, line.notes);
      insertedItems.push({ ...line, id: Number(itemRes.lastInsertRowid) });
    }

    if (complete_immediately) {
      await deductOrderInventory(db, orderId, insertedItems, invoiceNumber);
      const payList = Array.isArray(payments) && payments.length > 0
        ? payments
        : [{ method: payment_method, amount: totals.totalAmount, reference: '' }];
      for (const p of payList) {
        if (Number(p.amount) > 0) {
          await db.prepare('INSERT INTO order_payments (order_id, method, amount, reference, created_at) VALUES (?, ?, ?, ?, ?)')
            .run(orderId, p.method, round2(p.amount), p.reference || '', ts);
        }
      }
      if (table_id) {
        await db.prepare("UPDATE restaurant_tables SET status = 'available', current_order_id = NULL WHERE id = ?").run(table_id);
      }
    } else if (order_type === 'dine_in' && table_id) {
      await db.prepare("UPDATE restaurant_tables SET status = 'occupied', current_order_id = ? WHERE id = ?").run(orderId, table_id);
    }

    return await getOrderDetails(db, orderId);
  });
}

async function updateOpenOrder(db, orderId, payload) {
  return await withTransaction(db, async () => {
    const order = await db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) throw new Error('الطلب غير موجود');
    if (order.status !== 'open') throw new Error('لا يمكن تعديل طلب مغلق أو ملغى');

    const items = payload.items || [];
    if (items.length === 0) throw new Error('يجب وجود صنف واحد على الأقل في الطلب');

    const resolvedItems = [];
    for (const line of items) {
      const mi = await db.prepare('SELECT * FROM menu_items WHERE id = ?').get(line.menu_item_id);
      if (!mi) throw new Error(`صنف القائمة غير موجود (ID: ${line.menu_item_id})`);
      const qty = Number(line.quantity);
      const unitPrice = line.unit_price !== undefined ? Number(line.unit_price) : Number(mi.selling_price);
      resolvedItems.push({
        menu_item_id: mi.id,
        item_name: mi.name,
        quantity: qty,
        unit_price: unitPrice,
        total_price: round2(qty * unitPrice),
        notes: line.notes || ''
      });
    }

    const discount_type = payload.discount_type ?? order.discount_type;
    const discount_value = payload.discount_value ?? order.discount_value;
    const tax_rate = payload.tax_rate ?? order.tax_rate;
    const delivery_fee = payload.delivery_fee ?? order.delivery_fee;

    const totals = computeOrderTotals({
      items: resolvedItems,
      discount_type,
      discount_value,
      tax_rate,
      delivery_fee
    });

    await db.prepare('DELETE FROM order_items WHERE order_id = ?').run(orderId);
    for (const line of resolvedItems) {
      await db.prepare(`
        INSERT INTO order_items (order_id, menu_item_id, item_name, quantity, unit_price, total_price, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(orderId, line.menu_item_id, line.item_name, line.quantity, line.unit_price, line.total_price, line.notes);
    }

    await db.prepare(`
      UPDATE orders
      SET subtotal = ?, discount_type = ?, discount_value = ?, discount_amount = ?,
          tax_rate = ?, tax_amount = ?, delivery_fee = ?, total_amount = ?, notes = ?
      WHERE id = ?
    `).run(
      totals.subtotal,
      discount_type,
      round2(discount_value),
      totals.discountAmount,
      Number(tax_rate),
      totals.taxAmount,
      round2(delivery_fee),
      totals.totalAmount,
      payload.notes ?? order.notes,
      orderId
    );

    return await getOrderDetails(db, orderId);
  });
}

async function checkoutOrder(db, orderId, { payment_method = 'cash', payments = [], discount_type, discount_value }) {
  return await withTransaction(db, async () => {
    const order = await db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) throw new Error('الطلب غير موجود');
    if (order.status !== 'open') throw new Error('هذا الطلب تم سداده أو إلغاؤه مسبقاً');

    const orderItems = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
    if (orderItems.length === 0) throw new Error('لا توجد أصناف في الطلب');

    let totalAmount = order.total_amount;
    if (discount_type !== undefined) {
      const totals = computeOrderTotals({
        items: orderItems,
        discount_type,
        discount_value: discount_value || 0,
        tax_rate: order.tax_rate,
        delivery_fee: order.delivery_fee
      });
      totalAmount = totals.totalAmount;
      await db.prepare(`
        UPDATE orders
        SET discount_type = ?, discount_value = ?, discount_amount = ?, tax_amount = ?, total_amount = ?
        WHERE id = ?
      `).run(discount_type, round2(discount_value || 0), totals.discountAmount, totals.taxAmount, totals.totalAmount, orderId);
    }

    const ts = nowLocal();
    await deductOrderInventory(db, orderId, orderItems, order.invoice_number);

    const payList = Array.isArray(payments) && payments.length > 0
      ? payments
      : [{ method: payment_method, amount: totalAmount, reference: '' }];

    let paidSum = 0;
    for (const p of payList) {
      if (Number(p.amount) > 0) {
        paidSum += Number(p.amount);
        await db.prepare('INSERT INTO order_payments (order_id, method, amount, reference, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(orderId, p.method, round2(p.amount), p.reference || '', ts);
      }
    }

    const effectiveMethod = payList.length > 1 ? 'split' : (payList[0]?.method || payment_method);

    await db.prepare(`
      UPDATE orders
      SET status = 'completed', payment_method = ?, paid_amount = ?, completed_at = ?
      WHERE id = ?
    `).run(effectiveMethod, round2(paidSum), ts, orderId);

    if (order.table_id) {
      await db.prepare("UPDATE restaurant_tables SET status = 'available', current_order_id = NULL WHERE id = ?").run(order.table_id);
    }

    return await getOrderDetails(db, orderId);
  });
}

async function cancelOrder(db, orderId, reason = 'إلغاء من الكاشير') {
  return await withTransaction(db, async () => {
    const order = await db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) throw new Error('الطلب غير موجود');
    if (order.status === 'cancelled') throw new Error('الطلب ملغى بالفعل');

    if (order.status === 'completed') {
      const orderItems = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
      for (const line of orderItems) {
        const remainingQty = Math.max(0, Number(line.quantity) - Number(line.refunded_qty || 0));
        if (remainingQty > 0) {
          const costInfo = await calculateMenuItemCost(db, line.menu_item_id);
          if (costInfo) {
            for (const ing of costInfo.ingredients) {
              const restoreQty = round4(ing.base_quantity * remainingQty);
              if (restoreQty > 0) {
                await recordStockMovement(db, {
                  itemId: ing.inventory_item_id,
                  movementType: 'refund_in',
                  referenceType: 'order_cancel',
                  referenceId: orderId,
                  inputQty: round4(ing.quantity * remainingQty),
                  inputUnit: ing.unit_name,
                  baseQtyChange: restoreQty,
                  notes: `إرجاع مخزون لإلغاء فاتورة ${order.invoice_number}`
                });
              }
            }
          }
        }
      }
    }

    await db.prepare("UPDATE orders SET status = 'cancelled', cancel_reason = ? WHERE id = ?").run(reason, orderId);

    if (order.table_id) {
      await db.prepare("UPDATE restaurant_tables SET status = 'available', current_order_id = NULL WHERE id = ? AND current_order_id = ?")
        .run(order.table_id, orderId);
    }

    return await getOrderDetails(db, orderId);
  });
}

async function refundOrder(db, orderId, { reason = 'مرتجع عميل', items = [], restock = true }) {
  return await withTransaction(db, async () => {
    const order = await db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) throw new Error('الطلب غير موجود');
    if (order.status !== 'completed' && order.status !== 'partially_refunded') {
      throw new Error('يمكن عمل مرتجع للفواتير المكتملة فقط');
    }

    const orderItems = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
    const itemsToRefund = Array.isArray(items) && items.length > 0
      ? items
      : orderItems.map((oi) => ({ order_item_id: oi.id, quantity: oi.quantity - (oi.refunded_qty || 0) }));

    let refundGross = 0;
    for (const reqItem of itemsToRefund) {
      const oi = orderItems.find((x) => x.id === Number(reqItem.order_item_id));
      if (!oi) continue;
      const availableToRefund = Number(oi.quantity) - Number(oi.refunded_qty || 0);
      const qty = Math.min(availableToRefund, Number(reqItem.quantity || 0));
      if (!(qty > 0)) continue;

      const newRefunded = round4(Number(oi.refunded_qty || 0) + qty);
      await db.prepare('UPDATE order_items SET refunded_qty = ? WHERE id = ?').run(newRefunded, oi.id);

      const proportion = order.subtotal > 0 ? (order.total_amount - order.delivery_fee) / order.subtotal : 1;
      refundGross += round2(qty * oi.unit_price * proportion);

      if (restock) {
        const costInfo = await calculateMenuItemCost(db, oi.menu_item_id);
        if (costInfo) {
          for (const ing of costInfo.ingredients) {
            const restoreQty = round4(ing.base_quantity * qty);
            if (restoreQty > 0) {
              await recordStockMovement(db, {
                itemId: ing.inventory_item_id,
                movementType: 'refund_in',
                referenceType: 'order_refund',
                referenceId: orderId,
                inputQty: round4(ing.quantity * qty),
                inputUnit: ing.unit_name,
                baseQtyChange: restoreQty,
                notes: `مرتجع فاتورة ${order.invoice_number} (${oi.item_name} × ${qty})`
              });
            }
          }
        }
      }
    }

    if (refundGross <= 0) {
      throw new Error('لم يتم تحديد كميات صالحة للإرجاع');
    }

    const updatedItems = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
    const allRefunded = updatedItems.every((x) => Number(x.refunded_qty || 0) >= Number(x.quantity));
    const totalRefundAmount = round2(Number(order.refund_amount || 0) + refundGross);

    await db.prepare(`
      UPDATE orders
      SET status = ?, refund_reason = ?, refund_amount = ?
      WHERE id = ?
    `).run(allRefunded ? 'refunded' : 'partially_refunded', reason, totalRefundAmount, orderId);

    return await getOrderDetails(db, orderId);
  });
}

async function getOrderDetails(db, orderId) {
  const order = await db.prepare(`
    SELECT o.*, rt.name AS table_name, rt.table_number
    FROM orders o
    LEFT JOIN restaurant_tables rt ON rt.id = o.table_id
    WHERE o.id = ?
  `).get(orderId);
  if (!order) return null;

  const items = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
  const payments = await db.prepare('SELECT * FROM order_payments WHERE order_id = ?').all(orderId);

  return { ...order, items, payments };
}

async function createWasteRecord(db, payload) {
  return await withTransaction(db, async () => {
    const { item_id, quantity, unit_name, reason = 'تلف', notes = '', recorded_by = 'الإدارة' } = payload;
    const item = await db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(item_id);
    if (!item) throw new Error('الصنف غير موجود');
    const qty = Number(quantity);
    if (!(qty > 0)) throw new Error('كمية الهالك يجب أن تكون أكبر من صفر');

    const unit = unit_name || item.display_unit;
    const factor = await resolveConversionFactor(db, item, unit);
    const baseQty = round4(qty * factor);
    const costImpact = round2(baseQty * Number(item.avg_cost_per_base || 0));
    const ts = nowLocal();

    const res = await db.prepare(`
      INSERT INTO waste_records (item_id, quantity, unit_name, base_quantity, reason, cost_impact, notes, recorded_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(item_id, qty, unit, baseQty, reason, costImpact, notes, recorded_by, ts);

    const wasteId = Number(res.lastInsertRowid);
    await recordStockMovement(db, {
      itemId: item_id,
      movementType: 'waste_out',
      referenceType: 'waste_record',
      referenceId: wasteId,
      inputQty: qty,
      inputUnit: unit,
      baseQtyChange: -baseQty,
      notes: `تسجيل هالك/تالف (${reason})${notes ? ': ' + notes : ''}`,
      createdAt: ts
    });

    return await db.prepare(`
      SELECT wr.*, ii.name AS item_name
      FROM waste_records wr
      JOIN inventory_items ii ON ii.id = wr.item_id
      WHERE wr.id = ?
    `).get(wasteId);
  });
}

async function createStocktakeSession(db, { period_type = 'daily', department_id = null, item_ids = null, notes = '', created_by = 'مسؤول المخزون' }) {
  return await withTransaction(db, async () => {
    let query = 'SELECT * FROM inventory_items WHERE is_active = 1';
    const params = [];
    if (department_id) {
      query += ' AND department_id = ?';
      params.push(Number(department_id));
    }
    if (Array.isArray(item_ids) && item_ids.length > 0) {
      const placeholders = item_ids.map(() => '?').join(',');
      query += ` AND id IN (${placeholders})`;
      params.push(...item_ids.map(Number));
    }
    query += ' ORDER BY department_id, name';

    const items = await db.prepare(query).all(...params);
    if (items.length === 0) throw new Error('لا توجد أصناف مطابقة لعمل الجرد');

    const code = generateCode('INV-CHK');
    const ts = nowLocal();
    const res = await db.prepare(`
      INSERT INTO stocktakes (code, period_type, department_id, status, notes, created_by, created_at)
      VALUES (?, ?, ?, 'draft', ?, ?, ?)
    `).run(code, period_type, department_id || null, notes, created_by, ts);

    const stocktakeId = Number(res.lastInsertRowid);

    for (const item of items) {
      const countUnit = item.display_unit || item.base_unit;
      const factor = await resolveConversionFactor(db, item, countUnit);
      const systemQtyInUnit = round4(Number(item.current_stock) / factor);
      const unitCostInCountUnit = round4(Number(item.avg_cost_per_base || 0) * factor);

      await db.prepare(`
        INSERT INTO stocktake_items (
          stocktake_id, item_id, unit_name, conversion_factor,
          system_qty, actual_qty, variance_qty, unit_cost, variance_cost, status
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 0, 'match')
      `).run(stocktakeId, item.id, countUnit, factor, systemQtyInUnit, systemQtyInUnit, unitCostInCountUnit);
    }

    return getStocktakeDetails(db, stocktakeId);
  });
}

async function updateAndPostStocktake(db, stocktakeId, { items = [], post = false, notes }) {
  return await withTransaction(db, async () => {
    const st = await db.prepare('SELECT * FROM stocktakes WHERE id = ?').get(stocktakeId);
    if (!st) throw new Error('جلسة الجرد غير موجودة');
    if (st.status === 'posted') throw new Error('تم ترحيل واعتماد هذا الجرد مسبقاً');

    if (notes !== undefined) {
      await db.prepare('UPDATE stocktakes SET notes = ? WHERE id = ?').run(notes, stocktakeId);
    }

    for (const line of items) {
      const row = await db.prepare('SELECT * FROM stocktake_items WHERE stocktake_id = ? AND item_id = ?').get(stocktakeId, line.item_id);
      if (!row) continue;

      const item = await db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(line.item_id);
      const unitName = line.unit_name || row.unit_name;
      const factor = await resolveConversionFactor(db, item, unitName);
      const systemQty = unitName === row.unit_name
        ? Number(row.system_qty)
        : round4(Number(item.current_stock) / factor);
      const actualQty = Number(line.actual_qty);
      const varianceQty = round4(actualQty - systemQty);
      const unitCostInUnit = round4(Number(item.avg_cost_per_base || 0) * factor);
      const varianceCost = round2(varianceQty * unitCostInUnit);

      let lineStatus = 'match';
      if (varianceQty < -0.0001) lineStatus = 'deficit';
      else if (varianceQty > 0.0001) lineStatus = 'surplus';

      await db.prepare(`
        UPDATE stocktake_items
        SET unit_name = ?, conversion_factor = ?, system_qty = ?, actual_qty = ?,
            variance_qty = ?, unit_cost = ?, variance_cost = ?, status = ?, notes = ?
        WHERE id = ?
      `).run(
        unitName,
        factor,
        systemQty,
        actualQty,
        varianceQty,
        unitCostInUnit,
        varianceCost,
        lineStatus,
        line.notes ?? row.notes,
        row.id
      );
    }

    if (post) {
      const stItems = await db.prepare('SELECT * FROM stocktake_items WHERE stocktake_id = ?').all(stocktakeId);
      const ts = nowLocal();

      for (const si of stItems) {
        if (Math.abs(si.variance_qty) > 0.0001) {
          const baseChange = round4(si.variance_qty * si.conversion_factor);
          await recordStockMovement(db, {
            itemId: si.item_id,
            movementType: 'stocktake_adj',
            referenceType: 'stocktake',
            referenceId: stocktakeId,
            inputQty: Math.abs(si.variance_qty),
            inputUnit: si.unit_name,
            baseQtyChange: baseChange,
            notes: `تسوية جرد ${st.code} (${si.variance_qty > 0 ? 'زيادة' : 'عجز'}: ${si.variance_qty} ${getUnitLabel(si.unit_name)})`,
            createdAt: ts
          });
        }
      }

      await db.prepare("UPDATE stocktakes SET status = 'posted', posted_at = ? WHERE id = ?").run(ts, stocktakeId);
    }

    return getStocktakeDetails(db, stocktakeId);
  });
}

async function getStocktakeDetails(db, stocktakeId) {
  const st = await db.prepare(`
    SELECT s.*, d.name AS department_name
    FROM stocktakes s
    LEFT JOIN inventory_departments d ON d.id = s.department_id
    WHERE s.id = ?
  `).get(stocktakeId);
  if (!st) return null;

  const items = await db.prepare(`
    SELECT si.*, ii.name AS item_name, ii.sku, ii.department_id, d.name AS department_name
    FROM stocktake_items si
    JOIN inventory_items ii ON ii.id = si.item_id
    LEFT JOIN inventory_departments d ON d.id = ii.department_id
    WHERE si.stocktake_id = ?
    ORDER BY d.name, ii.name
  `).all(stocktakeId).map((row) => ({
    ...row,
    unit_label: getUnitLabel(row.unit_name)
  }));

  const summary = {
    total_items: items.length,
    matched: items.filter((x) => x.status === 'match').length,
    deficits: items.filter((x) => x.status === 'deficit').length,
    surpluses: items.filter((x) => x.status === 'surplus').length,
    total_deficit_cost: round2(items.filter((x) => x.variance_cost < 0).reduce((s, x) => s + Math.abs(x.variance_cost), 0)),
    total_surplus_cost: round2(items.filter((x) => x.variance_cost > 0).reduce((s, x) => s + x.variance_cost, 0)),
    net_variance_cost: round2(items.reduce((s, x) => s + x.variance_cost, 0))
  };

  return { ...st, items, summary };
}

async function getFinancialReport(db, { fromDate, toDate }) {
  const from = fromDate || '2000-01-01';
  const to = toDate || '2099-12-31';

  const completedOrders = await db.prepare(`
    SELECT * FROM orders
    WHERE status IN ('completed', 'partially_refunded', 'refunded')
      AND substr(created_at, 1, 10) BETWEEN ? AND ?
  `).all(from, to);

  const cancelledOrders = await db.prepare(`
    SELECT * FROM orders
    WHERE status = 'cancelled'
      AND substr(created_at, 1, 10) BETWEEN ? AND ?
  `).all(from, to);

  let grossSales = 0;
  let totalDiscounts = 0;
  let totalTax = 0;
  let totalDeliveryFees = 0;
  let totalRefunds = 0;
  let totalCogs = 0;

  const byOrderType = { dine_in: { count: 0, total: 0 }, takeaway: { count: 0, total: 0 }, delivery: { count: 0, total: 0 } };
  const byPaymentMethod = {};

  for (const o of completedOrders) {
    grossSales += Number(o.subtotal || 0) + Number(o.delivery_fee || 0);
    totalDiscounts += Number(o.discount_amount || 0);
    totalTax += Number(o.tax_amount || 0);
    totalDeliveryFees += Number(o.delivery_fee || 0);
    totalRefunds += Number(o.refund_amount || 0);

    // Adjust COGS for any refunded items
    const items = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(o.id);
    let orderEffectiveCogs = 0;
    for (const it of items) {
      const effectiveQty = Math.max(0, Number(it.quantity) - Number(it.refunded_qty || 0));
      orderEffectiveCogs += effectiveQty * Number(it.unit_cost || 0);
    }
    totalCogs += orderEffectiveCogs;

    const netOrderTotal = Number(o.total_amount || 0) - Number(o.refund_amount || 0);
    if (byOrderType[o.order_type]) {
      byOrderType[o.order_type].count += 1;
      byOrderType[o.order_type].total = round2(byOrderType[o.order_type].total + netOrderTotal);
    }
  }

  const paymentRows = await db.prepare(`
    SELECT op.method, SUM(op.amount) AS total, COUNT(*) AS count
    FROM order_payments op
    JOIN orders o ON o.id = op.order_id
    WHERE o.status IN ('completed', 'partially_refunded', 'refunded')
      AND substr(o.created_at, 1, 10) BETWEEN ? AND ?
    GROUP BY op.method
  `).all(from, to);
  for (const pr of paymentRows) {
    byPaymentMethod[pr.method] = { count: pr.count, total: round2(pr.total) };
  }

  const netSalesBeforeTax = round2(grossSales - totalDiscounts - (totalRefunds / (1 + 0.15)));
  const netSalesTotal = round2(completedOrders.reduce((s, o) => s + Number(o.total_amount || 0) - Number(o.refund_amount || 0), 0));
  const netRevenueExclTax = round2(netSalesTotal - totalTax);

  const wasteRow = await db.prepare(`
    SELECT COALESCE(SUM(cost_impact), 0) AS total_waste, COUNT(*) AS count
    FROM waste_records
    WHERE substr(created_at, 1, 10) BETWEEN ? AND ?
  `).get(from, to);

  const expensesByCategory = await db.prepare(`
    SELECT category, COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count
    FROM expenses
    WHERE expense_date BETWEEN ? AND ?
    GROUP BY category
    ORDER BY total DESC
  `).all(from, to);

  const totalExpenses = round2(expensesByCategory.reduce((s, e) => s + Number(e.total), 0));

  const purchasesRow = await db.prepare(`
    SELECT COALESCE(SUM(total_amount), 0) AS total_purchases, COUNT(*) AS count
    FROM purchase_invoices
    WHERE invoice_date BETWEEN ? AND ?
  `).get(from, to);

  const purchasesByDept = await db.prepare(`
    SELECT COALESCE(d.name, 'غير مصنف') AS department_name, COALESCE(SUM(pi.total_price), 0) AS total
    FROM purchase_items pi
    JOIN purchase_invoices inv ON inv.id = pi.purchase_id
    LEFT JOIN inventory_departments d ON d.id = pi.department_id
    WHERE inv.invoice_date BETWEEN ? AND ?
    GROUP BY d.id
    ORDER BY total DESC
  `).all(from, to);

  const topMenuItems = await db.prepare(`
    SELECT oi.menu_item_id, oi.item_name,
      SUM(oi.quantity - oi.refunded_qty) AS qty_sold,
      SUM((oi.quantity - oi.refunded_qty) * oi.unit_price) AS revenue,
      SUM((oi.quantity - oi.refunded_qty) * oi.unit_cost) AS cogs
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE o.status IN ('completed', 'partially_refunded')
      AND substr(o.created_at, 1, 10) BETWEEN ? AND ?
    GROUP BY oi.menu_item_id
    HAVING qty_sold > 0
    ORDER BY revenue DESC
    LIMIT 10
  `).all(from, to).map((r) => ({
    ...r,
    revenue: round2(r.revenue),
    cogs: round2(r.cogs),
    profit: round2(r.revenue - r.cogs),
    margin_percent: r.revenue > 0 ? round2(((r.revenue - r.cogs) / r.revenue) * 100) : 0
  }));

  const dailyTrend = await db.prepare(`
    SELECT substr(created_at, 1, 10) AS date,
      COUNT(*) AS orders_count,
      SUM(total_amount - refund_amount) AS sales,
      SUM(total_cost) AS cogs
    FROM orders
    WHERE status IN ('completed', 'partially_refunded', 'refunded')
      AND substr(created_at, 1, 10) BETWEEN ? AND ?
    GROUP BY substr(created_at, 1, 10)
    ORDER BY date ASC
  `).all(from, to).map((r) => ({
    ...r,
    sales: round2(r.sales),
    cogs: round2(r.cogs),
    gross_profit: round2(r.sales - r.cogs)
  }));

  totalCogs = round2(totalCogs);
  const wasteCost = round2(wasteRow.total_waste);
  const grossProfit = round2(netRevenueExclTax - totalCogs);
  const netProfit = round2(grossProfit - wasteCost - totalExpenses);
  const grossMarginPercent = netRevenueExclTax > 0 ? round2((grossProfit / netRevenueExclTax) * 100) : 0;
  const netMarginPercent = netRevenueExclTax > 0 ? round2((netProfit / netRevenueExclTax) * 100) : 0;
  const foodCostPercent = netRevenueExclTax > 0 ? round2((totalCogs / netRevenueExclTax) * 100) : 0;

  return {
    period: { from, to },
    sales: {
      orders_count: completedOrders.length,
      cancelled_count: cancelledOrders.length,
      cancelled_value: round2(cancelledOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0)),
      gross_sales: round2(grossSales),
      total_discounts: round2(totalDiscounts),
      total_refunds: round2(totalRefunds),
      total_tax: round2(totalTax),
      total_delivery_fees: round2(totalDeliveryFees),
      net_sales_incl_tax: netSalesTotal,
      net_revenue_excl_tax: netRevenueExclTax,
      net_sales_before_tax_est: netSalesBeforeTax,
      by_order_type: byOrderType,
      by_payment_method: byPaymentMethod
    },
    costs_and_profit: {
      cogs: totalCogs,
      waste_cost: wasteCost,
      waste_count: wasteRow.count,
      operating_expenses: totalExpenses,
      gross_profit: grossProfit,
      net_profit: netProfit,
      gross_margin_percent: grossMarginPercent,
      net_margin_percent: netMarginPercent,
      food_cost_percent: foodCostPercent
    },
    purchases: {
      total_purchases: round2(purchasesRow.total_purchases),
      invoices_count: purchasesRow.count,
      by_department: purchasesByDept
    },
    expenses_by_category: expensesByCategory.map((e) => ({ ...e, total: round2(e.total) })),
    top_menu_items: topMenuItems,
    daily_trend: dailyTrend
  };
}

module.exports = {
  round2,
  round4,
  nowLocal,
  todayLocal,
  generateCode,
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
};