import React, { useEffect, useState } from 'react';
import {
  TrendingUp, ShoppingBag, DollarSign, Package, AlertTriangle,
  UtensilsCrossed, ArrowUpLeft, RefreshCw
} from 'lucide-react';
import { api, fmtMoney, fmtNum, ORDER_STATUS_LABELS, ORDER_TYPE_LABELS } from '../api';

export default function DashboardPage({ onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const d = await api.getDashboard();
      setData(d);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading && !data) return <div className="card">جاري تحميل لوحة التحكم...</div>;
  if (!data) return null;

  return (
    <div>
      {data.low_stock_count > 0 && (
        <div className="alert alert-warning" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertTriangle size={20} />
            <span>تنبيه المخزون: يوجد {data.low_stock_count} أصناف وصلت إلى الحد الأدنى أو أقل وتحتاج إلى إعادة طلب.</span>
          </div>
          <button className="btn btn-outline btn-sm" onClick={() => onNavigate('inventory')}>
            مراجعة النواقص <ArrowUpLeft size={14} />
          </button>
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-label">مبيعات اليوم</div>
            <div className="kpi-value" style={{ color: 'var(--primary)' }}>{fmtMoney(data.today_sales)}</div>
            <div className="kpi-sub">{data.today_orders} طلب مكتمل اليوم</div>
          </div>
          <div className="kpi-icon" style={{ background: '#fff7ed', color: '#ea580c' }}>
            <TrendingUp size={22} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">مبيعات الشهر الحالي</div>
            <div className="kpi-value">{fmtMoney(data.month_sales)}</div>
            <div className="kpi-sub">صافي ربح الشهر: {fmtMoney(data.month_profit)}</div>
          </div>
          <div className="kpi-icon" style={{ background: '#dcfce7', color: '#16a34a' }}>
            <DollarSign size={22} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">قيمة المخزون الحالية</div>
            <div className="kpi-value">{fmtMoney(data.inventory_value)}</div>
            <div className="kpi-sub">مشتريات الشهر: {fmtMoney(data.month_purchases)}</div>
          </div>
          <div className="kpi-icon" style={{ background: '#dbeafe', color: '#2563eb' }}>
            <Package size={22} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">حالة الطاولات الآن</div>
            <div className="kpi-value">{data.tables_summary.occupied} / {data.tables_summary.total} مشغولة</div>
            <div className="kpi-sub">{data.tables_summary.available} طاولة متاحة للضيوف</div>
          </div>
          <div className="kpi-icon" style={{ background: '#fef3c7', color: '#d97706' }}>
            <UtensilsCrossed size={22} />
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title"><ShoppingBag size={18} /> أحدث الطلبات والفواتير</h3>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-outline btn-sm" onClick={load}><RefreshCw size={14} /></button>
              <button className="btn btn-primary btn-sm" onClick={() => onNavigate('pos')}>فتح الكاشير</button>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>رقم الفاتورة</th>
                  <th>النوع</th>
                  <th>الحالة</th>
                  <th>الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_orders.map((o) => {
                  const st = ORDER_STATUS_LABELS[o.status] || { label: o.status, cls: 'badge-neutral' };
                  return (
                    <tr key={o.id}>
                      <td style={{ fontWeight: 700 }}>{o.invoice_number}</td>
                      <td>
                        {ORDER_TYPE_LABELS[o.order_type]}
                        {o.table_name ? ` (${o.table_name})` : ''}
                      </td>
                      <td><span className={`badge ${st.cls}`}>{st.label}</span></td>
                      <td style={{ fontWeight: 700 }}>{fmtMoney(o.total_amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title"><AlertTriangle size={18} color="#d97706" /> أصناف منخفضة الرصيد</h3>
            <button className="btn btn-outline btn-sm" onClick={() => onNavigate('purchases')}>تسجيل مشتريات</button>
          </div>
          {data.low_stock_items.length === 0 ? (
            <div className="alert alert-success">جميع أصناف المخزون فوق الحد الأدنى حالياً.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>الصنف</th>
                    <th>القسم</th>
                    <th>الرصيد الحالي</th>
                    <th>الحد الأدنى</th>
                  </tr>
                </thead>
                <tbody>
                  {data.low_stock_items.map((it) => (
                    <tr key={it.id}>
                      <td style={{ fontWeight: 700 }}>{it.name}</td>
                      <td>{it.department_name}</td>
                      <td>
                        <span className="badge badge-danger">
                          {fmtNum(it.display_stock)} {it.display_unit_label}
                        </span>
                      </td>
                      <td>{fmtNum(it.display_min_stock)} {it.display_unit_label}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
