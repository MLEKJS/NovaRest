import React, { useEffect, useState } from 'react';
import {
  Plus, Minus, Trash2, CheckCircle, Clock, Utensils, ShoppingBag,
  Truck, CreditCard, Search, X
} from 'lucide-react';
import { api, fmtMoney, PAYMENT_METHOD_LABELS } from '../api';
import ReceiptModal from '../components/ReceiptModal';

export default function PosPage() {
  const [categories, setCategories] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [tables, setTables] = useState([]);
  const [selectedCat, setSelectedCat] = useState('all');
  const [search, setSearch] = useState('');

  // Active Cart State
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [orderType, setOrderType] = useState('takeaway');
  const [selectedTableId, setSelectedTableId] = useState(null);
  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryFee, setDeliveryFee] = useState(15);
  const [discountType, setDiscountType] = useState('none');
  const [discountValue, setDiscountValue] = useState(0);
  const [taxRate, setTaxRate] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [notes, setNotes] = useState('');

  const [showTableModal, setShowTableModal] = useState(false);
  const [receiptOrder, setReceiptOrder] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [submitting, setSubmitting] = useState(false);

  const loadAll = async () => {
    const [cats, items, tbls] = await Promise.all([
      api.getMenuCategories(),
      api.getMenuItems(),
      api.getTables()
    ]);
    setCategories(cats);
    setMenuItems(items.filter((m) => m.is_available));
    setTables(tbls);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const resetCart = () => {
    setEditingOrderId(null);
    setCart([]);
    setSelectedTableId(null);
    setOrderType('takeaway');
    setCustomerName('');
    setCustomerPhone('');
    setDeliveryAddress('');
    setDiscountType('none');
    setDiscountValue(0);
    setTaxRate(0);
    setPaymentMethod('cash');
    setNotes('');
  };

  const addToCart = (mi) => {
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.menu_item_id === mi.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [...prev, { menu_item_id: mi.id, item_name: mi.name, unit_price: mi.selling_price, quantity: 1, notes: '' }];
    });
  };

  const updateQty = (menuItemId, delta) => {
    setCart((prev) =>
      prev
        .map((x) => (x.menu_item_id === menuItemId ? { ...x, quantity: x.quantity + delta } : x))
        .filter((x) => x.quantity > 0)
    );
  };

  const subtotal = cart.reduce((s, x) => s + x.quantity * x.unit_price, 0);
  const discountAmount =
    discountType === 'percent'
      ? (subtotal * Math.min(100, Math.max(0, Number(discountValue || 0)))) / 100
      : discountType === 'fixed'
      ? Math.min(subtotal, Math.max(0, Number(discountValue || 0)))
      : 0;
  const taxable = Math.max(0, subtotal - discountAmount);
  const taxAmount = taxable * (Number(taxRate || 0) / 100);
  const effectiveDelivery = orderType === 'delivery' ? Number(deliveryFee || 0) : 0;
  const grandTotal = Math.round((taxable + taxAmount + effectiveDelivery) * 100) / 100;

  const handleSelectTable = async (t) => {
    setOrderType('dine_in');
    setSelectedTableId(t.id);
    setShowTableModal(false);

    if (t.status === 'occupied' && t.current_order_id) {
      const ord = await api.getOrder(t.current_order_id);
      setEditingOrderId(ord.id);
      setCustomerName(ord.customer_name || t.name);
      setDiscountType(ord.discount_type || 'none');
      setDiscountValue(ord.discount_value || 0);
      setTaxRate(ord.tax_rate ?? 0);
      setNotes(ord.notes || '');
      setCart(
        (ord.items || []).map((oi) => ({
          menu_item_id: oi.menu_item_id,
          item_name: oi.item_name,
          unit_price: oi.unit_price,
          quantity: oi.quantity,
          notes: oi.notes || ''
        }))
      );
      setFeedback({ type: 'success', text: `تم تحميل الطلب المفتوح للطاولة: ${t.name} (${ord.invoice_number})` });
    } else {
      setEditingOrderId(null);
      setCustomerName(t.name);
    }
  };

  const handleSaveOpenTableOrder = async () => {
    if (cart.length === 0) return setFeedback({ type: 'danger', text: 'أضف أصنافاً للطلب أولاً' });
    if (orderType === 'dine_in' && !selectedTableId) {
      setShowTableModal(true);
      return;
    }
    setSubmitting(true);
    setFeedback({ type: '', text: '' });
    try {
      let saved;
      if (editingOrderId) {
        saved = await api.updateOrder(editingOrderId, {
          items: cart,
          discount_type: discountType,
          discount_value: Number(discountValue || 0),
          tax_rate: Number(taxRate),
          notes
        });
      } else {
        saved = await api.createOrder({
          order_type: orderType,
          table_id: selectedTableId,
          customer_name: customerName,
          discount_type: discountType,
          discount_value: Number(discountValue || 0),
          tax_rate: Number(taxRate),
          notes,
          items: cart,
          complete_immediately: false
        });
      }
      setEditingOrderId(saved.id);
      setFeedback({ type: 'success', text: `تم حفظ الطلب المفتوح بنجاح (${saved.invoice_number})` });
      await loadAll();
    } catch (e) {
      setFeedback({ type: 'danger', text: e.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteAndPay = async () => {
    if (cart.length === 0) return setFeedback({ type: 'danger', text: 'السلة فارغة! اختر أصنافاً أولاً' });
    if (orderType === 'delivery' && (!customerName || !deliveryAddress)) {
      return setFeedback({ type: 'danger', text: 'يرجى إدخال اسم العميل وعنوان التوصيل لطلبات الدليفري' });
    }

    const paymentsPayload = [{ method: paymentMethod, amount: grandTotal }];

    setSubmitting(true);
    setFeedback({ type: '', text: '' });
    try {
      let completed;
      if (editingOrderId) {
        await api.updateOrder(editingOrderId, {
          items: cart,
          discount_type: discountType,
          discount_value: Number(discountValue || 0),
          tax_rate: Number(taxRate),
          notes
        });
        completed = await api.checkoutOrder(editingOrderId, {
          payment_method: paymentMethod,
          payments: paymentsPayload,
          discount_type: discountType,
          discount_value: Number(discountValue || 0)
        });
      } else {
        completed = await api.createOrder({
          order_type: orderType,
          table_id: orderType === 'dine_in' ? selectedTableId : null,
          customer_name: customerName,
          customer_phone: customerPhone,
          delivery_address: deliveryAddress,
          delivery_fee: effectiveDelivery,
          discount_type: discountType,
          discount_value: Number(discountValue || 0),
          tax_rate: Number(taxRate),
          notes,
          items: cart,
          complete_immediately: true,
          payment_method: paymentMethod,
          payments: paymentsPayload
        });
      }
      setReceiptOrder(completed);
      resetCart();
      setFeedback({ type: 'success', text: `تم إتمام الفاتورة ${completed.invoice_number} وخصم المكونات من المخزون بنجاح` });
      await loadAll();
    } catch (e) {
      setFeedback({ type: 'danger', text: e.message });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredMenu = menuItems.filter((m) => {
    const catMatch = selectedCat === 'all' || String(m.category_id) === String(selectedCat);
    const searchMatch = !search || m.name.includes(search) || (m.sku || '').includes(search);
    return catMatch && searchMatch;
  });

  const selectedTable = tables.find((t) => t.id === selectedTableId);

  return (
    <div>
      {feedback.text && (
        <div className={`alert ${feedback.type === 'danger' ? 'alert-danger' : 'alert-success'}`}>
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Tables Quick Bar */}
      <div className="card" style={{ marginBottom: 16, padding: '12px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontWeight: 700, fontSize: 11.5 }}>نوع الطلب:</span>
            <button
              className={`btn btn-sm ${orderType === 'takeaway' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => { setOrderType('takeaway'); setSelectedTableId(null); setEditingOrderId(null); }}
            >
              <ShoppingBag size={14} /> تيك أواي
            </button>
            <button
              className={`btn btn-sm ${orderType === 'dine_in' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setOrderType('dine_in')}
            >
              <Utensils size={14} /> صالة / طاولة
            </button>
            <button
              className={`btn btn-sm ${orderType === 'delivery' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => { setOrderType('delivery'); setSelectedTableId(null); setEditingOrderId(null); }}
            >
              <Truck size={14} /> دليفري
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {orderType === 'dine_in' && (
              <button className="btn btn-outline btn-sm" onClick={() => setShowTableModal(true)}>
                <Utensils size={14} />
                {selectedTable ? `الطاولة: ${selectedTable.name}` : 'اختر الطاولة (أو عرض الصالة)'}
              </button>
            )}
            <span className="badge badge-warning">
              طاولات مشغولة: {tables.filter((t) => t.status === 'occupied').length}
            </span>
          </div>
        </div>
      </div>

      <div className="pos-layout">
        {/* Menu Catalog */}
        <div className="card">
          <div className="card-header">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                className={`tab-pill ${selectedCat === 'all' ? 'active' : ''}`}
                onClick={() => setSelectedCat('all')}
              >
                الكل ({menuItems.length})
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  className={`tab-pill ${String(selectedCat) === String(c.id) ? 'active' : ''}`}
                  onClick={() => setSelectedCat(c.id)}
                >
                  {c.name}
                </button>
              ))}
            </div>
            <div style={{ position: 'relative', minWidth: 210 }}>
              <Search size={15} style={{ position: 'absolute', right: 10, top: 10, color: '#94a3b8' }} />
              <input
                className="input"
                style={{ paddingRight: 32 }}
                placeholder="بحث عن وجبة..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="pos-menu-grid">
            {filteredMenu.map((mi) => (
              <button key={mi.id} className="menu-tile" onClick={() => addToCart(mi)}>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>{mi.category_name}</div>
                  <div style={{ fontWeight: 700, fontSize: 12.5, lineHeight: 1.35 }}>{mi.name}</div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                  <span style={{ color: 'var(--primary)', fontWeight: 800, fontSize: 13 }}>
                    {fmtMoney(mi.selling_price)}
                  </span>
                  <span className="badge badge-neutral" style={{ fontSize: 9.5 }}>
                    تكلفة: {Number(mi.recipe_cost).toFixed(1)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Cart & Checkout Panel */}
        <div className="card" style={{ position: 'sticky', top: 82 }}>
          <div className="card-header" style={{ marginBottom: 10 }}>
            <h3 className="card-title">
              {editingOrderId ? `تعديل طلب #${editingOrderId}` : 'الفاتورة الحالية'}
            </h3>
            {cart.length > 0 && (
              <button className="btn btn-outline btn-sm" onClick={resetCart}>
                <Trash2 size={14} /> تفريغ
              </button>
            )}
          </div>

          {/* Customer / Delivery Fields */}
          {(orderType === 'delivery' || orderType === 'takeaway') && (
            <div className="form-grid" style={{ marginBottom: 12 }}>
              <div className="form-field">
                <label>اسم العميل</label>
                <input className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="اختياري للتيك أواي" />
              </div>
              <div className="form-field">
                <label>رقم الجوال</label>
                <input className="input" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="05xxxxxxxx" />
              </div>
              {orderType === 'delivery' && (
                <>
                  <div className="form-field" style={{ gridColumn: '1 / -1' }}>
                    <label>عنوان التوصيل *</label>
                    <input className="input" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} placeholder="الحي، الشارع، رقم المبنى" />
                  </div>
                  <div className="form-field">
                    <label>رسوم التوصيل</label>
                    <input type="number" className="input" value={deliveryFee} onChange={(e) => setDeliveryFee(e.target.value)} />
                  </div>
                </>
              )}
            </div>
          )}

          {/* Cart Items */}
          {cart.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '26px 10px', color: 'var(--text-muted)', background: 'var(--surface-2)', borderRadius: 10, marginBottom: 12 }}>
              اختر الأصناف من القائمة لإضافتها للفاتورة
            </div>
          ) : (
            <div style={{ maxHeight: 240, overflowY: 'auto', marginBottom: 12, border: '1px solid var(--border)', borderRadius: 10 }}>
              {cart.map((item) => (
                <div
                  key={item.menu_item_id}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '9px 10px', borderBottom: '1px solid var(--border)', gap: 8
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 11.5 }}>{item.item_name}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{fmtMoney(item.unit_price)} للوحدة</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <button className="btn btn-outline btn-sm" onClick={() => updateQty(item.menu_item_id, -1)}><Minus size={13} /></button>
                    <strong style={{ minWidth: 22, textAlign: 'center' }}>{item.quantity}</strong>
                    <button className="btn btn-outline btn-sm" onClick={() => updateQty(item.menu_item_id, 1)}><Plus size={13} /></button>
                  </div>
                  <div style={{ fontWeight: 800, minWidth: 68, textAlign: 'left', fontSize: 11 }}>
                    {fmtMoney(item.quantity * item.unit_price)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Discount & Tax */}
          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div className="form-field">
              <label>نوع الخصم</label>
              <select className="select" value={discountType} onChange={(e) => setDiscountType(e.target.value)}>
                <option value="none">بدون خصم</option>
                <option value="percent">نسبة مئوية (%)</option>
                <option value="fixed">مبلغ ثابت (ج.س)</option>
              </select>
            </div>
            {discountType !== 'none' && (
              <div className="form-field">
                <label>قيمة الخصم</label>
                <input type="number" className="input" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} />
              </div>
            )}
            <div className="form-field">
              <label>الضريبة (%)</label>
              <input type="number" className="input" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
            </div>
          </div>

          {/* Payment Method */}
          <div style={{ marginBottom: 12 }}>
            <label style={{ display: 'block', fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
              طريقة الدفع
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
              {['cash', 'bank'].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-sm ${paymentMethod === m ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setPaymentMethod(m)}
                >
                  <CreditCard size={14} />
                  {PAYMENT_METHOD_LABELS[m]}
                </button>
              ))}
            </div>
          </div>

          {/* Totals Summary */}
          <div style={{ background: 'var(--surface-2)', padding: 12, borderRadius: 10, display: 'grid', gap: 5, fontSize: 11.5, marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>المجموع الفرعي:</span>
              <span>{fmtMoney(subtotal)}</span>
            </div>
            {discountAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--danger)' }}>
                <span>الخصم:</span>
                <span>- {fmtMoney(discountAmount)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>الضريبة ({taxRate}%):</span>
              <span>{fmtMoney(taxAmount)}</span>
            </div>
            {effectiveDelivery > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>التوصيل:</span>
                <span>{fmtMoney(effectiveDelivery)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14.5, fontWeight: 800, color: 'var(--primary)', borderTop: '1px solid var(--border)', paddingTop: 6 }}>
              <span>الإجمالي المطلوب:</span>
              <span>{fmtMoney(grandTotal)}</span>
            </div>
          </div>

          <div style={{ display: 'grid', gap: 8 }}>
            {orderType === 'dine_in' && (
              <button
                className="btn btn-outline"
                disabled={submitting}
                onClick={handleSaveOpenTableOrder}
              >
                <Clock size={16} /> حفظ كطلب طاولة مفتوح (بدون إغلاق)
              </button>
            )}
            <button
              className="btn btn-success"
              style={{ padding: '11px 16px', fontSize: 13 }}
              disabled={submitting}
              onClick={handleCompleteAndPay}
            >
              <CheckCircle size={18} /> إتمام الدفع وإصدار الفاتورة
            </button>
          </div>
        </div>
      </div>

      {/* Table Picker Modal */}
      {showTableModal && (
        <div className="modal-backdrop">
          <div className="modal-box">
            <div className="modal-head">
              <h3 style={{ margin: 0 }}>إدارة الصالة والطاولات</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setShowTableModal(false)}>
                <X size={16} /> إغلاق
              </button>
            </div>
            <div className="modal-body">
              <div className="tables-grid">
                {tables.map((t) => (
                  <div
                    key={t.id}
                    className={`table-card ${t.status} ${selectedTableId === t.id ? 'selected' : ''}`}
                    onClick={() => handleSelectTable(t)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <strong>{t.name}</strong>
                      <span className={`badge ${t.status === 'occupied' ? 'badge-warning' : 'badge-success'}`}>
                        {t.status === 'occupied' ? 'مشغولة' : 'متاحة'}
                      </span>
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{t.zone} • {t.capacity} أفراد</div>
                    {t.status === 'occupied' && (
                      <div style={{ marginTop: 6, fontSize: 10.5, fontWeight: 700, color: 'var(--primary)' }}>
                        طلب: {fmtMoney(t.current_total)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <ReceiptModal order={receiptOrder} onClose={() => setReceiptOrder(null)} />
    </div>
  );
}
