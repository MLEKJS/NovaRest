import React, { useEffect, useState } from 'react';
import {
  Package, Layers, ArrowLeftRight, Trash2, AlertTriangle, Plus, Scale, X
} from 'lucide-react';
import { api, fmtMoney, fmtNum, MOVEMENT_TYPE_LABELS } from '../api';

export default function InventoryPage() {
  const [tab, setTab] = useState('items');
  const [items, setItems] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [movements, setMovements] = useState([]);
  const [wasteList, setWasteList] = useState([]);

  const [deptFilter, setDeptFilter] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Add Item Modal
  const [showItemModal, setShowItemModal] = useState(false);
  const [newItem, setNewItem] = useState({
    name: '', department_id: '', group_name: 'عام', base_unit: 'g',
    display_unit: 'kg', purchase_unit: 'kg', purchase_unit_factor: 1000,
    min_stock_display: 5, opening_stock_display: 0, opening_unit_cost_display: 0
  });
  const [customUnitName, setCustomUnitName] = useState('');
  const [customUnitFactor, setCustomUnitFactor] = useState('');

  // Adjust Modal
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustForm, setAdjustForm] = useState({ direction: 'in', quantity: 1, unit_name: '', notes: '' });

  // Waste Modal
  const [showWasteModal, setShowWasteModal] = useState(false);
  const [wasteForm, setWasteForm] = useState({ item_id: '', quantity: 1, unit_name: '', reason: 'تلف', notes: '' });

  // Department form
  const [deptName, setDeptName] = useState('');
  const [deptDesc, setDeptDesc] = useState('');

  // Unit Converter
  const [convItemId, setConvItemId] = useState('');
  const [convQty, setConvQty] = useState(1);
  const [convFrom, setConvFrom] = useState('kg');
  const [convTo, setConvTo] = useState('g');
  const [convResult, setConvResult] = useState(null);

  const load = async () => {
    const params = {};
    if (deptFilter) params.department_id = deptFilter;
    if (lowOnly) params.low_stock = 'true';
    if (search) params.search = search;

    const [its, depts, movs, wst] = await Promise.all([
      api.getInventory(params),
      api.getDepartments(),
      api.getStockMovements({ limit: 120 }),
      api.getWaste()
    ]);
    setItems(its);
    setDepartments(depts);
    setMovements(movs);
    setWasteList(wst);
    if (!wasteForm.item_id && its.length > 0) {
      setWasteForm((f) => ({ ...f, item_id: its[0].id, unit_name: its[0].display_unit }));
    }
  };

  useEffect(() => {
    load();
  }, [deptFilter, lowOnly, search]);

  const handleCreateItem = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      const custom_units =
        customUnitName && Number(customUnitFactor) > 0
          ? [{ unit_name: customUnitName, unit_code: customUnitName, factor_to_base: Number(customUnitFactor) }]
          : [];
      await api.createInventoryItem({
        ...newItem,
        department_id: newItem.department_id ? Number(newItem.department_id) : null,
        custom_units
      });
      setShowItemModal(false);
      setCustomUnitName('');
      setCustomUnitFactor('');
      setMsg('تم إضافة الصنف إلى المخزون بنجاح.');
      load();
    } catch (error) {
      setErr(error.message);
    }
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    await api.adjustStock(adjustTarget.id, adjustForm);
    setAdjustTarget(null);
    setMsg('تم تسجيل حركة التسوية وتحديث الرصيد بنجاح.');
    load();
  };

  const handleWasteSubmit = async (e) => {
    e.preventDefault();
    await api.createWaste({
      ...wasteForm,
      item_id: Number(wasteForm.item_id),
      quantity: Number(wasteForm.quantity)
    });
    setShowWasteModal(false);
    setMsg('تم تسجيل الهالك والتالف وخصم الكمية وتحديث التكلفة.');
    load();
  };

  const handleAddDept = async (e) => {
    e.preventDefault();
    if (!deptName) return;
    await api.createDepartment({ name: deptName, description: deptDesc });
    setDeptName('');
    setDeptDesc('');
    setMsg('تم إضافة القسم بنجاح.');
    load();
  };

  const runUnitConvert = async () => {
    setErr('');
    try {
      const res = await api.convertUnit({
        item_id: convItemId ? Number(convItemId) : null,
        quantity: Number(convQty),
        from_unit: convFrom,
        to_unit: convTo
      });
      setConvResult(res);
    } catch (error) {
      setErr(error.message);
      setConvResult(null);
    }
  };

  const lowCount = items.filter((i) => i.is_low_stock).length;
  const selectedConvItem = items.find((i) => String(i.id) === String(convItemId));

  return (
    <div>
      {msg && <div className="alert alert-success">{msg}</div>}
      {lowCount > 0 && (
        <div className="alert alert-warning">
          <AlertTriangle size={18} />
          يوجد {lowCount} أصناف وصلت إلى الحد الأدنى للطلب وتحتاج إلى تزويد المخزون!
        </div>
      )}

      <div className="tabs-bar">
        <button className={`tab-pill ${tab === 'items' ? 'active' : ''}`} onClick={() => setTab('items')}>
          <Package size={16} /> أصناف المخزون والأرصدة
        </button>
        <button className={`tab-pill ${tab === 'departments' ? 'active' : ''}`} onClick={() => setTab('departments')}>
          <Layers size={16} /> الأقسام والمجموعات
        </button>
        <button className={`tab-pill ${tab === 'movements' ? 'active' : ''}`} onClick={() => setTab('movements')}>
          <ArrowLeftRight size={16} /> الوارد والمنصرف والرصيد
        </button>
        <button className={`tab-pill ${tab === 'waste' ? 'active' : ''}`} onClick={() => setTab('waste')}>
          <Trash2 size={16} /> الهالك والتالف ({wasteList.length})
        </button>
        <button className={`tab-pill ${tab === 'converter' ? 'active' : ''}`} onClick={() => setTab('converter')}>
          <Scale size={16} /> محول الوحدات
        </button>
      </div>

      {tab === 'items' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">أرصدة المخزون ووحدات القياس</h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input className="input" style={{ width: 190 }} placeholder="بحث بالاسم أو الكود..." value={search} onChange={(e) => setSearch(e.target.value)} />
              <select className="select" style={{ width: 'auto' }} value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
                <option value="">كل الأقسام</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
                النواقص فقط
              </label>
              <button className="btn btn-primary" onClick={() => { setErr(''); setShowItemModal(true); }}>
                <Plus size={16} /> صنف جديد
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>الكود</th>
                  <th>الصنف</th>
                  <th>القسم / المجموعة</th>
                  <th>الرصيد المتبقي</th>
                  <th>بالوحدة الأساسية</th>
                  <th>الحد الأدنى</th>
                  <th>متوسط التكلفة</th>
                  <th>قيمة الرصيد</th>
                  <th>الحالة</th>
                  <th>إجراء</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id}>
                    <td>{it.sku}</td>
                    <td style={{ fontWeight: 700 }}>{it.name}</td>
                    <td>
                      <div>{it.department_name}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{it.group_name}</div>
                    </td>
                    <td style={{ fontWeight: 800, fontSize: 12.5 }}>
                      {fmtNum(it.display_stock)} {it.display_unit_label}
                    </td>
                    <td style={{ color: 'var(--text-muted)', fontSize: 10.5 }}>
                      {fmtNum(it.current_stock, 0)} {it.base_unit_label}
                    </td>
                    <td>{fmtNum(it.display_min_stock)} {it.display_unit_label}</td>
                    <td>{fmtMoney(it.avg_cost_display)} / {it.display_unit_label}</td>
                    <td style={{ fontWeight: 700 }}>{fmtMoney(it.stock_value)}</td>
                    <td>
                      {it.is_low_stock ? (
                        <span className="badge badge-danger">منخفض / أعد الطلب</span>
                      ) : (
                        <span className="badge badge-success">متوفر</span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 5 }}>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            setAdjustTarget(it);
                            setAdjustForm({ direction: 'in', quantity: 1, unit_name: it.display_unit, notes: '' });
                          }}
                        >
                          تعديل رصيد
                        </button>
                        <button
                          className="btn btn-outline btn-sm"
                          style={{ color: 'var(--danger)' }}
                          title="حذف الصنف"
                          onClick={async () => {
                            if (!window.confirm(`حذف الصنف "${it.name}"؟`)) return;
                            await api.deleteInventoryItem(it.id);
                            setMsg(`تم حذف الصنف "${it.name}".`);
                            load();
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'departments' && (
        <div className="grid-2">
          <div className="card">
            <div className="card-header"><h3 className="card-title">الأقسام المسجلة</h3></div>
            <table>
              <thead>
                <tr>
                  <th>القسم</th>
                  <th>الوصف</th>
                  <th>عدد الأصناف</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {departments.map((d) => (
                  <tr key={d.id}>
                    <td style={{ fontWeight: 700 }}>{d.name}</td>
                    <td>{d.description}</td>
                    <td><span className="badge badge-info">{d.items_count} صنف</span></td>
                    <td>
                      <button
                        className="btn btn-outline btn-sm"
                        style={{ color: 'var(--danger)' }}
                        onClick={async () => {
                          if (!window.confirm(`حذف القسم "${d.name}"؟`)) return;
                          await api.deleteDepartment(d.id);
                          load();
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card">
            <div className="card-header"><h3 className="card-title">إضافة قسم مخزون جديد</h3></div>
            <form onSubmit={handleAddDept} style={{ display: 'grid', gap: 12 }}>
              <div className="form-field">
                <label>اسم القسم *</label>
                <input required className="input" value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="مثال: بحريات طازجة" />
              </div>
              <div className="form-field">
                <label>الوصف</label>
                <input className="input" value={deptDesc} onChange={(e) => setDeptDesc(e.target.value)} placeholder="وصف مختصر" />
              </div>
              <button type="submit" className="btn btn-primary">حفظ القسم</button>
            </form>
          </div>
        </div>
      )}

      {tab === 'movements' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">دفتر حركات المخزون (الوارد والمنصرف والرصيد)</h3>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>التاريخ والوقت</th>
                  <th>الصنف</th>
                  <th>نوع الحركة</th>
                  <th>الكمية المدخلة</th>
                  <th>التغير بالوحدة الأساسية</th>
                  <th>الرصيد المتبقي بعدها</th>
                  <th>التكلفة</th>
                  <th>ملاحظات</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => {
                  const mt = MOVEMENT_TYPE_LABELS[m.movement_type] || { label: m.movement_type, cls: 'badge-neutral' };
                  const isPositive = Number(m.base_qty_change) >= 0;
                  return (
                    <tr key={m.id}>
                      <td style={{ fontSize: 10.5 }}>{m.created_at}</td>
                      <td style={{ fontWeight: 700 }}>{m.item_name}</td>
                      <td><span className={`badge ${mt.cls}`}>{mt.label}</span></td>
                      <td>{fmtNum(m.input_qty)} {m.input_unit_label}</td>
                      <td style={{ fontWeight: 700, color: isPositive ? 'var(--success)' : 'var(--danger)' }}>
                        {isPositive ? '+' : ''}{fmtNum(m.base_qty_change)} {m.base_unit_label}
                      </td>
                      <td style={{ fontWeight: 700 }}>{fmtNum(m.balance_after)} {m.base_unit_label}</td>
                      <td>{fmtMoney(m.total_cost)}</td>
                      <td style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{m.notes}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'waste' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">سجل الهالك والتالف</h3>
            <button className="btn btn-danger" onClick={() => setShowWasteModal(true)}>
              <Plus size={16} /> تسجيل هالك / تالف
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>الصنف</th>
                  <th>القسم</th>
                  <th>الكمية الهالكة</th>
                  <th>السبب</th>
                  <th>التكلفة المهدرة</th>
                  <th>ملاحظات</th>
                </tr>
              </thead>
              <tbody>
                {wasteList.map((w) => (
                  <tr key={w.id}>
                    <td>{w.created_at}</td>
                    <td style={{ fontWeight: 700 }}>{w.item_name}</td>
                    <td>{w.department_name}</td>
                    <td style={{ fontWeight: 700 }}>{fmtNum(w.quantity)} {w.unit_label}</td>
                    <td><span className="badge badge-danger">{w.reason}</span></td>
                    <td style={{ fontWeight: 800, color: 'var(--danger)' }}>{fmtMoney(w.cost_impact)}</td>
                    <td>{w.notes || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'converter' && (
        <div className="card" style={{ maxWidth: 680 }}>
          <div className="card-header">
            <h3 className="card-title"><Scale size={18} /> أداة تحويل الوحدات</h3>
          </div>
          {err && <div className="alert alert-danger">{err}</div>}
          <div className="form-grid" style={{ marginBottom: 14 }}>
            <div className="form-field" style={{ gridColumn: '1 / -1' }}>
              <label>اختر الصنف (للوحدات المخصصة مثل كرتونة / جالون / شيكارة، أو اتركه عام للوحدات القياسية)</label>
              <select
                className="select"
                value={convItemId}
                onChange={(e) => {
                  const id = e.target.value;
                  setConvItemId(id);
                  const it = items.find((x) => String(x.id) === id);
                  if (it && it.available_units.length >= 2) {
                    setConvFrom(it.available_units[it.available_units.length - 1].code);
                    setConvTo(it.available_units[0].code);
                  }
                }}
              >
                <option value="">-- تحويل قياسي عام (كيلو/جرام، لتر/مل/جالون) --</option>
                {items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
              </select>
            </div>

            <div className="form-field">
              <label>الكمية</label>
              <input type="number" step="0.01" className="input" value={convQty} onChange={(e) => setConvQty(e.target.value)} />
            </div>

            <div className="form-field">
              <label>من وحدة</label>
              <select className="select" value={convFrom} onChange={(e) => setConvFrom(e.target.value)}>
                {(selectedConvItem
                  ? selectedConvItem.available_units
                  : [
                      { code: 'kg', nameAr: 'كيلو' }, { code: 'g', nameAr: 'جرام' },
                      { code: 'L', nameAr: 'لتر' }, { code: 'ml', nameAr: 'مل' }, { code: 'gallon', nameAr: 'جالون' },
                      { code: 'dozen', nameAr: 'دستة' }, { code: 'pcs', nameAr: 'قطعة' }
                    ]
                ).map((u) => (
                  <option key={u.code} value={u.code}>{u.nameAr}</option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label>إلى وحدة</label>
              <select className="select" value={convTo} onChange={(e) => setConvTo(e.target.value)}>
                {(selectedConvItem
                  ? selectedConvItem.available_units
                  : [
                      { code: 'g', nameAr: 'جرام' }, { code: 'kg', nameAr: 'كيلو' },
                      { code: 'ml', nameAr: 'مل' }, { code: 'L', nameAr: 'لتر' }, { code: 'gallon', nameAr: 'جالون' },
                      { code: 'pcs', nameAr: 'قطعة' }, { code: 'dozen', nameAr: 'دستة' }
                    ]
                ).map((u) => (
                  <option key={u.code} value={u.code}>{u.nameAr}</option>
                ))}
              </select>
            </div>
          </div>

          <button className="btn btn-primary" onClick={runUnitConvert}>احسب التحويل</button>

          {convResult && (
            <div className="alert alert-success" style={{ marginTop: 14, fontSize: 13.5 }}>
              نتيجة التحويل: <strong>{convResult.quantity} ({convResult.from_unit})</strong> ={' '}
              <strong>{fmtNum(convResult.result, 4)} ({convResult.to_unit})</strong>
            </div>
          )}
        </div>
      )}

      {/* New Inventory Item Modal */}
      {showItemModal && (
        <div className="modal-backdrop">
          <div className="modal-box">
            <div className="modal-head">
              <h3 style={{ margin: 0 }}>إضافة صنف مخزون جديد</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setShowItemModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleCreateItem}>
              <div className="modal-body">
                {err && <div className="alert alert-danger">{err}</div>}
                <div className="form-grid">
                  <div className="form-field">
                    <label>اسم الصنف *</label>
                    <input required className="input" value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>القسم</label>
                    <select className="select" value={newItem.department_id} onChange={(e) => setNewItem({ ...newItem, department_id: e.target.value })}>
                      <option value="">-- اختر القسم --</option>
                      {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>المجموعة</label>
                    <input className="input" value={newItem.group_name} onChange={(e) => setNewItem({ ...newItem, group_name: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>الوحدة الأساسية (للوصفات)</label>
                    <select className="select" value={newItem.base_unit} onChange={(e) => setNewItem({ ...newItem, base_unit: e.target.value })}>
                      <option value="g">جرام (g)</option>
                      <option value="ml">مل (ml)</option>
                      <option value="pcs">قطعة (pcs)</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label>وحدة العرض والجرد</label>
                    <select className="select" value={newItem.display_unit} onChange={(e) => setNewItem({ ...newItem, display_unit: e.target.value })}>
                      <option value="kg">كيلو</option>
                      <option value="g">جرام</option>
                      <option value="L">لتر</option>
                      <option value="ml">مل</option>
                      <option value="pcs">قطعة</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label>وحدة الشراء الافتراضية</label>
                    <input className="input" value={newItem.purchase_unit} onChange={(e) => setNewItem({ ...newItem, purchase_unit: e.target.value })} placeholder="كيلو / كرتونة / جالون" />
                  </div>
                  <div className="form-field">
                    <label>معامل وحدة الشراء (كم وحدة أساسية)</label>
                    <input type="number" className="input" value={newItem.purchase_unit_factor} onChange={(e) => setNewItem({ ...newItem, purchase_unit_factor: Number(e.target.value) })} />
                  </div>
                  <div className="form-field">
                    <label>الحد الأدنى للتنبيه (بوحدة العرض)</label>
                    <input type="number" step="0.1" className="input" value={newItem.min_stock_display} onChange={(e) => setNewItem({ ...newItem, min_stock_display: Number(e.target.value) })} />
                  </div>
                  <div className="form-field">
                    <label>رصيد افتتاحي (بوحدة العرض)</label>
                    <input type="number" step="0.1" className="input" value={newItem.opening_stock_display} onChange={(e) => setNewItem({ ...newItem, opening_stock_display: Number(e.target.value) })} />
                  </div>
                  <div className="form-field">
                    <label>تكلفة الوحدة الافتتاحية</label>
                    <input type="number" step="0.1" className="input" value={newItem.opening_unit_cost_display} onChange={(e) => setNewItem({ ...newItem, opening_unit_cost_display: Number(e.target.value) })} />
                  </div>
                  <div className="form-field">
                    <label>وحدة عبوة مخصصة (اختياري)</label>
                    <input className="input" value={customUnitName} onChange={(e) => setCustomUnitName(e.target.value)} placeholder="مثلاً: كرتونة" />
                  </div>
                  <div className="form-field">
                    <label>تساوي كم بالوحدة الأساسية</label>
                    <input type="number" className="input" value={customUnitFactor} onChange={(e) => setCustomUnitFactor(e.target.value)} placeholder="مثلاً: 12000" />
                  </div>
                </div>
              </div>
              <div className="modal-foot">
                <button type="submit" className="btn btn-primary">حفظ الصنف</button>
                <button type="button" className="btn btn-outline" onClick={() => setShowItemModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Adjust Modal */}
      {adjustTarget && (
        <div className="modal-backdrop">
          <div className="modal-box" style={{ maxWidth: 460 }}>
            <div className="modal-head">
              <h3 style={{ margin: 0 }}>تعديل رصيد: {adjustTarget.name}</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setAdjustTarget(null)}><X size={16} /></button>
            </div>
            <form onSubmit={handleAdjustSubmit}>
              <div className="modal-body" style={{ display: 'grid', gap: 12 }}>
                <div className="form-field">
                  <label>نوع الحركة</label>
                  <select className="select" value={adjustForm.direction} onChange={(e) => setAdjustForm({ ...adjustForm, direction: e.target.value })}>
                    <option value="in">إضافة للمخزون (+)</option>
                    <option value="out">صرف من المخزون (-)</option>
                  </select>
                </div>
                <div className="form-field">
                  <label>الكمية</label>
                  <input type="number" step="0.01" required className="input" value={adjustForm.quantity} onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })} />
                </div>
                <div className="form-field">
                  <label>الوحدة</label>
                  <select className="select" value={adjustForm.unit_name} onChange={(e) => setAdjustForm({ ...adjustForm, unit_name: e.target.value })}>
                    {(adjustTarget.available_units || []).map((u) => (
                      <option key={u.code} value={u.code}>{u.nameAr}</option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label>السبب / الملاحظات</label>
                  <input className="input" value={adjustForm.notes} onChange={(e) => setAdjustForm({ ...adjustForm, notes: e.target.value })} placeholder="مثال: سحب مطبخ" />
                </div>
              </div>
              <div className="modal-foot">
                <button type="submit" className="btn btn-primary">تأكيد الحركة</button>
                <button type="button" className="btn btn-outline" onClick={() => setAdjustTarget(null)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Waste Modal */}
      {showWasteModal && (
        <div className="modal-backdrop">
          <div className="modal-box" style={{ maxWidth: 480 }}>
            <div className="modal-head">
              <h3 style={{ margin: 0 }}>تسجيل هالك وتالف جديد</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setShowWasteModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleWasteSubmit}>
              <div className="modal-body" style={{ display: 'grid', gap: 12 }}>
                <div className="form-field">
                  <label>الصنف</label>
                  <select
                    className="select"
                    value={wasteForm.item_id}
                    onChange={(e) => {
                      const it = items.find((x) => String(x.id) === e.target.value);
                      setWasteForm({ ...wasteForm, item_id: e.target.value, unit_name: it?.display_unit || 'kg' });
                    }}
                  >
                    {items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                  </select>
                </div>
                <div className="form-grid">
                  <div className="form-field">
                    <label>الكمية الهالكة</label>
                    <input type="number" step="0.01" required className="input" value={wasteForm.quantity} onChange={(e) => setWasteForm({ ...wasteForm, quantity: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>الوحدة</label>
                    <select className="select" value={wasteForm.unit_name} onChange={(e) => setWasteForm({ ...wasteForm, unit_name: e.target.value })}>
                      {(items.find((x) => String(x.id) === String(wasteForm.item_id))?.available_units || []).map((u) => (
                        <option key={u.code} value={u.code}>{u.nameAr}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="form-field">
                  <label>سبب الهالك</label>
                  <select className="select" value={wasteForm.reason} onChange={(e) => setWasteForm({ ...wasteForm, reason: e.target.value })}>
                    <option value="تلف">تلف</option>
                    <option value="انتهاء صلاحية">انتهاء صلاحية</option>
                    <option value="خطأ تحضير">خطأ تحضير</option>
                    <option value="كسر / انسكاب">كسر / انسكاب</option>
                    <option value="أخرى">أخرى</option>
                  </select>
                </div>
                <div className="form-field">
                  <label>ملاحظات</label>
                  <input className="input" value={wasteForm.notes} onChange={(e) => setWasteForm({ ...wasteForm, notes: e.target.value })} />
                </div>
              </div>
              <div className="modal-foot">
                <button type="submit" className="btn btn-danger">تسجيل الهالك وخصمه</button>
                <button type="button" className="btn btn-outline" onClick={() => setShowWasteModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
