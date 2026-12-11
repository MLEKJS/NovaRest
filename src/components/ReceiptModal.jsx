import React from 'react';
import { Printer, X } from 'lucide-react';
import { fmtMoney, ORDER_TYPE_LABELS, PAYMENT_METHOD_LABELS } from '../api';

export default function ReceiptModal({ order, onClose }) {
  if (!order) return null;

  return (
    <div className="modal-backdrop">
      <div className="modal-box" style={{ maxWidth: 440 }}>
        <div className="modal-head no-print">
          <h3 style={{ margin: 0 }}>معاينة الفاتورة الضريبية</h3>
          <button className="btn btn-outline btn-sm" onClick={onClose}>
            <X size={16} /> إغلاق
          </button>
        </div>
        <div className="modal-body">
          <div className="receipt-box">
            <div style={{ textAlign: 'center', borderBottom: '1px dashed #cbd5e1', paddingBottom: 10, marginBottom: 10 }}>
              <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>مطعم نوفا</h2>
              <div style={{ color: '#64748b', fontSize: 12 }}>فاتورة مبيعات مبسطة</div>
              <div style={{ fontWeight: 700, marginTop: 6 }}>{order.invoice_number}</div>
              <div style={{ fontSize: 11.5, color: '#475569' }}>{order.created_at}</div>
            </div>

            <div style={{ fontSize: 12.5, marginBottom: 10, display: 'grid', gap: 3 }}>
              <div>نوع الطلب: <strong>{ORDER_TYPE_LABELS[order.order_type] || order.order_type}</strong></div>
              {order.table_name && <div>الطاولة: <strong>{order.table_name}</strong></div>}
              {order.customer_name && <div>العميل: <strong>{order.customer_name}</strong> {order.customer_phone ? `(${order.customer_phone})` : ''}</div>}
              {order.delivery_address && <div>العنوان: {order.delivery_address}</div>}
              <div>الكاشير: {order.cashier_name}</div>
            </div>

            <table style={{ fontSize: 12, marginBottom: 10 }}>
              <thead>
                <tr>
                  <th style={{ padding: '5px 4px' }}>الصنف</th>
                  <th style={{ padding: '5px 4px' }}>ك</th>
                  <th style={{ padding: '5px 4px' }}>السعر</th>
                  <th style={{ padding: '5px 4px' }}>الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {(order.items || []).map((it) => (
                  <tr key={it.id}>
                    <td style={{ padding: '5px 4px' }}>{it.item_name}</td>
                    <td style={{ padding: '5px 4px' }}>{it.quantity}</td>
                    <td style={{ padding: '5px 4px' }}>{Number(it.unit_price).toFixed(2)}</td>
                    <td style={{ padding: '5px 4px', fontWeight: 700 }}>{Number(it.total_price).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ borderTop: '1px dashed #cbd5e1', paddingTop: 8, display: 'grid', gap: 4, fontSize: 12.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>المجموع الفرعي:</span>
                <span>{fmtMoney(order.subtotal)}</span>
              </div>
              {Number(order.discount_amount) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#dc2626' }}>
                  <span>الخصم:</span>
                  <span>- {fmtMoney(order.discount_amount)}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>ضريبة القيمة المضافة ({order.tax_rate}%):</span>
                <span>{fmtMoney(order.tax_amount)}</span>
              </div>
              {Number(order.delivery_fee) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>رسوم التوصيل:</span>
                  <span>{fmtMoney(order.delivery_fee)}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, fontWeight: 800, borderTop: '1px solid #cbd5e1', paddingTop: 6, marginTop: 4 }}>
                <span>الإجمالي النهائي:</span>
                <span>{fmtMoney(order.total_amount)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#475569', marginTop: 4 }}>
                <span>طريقة الدفع:</span>
                <span>{PAYMENT_METHOD_LABELS[order.payment_method] || order.payment_method}</span>
              </div>
              {order.payments && order.payments.length > 1 && (
                <div style={{ fontSize: 11.5, color: '#64748b' }}>
                  {order.payments.map((p, idx) => (
                    <div key={idx}>• {PAYMENT_METHOD_LABELS[p.method]}: {fmtMoney(p.amount)}</div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ textAlign: 'center', marginTop: 14, color: '#64748b', fontSize: 11.5 }}>
              شكراً لزيارتكم ونتمنى لكم وجبة شهية!
            </div>
          </div>
        </div>
        <div className="modal-foot no-print">
          <button className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={16} /> طباعة الفاتورة
          </button>
          <button className="btn btn-outline" onClick={onClose}>إغلاق</button>
        </div>
      </div>
    </div>
  );
}
