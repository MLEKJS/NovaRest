import React, { useEffect, useState } from 'react';
import { ClipboardCheck, Plus, CheckCircle, Save, Eye } from 'lucide-react';
import { api, fmtMoney, fmtNum, STOCKTAKE_PERIOD_LABELS } from '../api';

export default function StocktakePage() {
  const [stocktakes, setStocktakes] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [activeSt, setActiveSt] = useState(null);

  const [periodType, setPeriodType] = useState('daily');
  const [deptId, setDeptId] = useState('');
  const [singleItemId, setSingleItemId] = useState('');
  const [notes, setNotes] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [sts, depts, items] = await Promise.all([
        api.getStocktakes(),
        api.getDepartments(),
        api.getInventory()
      ]);
      setStocktakes(Array.isArray(sts) ? sts : []);
      setDepartments(Array.isArray(depts) ? depts : []);
      setInventoryItems(Array.isArray(items) ? items : []);
    } catch (e) {
      setErr(e.message || 'تعذر تحميل بيانات الجرد');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleStartStocktake = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      const created = await api.createStocktake({
        period_type: periodType,
        department_id: deptId ? Number(deptId) : null,
        item_ids: singleItemId ? [Number(singleItemId)] : null,
        notes
      });
      setActiveSt(created);
      setNotes('');
      setMsg(`تم فتح جلسة جرد جديدة (${created.code}). أدخل الكميات الفعلية ثم اعتمد التسوية.`);
      load();
    } catch (e2) {
      setErr(e2.message || 'تعذر إنشاء كشف الجرد');
    } finally {
      setBusy(false);
    }
  };

  const handleActualChange = (itemId, val) => {
    setActiveSt((prev) => {
      const updatedItems = prev.items.map((row) => {
        if (row.item_id !== itemId) return row;
        const actual = val === '' ? 0 : Number(val);
        const variance = Math.round((actual - row.system_qty) * 10000) / 10000;
        const vCost = Math.round(variance * row.unit_cost * 100) / 100;
        let status = 'match';
        if (variance < -0.0001) status = 'deficit';
        else if (variance > 0.0001) status = 'surplus';
        return { ...row, actual_qty: val, variance_qty: variance, variance_cost: vCost, status };
      });
      return { ...prev, items: updatedItems };
    });
  };

  const handleSaveOrPost = async (postNow) => {
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      const updated = await api.updateStocktake(activeSt.id, {
        post: postNow,
        notes: activeSt.notes,
        items: activeSt.items.map((row) => ({
          item_id: row.item_id,
          unit_name: row.unit_name,
          actual_qty: Number(row.actual_qty) || 0,
          notes: row.notes || ''
        }))
      });
      setActiveSt(updated);
      setMsg(postNow ? `تم اعتماد الجرد ${updated.code} وترحيل تسويات العجز والزيادة للمخزون!` : 'تم حفظ مسودة الجرد.');
      load();
    } catch (e) {
      setErr(e.message || 'تعذر حفظ الجرد');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {msg && <div className="alert alert-success">{msg}</div>}
      {err && <div className="alert alert-danger">{err}</div>}

      {/* Create Stocktake Form */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-header">
          <h3 className="card-title"><ClipboardCheck size={18} /> بدء جلسة جرد جديدة (يومي / أسبوعي / شهري)</h3>
        </div>
        <form onSubmit={handleStartStocktake} className="form-grid" style={{ alignItems: 'end' }}>
          <div className="form-field">
            <label>نوع الجرد</label>
            <select className="select" value={periodType} onChange={(e) => setPeriodType(e.target.value)}>
              <option value="daily">جرد يومي</option>
              <option value="weekly">جرد أسبوعي</option>
              <option value="monthly">جرد شهري</option>
            </select>
          </div>
          <div className="form-field">
            <label>القسم (أو جميع الأقسام)</label>
            <select className="select" value={deptId} onChange={(e) => { setDeptId(e.target.value); setSingleItemId(''); }}>
              <option value="">كل الأقسام (جرد شامل)</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div className="form-field">
            <label>صنف محدد منفصل (اختياري)</label>
            <select className="select" value={singleItemId} onChange={(e) => setSingleItemId(e.target.value)}>
              <option value="">جميع أصناف النطاق المحدد</option>
              {inventoryItems.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
            </select>
          </div>
          <div className="form-field">
            <label>ملاحظات الجرد</label>
            <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="مثال: جرد نهاية الوردية المسائية" />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={busy}>
              <Plus size={16} /> إنشاء كشف الجرد
            </button>
          </div>
        </form>
      </div>

      {/* Active Stocktake Worksheet */}
      {activeSt && (
        <div className="card" style={{ marginBottom: 18, borderColor: 'var(--primary)' }}>
          <div className="card-header">
            <div>
              <h3 className="card-title">
                كشف الجرد: {activeSt.code} ({STOCKTAKE_PERIOD_LABELS[activeSt.period_type]})
              </h3>
              <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                القسم: {activeSt.department_name || 'جرد شامل'} • الحالة: {activeSt.status === 'posted' ? 'معتمد ومُرحّل' : 'مسودة قيد الإدخال'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {activeSt.status !== 'posted' && (
                <>
                  <button className="btn btn-outline" onClick={() => handleSaveOrPost(false)} disabled={busy}>
                    <Save size={15} /> حفظ مسودة
                  </button>
                  <button className="btn btn-success" onClick={() => handleSaveOrPost(true)} disabled={busy}>
                    <CheckCircle size={15} /> اعتماد وترحيل الفروقات
                  </button>
                </>
              )}
              <button className="btn btn-outline btn-sm" onClick={() => setActiveSt(null)}>إغلاق</button>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>الصنف</th>
                  <th>القسم</th>
                  <th>الوحدة</th>
                  <th>الرصيد بالنظام</th>
                  <th>الكمية الفعلية (الجرد)</th>
                  <th>الفرق (عجز / زيادة)</th>
                  <th>قيمة الفرق</th>
                  <th>النتيجة</th>
                </tr>
              </thead>
              <tbody>
                {(activeSt.items || []).map((row) => (
                  <tr key={row.item_id}>
                    <td style={{ fontWeight: 700 }}>{row.item_name}</td>
                    <td>{row.department_name}</td>
                    <td>{row.unit_label}</td>
                    <td style={{ fontWeight: 700 }}>{fmtNum(row.system_qty)}</td>
                    <td>
                      {activeSt.status === 'posted' ? (
                        <strong>{fmtNum(row.actual_qty)}</strong>
                      ) : (
                        <input
                          type="number"
                          step="0.01"
                          className="input"
                          style={{ width: 110 }}
                          value={row.actual_qty}
                          onChange={(e) => handleActualChange(row.item_id, e.target.value)}
                        />
                      )}
                    </td>
                    <td style={{ fontWeight: 800, color: row.variance_qty < 0 ? 'var(--danger)' : row.variance_qty > 0 ? 'var(--info)' : 'var(--success)' }}>
                      {row.variance_qty > 0 ? '+' : ''}{fmtNum(row.variance_qty)}
                    </td>
                    <td style={{ fontWeight: 700, color: row.variance_cost < 0 ? 'var(--danger)' : row.variance_cost > 0 ? 'var(--info)' : 'inherit' }}>
                      {fmtMoney(row.variance_cost)}
                    </td>
                    <td>
                      {row.status === 'deficit' && <span className="badge badge-danger">عجز</span>}
                      {row.status === 'surplus' && <span className="badge badge-info">زيادة</span>}
                      {row.status === 'match' && <span className="badge badge-success">مطابق</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stocktake History */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">سجل جلسات الجرد السابقة</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>رقم الجرد</th>
                <th>النوع</th>
                <th>النطاق / القسم</th>
                <th>تاريخ الإنشاء</th>
                <th>عدد الأصناف</th>
                <th>مطابق</th>
                <th>عجز</th>
                <th>زيادة</th>
                <th>صافي فرق التكلفة</th>
                <th>الحالة</th>
                <th>عرض</th>
              </tr>
            </thead>
            <tbody>
              {stocktakes.map((s) => (
                <tr key={s.id}>
                  <td style={{ fontWeight: 700 }}>{s.code}</td>
                  <td>{STOCKTAKE_PERIOD_LABELS[s.period_type]}</td>
                  <td>{s.department_name || 'شامل'}</td>
                  <td style={{ fontSize: 10.5 }}>{s.created_at}</td>
                  <td>{s.summary?.total_items ?? 0}</td>
                  <td><span className="badge badge-success">{s.summary?.matched ?? 0}</span></td>
                  <td><span className="badge badge-danger">{s.summary?.deficits ?? 0}</span></td>
                  <td><span className="badge badge-info">{s.summary?.surpluses ?? 0}</span></td>
                  <td style={{ fontWeight: 700, color: (s.summary?.net_variance_cost ?? 0) < 0 ? 'var(--danger)' : 'var(--success)' }}>
                    {fmtMoney(s.summary?.net_variance_cost ?? 0)}
                  </td>
                  <td>
                    <span className={`badge ${s.status === 'posted' ? 'badge-success' : 'badge-warning'}`}>
                      {s.status === 'posted' ? 'معتمد' : 'مسودة'}
                    </span>
                  </td>
                  <td>
                    <button className="btn btn-outline btn-sm" onClick={() => setActiveSt(s)}>
                      <Eye size={14} /> فتح
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
