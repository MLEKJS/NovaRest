import React, { useEffect, useState } from 'react';
import { Receipt, RotateCcw, Ban, CheckCircle, Eye, Filter, X } from 'lucide-react';
import { api, fmtMoney, ORDER_STATUS_LABELS, ORDER_TYPE_LABELS, PAYMENT_METHOD_LABELS } from '../api';
import ReceiptModal from '../components/ReceiptModal';

export default function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [discountOnly, setDiscountOnly] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [receiptOrder, setReceiptOrder] = useState(null);
  const [refundTarget, setRefundTarget] = useState(null);
  const [refundReason, setRefundReason] = useState('طلب العميل / خطأ بالطلب');
  const [refundRestock, setRefundRestock] = useState(true);
  const [refundQtys, setRefundQtys] = useState({});
  const [msg, setMsg] = useState('');

  const load = async () => {
    const params = {};
    if (statusFilter) params.status = statusFilter;
    if (typeFilter) params.order_type = typeFilter;
    if (discountOnly) params.has_discount = 'true';
    if (fromDate && toDate) {
      params.from = fromDate;
      params.to = toDate;
    }
    const list = await api.getOrders(params);
    setOrders(list);
  };

  useEffect(() => {
    load();
  }, [statusFilter, typeFilter, discountOnly, fromDate, toDate]);

  const handleCheckoutOpen = async (order) => {
    await api.checkoutOrder(order.id, { payment_method: 'cash' });
    setMsg(`تم تحصيل الفاتورة ${order.invoice_number} وإغلاق الطاولة بنجاح.`);
    load();
  };

  const handleCancel = async (order) => {
    const reason = window.prompt('سبب إلغاء الطلب:', 'إلغاء بناءً على طلب العميل');
    if (reason === null) return;
    await api.cancelOrder(order.id, reason);
    setMsg(`تم إلغاء الفاتورة ${order.invoice_number}.`);
    load();
  };

  const openRefundModal = (order) => {
    const initial = {};
    (order.items || []).forEach((it) => {
      initial[it.id] = Math.max(0, it.quantity - (it.refunded_qty || 0));
    });
    setRefundQtys(initial);
    setRefundTarget(order);
  };

  const submitRefund = async () => {
    const items = Object.entries(refundQtys)
      .map(([order_item_id, quantity]) => ({ order_item_id: Number(order_item_id), quantity: Number(quantity) }))
      .filter((x) => x.quantity > 0);
    await api.refundOrder(refundTarget.id, {
      reason: refundReason,
      items,
      restock: refundRestock
    });
    setMsg(`تم تسجيل المرتجع للفاتورة ${refundTarget.invoice_number} بنجاح.`);
    setRefundTarget(null);
    load();
  };

  const summary = orders.reduce(
    (acc, o) => {
      if (o.status !== 'cancelled') {
        acc.total += Number(o.total_amount || 0);
        acc.discounts += Number(o.discount_amount || 0);
        acc.refunds += Number(o.refund_amount || 0);
      } else {
        acc.cancelledCount += 1;
      }
      return acc;
    },
    { total: 0, discounts: 0, refunds: 0, cancelledCount: 0 }
  );

  return (
    <div>
      {msg && <div className="alert alert-success">{msg}</div>}

      <div className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-label">إجمالي الفواتير المعروضة</div>
            <div className="kpi-value">{fmtMoney(summary.total)}</div>
            <div className="kpi-sub">{orders.length} فاتورة</div>
          </div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">إجمالي الخصومات الممنوحة</div>
            <div className="kpi-value" style={{ color: 'var(--warning)' }}>{fmtMoney(summary.discounts)}</div>
          </div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">إجمالي المرتجعات</div>
            <div className="kpi-value" style={{ color: 'var(--danger)' }}>{fmtMoney(summary.refunds)}</div>
          </div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">الطلبات الملغاة</div>
            <div className="kpi-value">{summary.cancelledCount}</div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title"><Receipt size={18} /> سجل المبيعات والفواتير والمرتجعات</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <Filter size={15} color="#64748b" />
            <select className="select" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">كل الحالات</option>
              <option value="completed">مكتمل</option>
              <option value="open">مفتوح</option>
              <option value="partially_refunded">مرتجع جزئي</option>
              <option value="refunded">مرتجع كلي</option>
              <option value="cancelled">ملغى</option>
            </select>
            <select className="select" style={{ width: 'auto' }} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="">كل الأنواع</option>
              <option value="dine_in">صالة / طاولات</option>
              <option value="takeaway">تيك أواي</option>
              <option value="delivery">دليفري</option>
            </select>
            <input type="date" className="input" style={{ width: 'auto' }} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            <input type="date" className="input" style={{ width: 'auto' }} value={toDate} onChange={(e) => setToDate(e.target.value)} />
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
              <input type="checkbox" checked={discountOnly} onChange={(e) => setDiscountOnly(e.target.checked)} />
              بخصم فقط
            </label>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>رقم الفاتورة</th>
                <th>التاريخ والوقت</th>
                <th>النوع / العميل</th>
                <th>الدفع</th>
                <th>الخصم</th>
                <th>الإجمالي</th>
                <th>التكلفة (COGS)</th>
                <th>المرتجع</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const st = ORDER_STATUS_LABELS[o.status] || { label: o.status, cls: 'badge-neutral' };
                return (
                  <tr key={o.id}>
                    <td style={{ fontWeight: 700 }}>{o.invoice_number}</td>
                    <td style={{ fontSize: 10.5 }}>{o.created_at}</td>
                    <td>
                      <div>{ORDER_TYPE_LABELS[o.order_type]}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                        {o.table_name || o.customer_name || '-'}
                      </div>
                    </td>
                    <td>{PAYMENT_METHOD_LABELS[o.payment_method] || o.payment_method}</td>
                    <td style={{ color: o.discount_amount > 0 ? 'var(--warning)' : 'inherit' }}>
                      {o.discount_amount > 0 ? fmtMoney(o.discount_amount) : '-'}
                    </td>
                    <td style={{ fontWeight: 800 }}>{fmtMoney(o.total_amount)}</td>
                    <td style={{ color: 'var(--text-muted)' }}>{fmtMoney(o.total_cost)}</td>
                    <td style={{ color: o.refund_amount > 0 ? 'var(--danger)' : 'inherit' }}>
                      {o.refund_amount > 0 ? fmtMoney(o.refund_amount) : '-'}
                    </td>
                    <td>
                      <span className={`badge ${st.cls}`}>{st.label}</span>
                      {o.cancel_reason && <div style={{ fontSize: 9.5, color: '#b91c1c' }}>{o.cancel_reason}</div>}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 5 }}>
                        <button className="btn btn-outline btn-sm" title="عرض الفاتورة" onClick={() => setReceiptOrder(o)}>
                          <Eye size={14} />
                        </button>
                        {o.status === 'open' && (
                          <button className="btn btn-success btn-sm" title="تحصيل كاش" onClick={() => handleCheckoutOpen(o)}>
                            <CheckCircle size={14} /> تحصيل
                          </button>
                        )}
                        {(o.status === 'completed' || o.status === 'partially_refunded') && (
                          <button className="btn btn-outline btn-sm" title="مرتجع" onClick={() => openRefundModal(o)}>
                            <RotateCcw size={14} /> مرتجع
                          </button>
                        )}
                        {o.status !== 'cancelled' && o.status !== 'refunded' && (
                          <button className="btn btn-outline btn-sm" style={{ color: 'var(--danger)' }} title="إلغاء" onClick={() => handleCancel(o)}>
                            <Ban size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Refund Modal */}
      {refundTarget && (
        <div className="modal-backdrop">
          <div className="modal-box">
            <div className="modal-head">
              <h3 style={{ margin: 0 }}>تسجيل مرتجع للفاتورة {refundTarget.invoice_number}</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setRefundTarget(null)}><X size={16} /></button>
            </div>
            <div className="modal-body">
              <div className="form-field" style={{ marginBottom: 12 }}>
                <label>سبب المرتجع</label>
                <input className="input" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, fontWeight: 700, fontSize: 11.5 }}>
                <input type="checkbox" checked={refundRestock} onChange={(e) => setRefundRestock(e.target.checked)} />
                إرجاع مكونات الأصناف إلى المخزون
              </label>
              <table>
                <thead>
                  <tr>
                    <th>الصنف</th>
                    <th>الكمية المتاحة للإرجاع</th>
                    <th>الكمية المرتجعة</th>
                  </tr>
                </thead>
                <tbody>
                  {(refundTarget.items || []).map((it) => {
                    const maxQty = Math.max(0, it.quantity - (it.refunded_qty || 0));
                    return (
                      <tr key={it.id}>
                        <td>{it.item_name}</td>
                        <td>{maxQty}</td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            max={maxQty}
                            className="input"
                            style={{ width: 90 }}
                            value={refundQtys[it.id] ?? 0}
                            onChange={(e) => setRefundQtys({ ...refundQtys, [it.id]: Math.min(maxQty, Math.max(0, Number(e.target.value))) })}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="modal-foot">
              <button className="btn btn-danger" onClick={submitRefund}>تأكيد المرتجع</button>
              <button className="btn btn-outline" onClick={() => setRefundTarget(null)}>إلغاء</button>
            </div>
          </div>
        </div>
      )}

      <ReceiptModal order={receiptOrder} onClose={() => setReceiptOrder(null)} />
    </div>
  );
}
