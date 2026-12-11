import React, { useEffect, useState } from 'react';
import { BarChart3, DollarSign, Wallet, Calendar, Plus, Trash2 } from 'lucide-react';
import { api, fmtMoney, fmtNum, ORDER_TYPE_LABELS, PAYMENT_METHOD_LABELS } from '../api';

export default function FinanceReportsPage() {
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;

  const [tab, setTab] = useState('pnl');
  const [fromDate, setFromDate] = useState(monthStart);
  const [toDate, setToDate] = useState(today);
  const [report, setReport] = useState(null);
  const [expenses, setExpenses] = useState([]);

  const [expForm, setExpForm] = useState({
    category: 'رواتب وأجور',
    description: '',
    amount: '',
    payment_method: 'cash',
    expense_date: today,
    notes: ''
  });
  const [msg, setMsg] = useState('');

  const load = async () => {
    const [rep, exps] = await Promise.all([
      api.getFinancialReport({ from: fromDate, to: toDate }),
      api.getExpenses({ from: fromDate, to: toDate })
    ]);
    setReport(rep);
    setExpenses(exps);
  };

  useEffect(() => {
    load();
  }, [fromDate, toDate]);

  const setPreset = (mode) => {
    if (mode === 'today') {
      setFromDate(today);
      setToDate(today);
    } else if (mode === 'month') {
      setFromDate(monthStart);
      setToDate(today);
    }
  };

  const handleAddExpense = async (e) => {
    e.preventDefault();
    await api.createExpense({ ...expForm, amount: Number(expForm.amount) });
    setExpForm({ ...expForm, description: '', amount: '', notes: '' });
    setMsg('تم تسجيل المصروف بنجاح.');
    load();
  };

  const handleDeleteExpense = async (id) => {
    await api.deleteExpense(id);
    load();
  };

  if (!report) return <div className="card">جاري إعداد التقارير المالية...</div>;

  const { sales, costs_and_profit: cp, purchases, expenses_by_category, top_menu_items, daily_trend } = report;

  return (
    <div>
      {msg && <div className="alert alert-success">{msg}</div>}

      {/* Period Filter */}
      <div className="card" style={{ marginBottom: 16, padding: '12px 16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Calendar size={16} color="var(--primary)" />
            <strong>الفترة:</strong>
            <button className="btn btn-outline btn-sm" onClick={() => setPreset('today')}>تقرير اليوم</button>
            <button className="btn btn-outline btn-sm" onClick={() => setPreset('month')}>تقرير الشهر الحالي</button>
            <input type="date" className="input" style={{ width: 'auto' }} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            <span>إلى</span>
            <input type="date" className="input" style={{ width: 'auto' }} value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            فترة التقرير: {report.period.from} ← {report.period.to}
          </div>
        </div>
      </div>

      <div className="tabs-bar">
        <button className={`tab-pill ${tab === 'pnl' ? 'active' : ''}`} onClick={() => setTab('pnl')}>
          <DollarSign size={16} /> قائمة الدخل وصافي الربح (P&L)
        </button>
        <button className={`tab-pill ${tab === 'sales' ? 'active' : ''}`} onClick={() => setTab('sales')}>
          <BarChart3 size={16} /> تقارير المبيعات اليومية والأصناف
        </button>
        <button className={`tab-pill ${tab === 'expenses' ? 'active' : ''}`} onClick={() => setTab('expenses')}>
          <Wallet size={16} /> المصروفات التشغيلية ({expenses.length})
        </button>
      </div>

      {tab === 'pnl' && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div>
                <div className="kpi-label">صافي الإيرادات (بدون الضريبة)</div>
                <div className="kpi-value">{fmtMoney(sales.net_revenue_excl_tax)}</div>
                <div className="kpi-sub">شامل الضريبة: {fmtMoney(sales.net_sales_incl_tax)}</div>
              </div>
            </div>
            <div className="kpi-card">
              <div>
                <div className="kpi-label">تكلفة الاستهلاك من المخزون (COGS)</div>
                <div className="kpi-value" style={{ color: 'var(--warning)' }}>{fmtMoney(cp.cogs)}</div>
                <div className="kpi-sub">نسبة تكلفة الطعام: {cp.food_cost_percent}%</div>
              </div>
            </div>
            <div className="kpi-card">
              <div>
                <div className="kpi-label">مجمل الربح (Gross Profit)</div>
                <div className="kpi-value" style={{ color: 'var(--info)' }}>{fmtMoney(cp.gross_profit)}</div>
                <div className="kpi-sub">هامش مجمل الربح: {cp.gross_margin_percent}%</div>
              </div>
            </div>
            <div className="kpi-card">
              <div>
                <div className="kpi-label">صافي الربح (Net Profit)</div>
                <div className="kpi-value" style={{ color: cp.net_profit >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                  {fmtMoney(cp.net_profit)}
                </div>
                <div className="kpi-sub">هامش صافي الربح: {cp.net_margin_percent}%</div>
              </div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <div className="card-header"><h3 className="card-title">ملخص قائمة الدخل (الإيرادات والمصروفات)</h3></div>
              <table>
                <tbody>
                  <tr>
                    <td>إجمالي المبيعات قبل الخصم</td>
                    <td style={{ fontWeight: 700 }}>{fmtMoney(sales.gross_sales)}</td>
                  </tr>
                  <tr>
                    <td>(-) الخصومات الممنوحة</td>
                    <td style={{ color: 'var(--danger)' }}>- {fmtMoney(sales.total_discounts)}</td>
                  </tr>
                  <tr>
                    <td>(-) المرتجعات</td>
                    <td style={{ color: 'var(--danger)' }}>- {fmtMoney(sales.total_refunds)}</td>
                  </tr>
                  <tr>
                    <td>(-) ضريبة القيمة المضافة المحصلة</td>
                    <td>- {fmtMoney(sales.total_tax)}</td>
                  </tr>
                  <tr style={{ background: '#f8fafc', fontWeight: 800 }}>
                    <td>صافي إيراد المبيعات</td>
                    <td>{fmtMoney(sales.net_revenue_excl_tax)}</td>
                  </tr>
                  <tr>
                    <td>(-) تكلفة استهلاك المخزون (بناءً على المبيعات والوصفات)</td>
                    <td style={{ color: 'var(--warning)', fontWeight: 700 }}>- {fmtMoney(cp.cogs)}</td>
                  </tr>
                  <tr style={{ background: '#f0fdf4', fontWeight: 800 }}>
                    <td>مجمل الربح (Gross Profit)</td>
                    <td style={{ color: 'var(--success)' }}>{fmtMoney(cp.gross_profit)} ({cp.gross_margin_percent}%)</td>
                  </tr>
                  <tr>
                    <td>(-) تكلفة الهالك والتالف ({cp.waste_count} عملية)</td>
                    <td style={{ color: 'var(--danger)' }}>- {fmtMoney(cp.waste_cost)}</td>
                  </tr>
                  <tr>
                    <td>(-) إجمالي المصروفات التشغيلية</td>
                    <td style={{ color: 'var(--danger)' }}>- {fmtMoney(cp.operating_expenses)}</td>
                  </tr>
                  <tr style={{ background: '#fff7ed', fontSize: 13.5, fontWeight: 800 }}>
                    <td>صافي الربح النهائي</td>
                    <td style={{ color: cp.net_profit >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                      {fmtMoney(cp.net_profit)} ({cp.net_margin_percent}%)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div style={{ display: 'grid', gap: 16 }}>
              <div className="card">
                <div className="card-header"><h3 className="card-title">توزيع المصروفات حسب الفئة</h3></div>
                {expenses_by_category.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)' }}>لا توجد مصروفات مسجلة في هذه الفترة.</div>
                ) : (
                  <table>
                    <thead>
                      <tr><th>الفئة</th><th>العدد</th><th>المبلغ</th></tr>
                    </thead>
                    <tbody>
                      {expenses_by_category.map((e) => (
                        <tr key={e.category}>
                          <td style={{ fontWeight: 700 }}>{e.category}</td>
                          <td>{e.count}</td>
                          <td style={{ fontWeight: 700 }}>{fmtMoney(e.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="card">
                <div className="card-header"><h3 className="card-title">المشتريات حسب الأقسام ({fmtMoney(purchases.total_purchases)})</h3></div>
                <table>
                  <thead><tr><th>القسم</th><th>إجمالي المشتريات</th></tr></thead>
                  <tbody>
                    {purchases.by_department.map((d) => (
                      <tr key={d.department_name}>
                        <td>{d.department_name}</td>
                        <td style={{ fontWeight: 700 }}>{fmtMoney(d.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 'sales' && (
        <div style={{ display: 'grid', gap: 18 }}>
          <div className="grid-2">
            <div className="card">
              <div className="card-header"><h3 className="card-title">المبيعات حسب نوع الطلب</h3></div>
              <table>
                <thead><tr><th>نوع الطلب</th><th>عدد الفواتير</th><th>الإجمالي</th></tr></thead>
                <tbody>
                  {Object.entries(sales.by_order_type).map(([k, v]) => (
                    <tr key={k}>
                      <td style={{ fontWeight: 700 }}>{ORDER_TYPE_LABELS[k] || k}</td>
                      <td>{v.count}</td>
                      <td style={{ fontWeight: 700 }}>{fmtMoney(v.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="card">
              <div className="card-header"><h3 className="card-title">المبيعات حسب طريقة الدفع</h3></div>
              <table>
                <thead><tr><th>طريقة الدفع</th><th>عدد العمليات</th><th>الإجمالي</th></tr></thead>
                <tbody>
                  {Object.entries(sales.by_payment_method).map(([k, v]) => (
                    <tr key={k}>
                      <td style={{ fontWeight: 700 }}>{PAYMENT_METHOD_LABELS[k] || k}</td>
                      <td>{v.count}</td>
                      <td style={{ fontWeight: 700 }}>{fmtMoney(v.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h3 className="card-title">أعلى الوجبات مبيعاً وربحية</h3></div>
            <table>
              <thead>
                <tr>
                  <th>الوجبة</th>
                  <th>الكمية المباعة</th>
                  <th>إجمالي الإيراد</th>
                  <th>تكلفة الاستهلاك</th>
                  <th>الربح</th>
                  <th>هامش الربح</th>
                </tr>
              </thead>
              <tbody>
                {top_menu_items.map((it) => (
                  <tr key={it.menu_item_id}>
                    <td style={{ fontWeight: 700 }}>{it.item_name}</td>
                    <td>{fmtNum(it.qty_sold)}</td>
                    <td style={{ fontWeight: 700 }}>{fmtMoney(it.revenue)}</td>
                    <td style={{ color: 'var(--warning)' }}>{fmtMoney(it.cogs)}</td>
                    <td style={{ fontWeight: 800, color: 'var(--success)' }}>{fmtMoney(it.profit)}</td>
                    <td><span className="badge badge-success">{it.margin_percent}%</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card">
            <div className="card-header"><h3 className="card-title">الأداء اليومي خلال الفترة</h3></div>
            <table>
              <thead>
                <tr><th>التاريخ</th><th>عدد الطلبات</th><th>المبيعات</th><th>التكلفة (COGS)</th><th>مجمل الربح</th></tr>
              </thead>
              <tbody>
                {daily_trend.map((d) => (
                  <tr key={d.date}>
                    <td style={{ fontWeight: 700 }}>{d.date}</td>
                    <td>{d.orders_count}</td>
                    <td style={{ fontWeight: 700 }}>{fmtMoney(d.sales)}</td>
                    <td>{fmtMoney(d.cogs)}</td>
                    <td style={{ fontWeight: 800, color: 'var(--success)' }}>{fmtMoney(d.gross_profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="grid-2">
          <div className="card">
            <div className="card-header"><h3 className="card-title">سجل المصروفات التشغيلية</h3></div>
            <table>
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>الفئة</th>
                  <th>الوصف</th>
                  <th>الدفع</th>
                  <th>المبلغ</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td>{ex.expense_date}</td>
                    <td><span className="badge badge-neutral">{ex.category}</span></td>
                    <td>{ex.description}</td>
                    <td>{PAYMENT_METHOD_LABELS[ex.payment_method] || ex.payment_method}</td>
                    <td style={{ fontWeight: 800, color: 'var(--danger)' }}>{fmtMoney(ex.amount)}</td>
                    <td>
                      <button className="btn btn-outline btn-sm" onClick={() => handleDeleteExpense(ex.id)}>
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card">
            <div className="card-header"><h3 className="card-title">تسجيل مصروف تشغيلي جديد</h3></div>
            <form onSubmit={handleAddExpense} style={{ display: 'grid', gap: 12 }}>
              <div className="form-field">
                <label>فئة المصروف</label>
                <select className="select" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}>
                  <option value="رواتب وأجور">رواتب وأجور</option>
                  <option value="إيجار">إيجار</option>
                  <option value="كهرباء ومياه وغاز">كهرباء ومياه وغاز</option>
                  <option value="صيانة وتشغيل">صيانة وتشغيل</option>
                  <option value="تسويق وإعلانات">تسويق وإعلانات</option>
                  <option value="نقل وتوصيل">نقل وتوصيل</option>
                  <option value="مصروفات نثرية">مصروفات نثرية</option>
                </select>
              </div>
              <div className="form-field">
                <label>الوصف *</label>
                <input required className="input" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} placeholder="مثال: فاتورة كهرباء شهر ديسمبر" />
              </div>
              <div className="form-grid">
                <div className="form-field">
                  <label>المبلغ *</label>
                  <input type="number" step="0.01" required className="input" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} />
                </div>
                <div className="form-field">
                  <label>التاريخ</label>
                  <input type="date" className="input" value={expForm.expense_date} onChange={(e) => setExpForm({ ...expForm, expense_date: e.target.value })} />
                </div>
                <div className="form-field">
                  <label>طريقة الدفع</label>
                  <select className="select" value={expForm.payment_method} onChange={(e) => setExpForm({ ...expForm, payment_method: e.target.value })}>
                    <option value="cash">كاش</option>
                    <option value="bank">بنك</option>
                  </select>
                </div>
              </div>
              <button type="submit" className="btn btn-primary"><Plus size={16} /> تسجيل المصروف</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
