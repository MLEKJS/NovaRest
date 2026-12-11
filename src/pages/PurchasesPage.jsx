import React, { useEffect, useState } from 'react';
import { ShoppingCart, Users, TrendingUp, Plus, Trash2, X } from 'lucide-react';
import { api, fmtMoney, fmtNum, PAYMENT_METHOD_LABELS } from '../api';

export default function PurchasesPage() {
  const [tab, setTab] = useState('invoices');
  const [invoices, setInvoices] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [priceHistory, setPriceHistory] = useState([]);
  const [deptFilter, setDeptFilter] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // New Purchase Modal
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [pSupplierId, setPSupplierId] = useState('');
  const [pDeptId, setPDeptId] = useState('');
  const [pDate, setPDate] = useState(new Date().toISOString().slice(0, 10));
  const [pMethod, setPMethod] = useState('cash');
  const [pStatus, setPStatus] = useState('paid');
  const [pNotes, setPNotes] = useState('');
  const [pLines, setPLines] = useState([]);

  // New Supplier Modal
  const [showSupModal, setShowSupModal] = useState(false);
  const [supForm, setSupForm] = useState({ name: '', contact_person: '', phone: '', email: '', address: '', tax_number: '', payment_terms: 'نقدي', notes: '' });

  const load = async () => {
    const [invs, sups, depts, items, hist] = await Promise.all([
      api.getPurchases(deptFilter ? { department_id: deptFilter } : {}),
      api.getSuppliers(),
      api.getDepartments(),
      api.getInventory(),
      api.getPriceHistory()
    ]);
    setInvoices(invs);
    setSuppliers(sups);
    setDepartments(depts);
    setInventoryItems(items);
    setPriceHistory(hist);
  };

  useEffect(() => {
    load();
  }, [deptFilter]);

  const addPurchaseLine = () => {
    if (inventoryItems.length === 0) return;
    const first = inventoryItems[0];
    setPLines((prev) => [
      ...prev,
      {
        item_id: first.id,
        unit_name: first.purchase_unit || first.display_unit,
        quantity: 1,
        unit_price: first.last_purchase_price || 0
      }
    ]);
  };

  const handleCreatePurchase = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await api.createPurchase({
        supplier_id: pSupplierId ? Number(pSupplierId) : null,
        department_id: pDeptId ? Number(pDeptId) : null,
        invoice_date: pDate,
        payment_method: pMethod,
        payment_status: pStatus,
        notes: pNotes,
        items: pLines.map((l) => ({
          item_id: Number(l.item_id),
          unit_name: l.unit_name,
          quantity: Number(l.quantity),
          unit_price: Number(l.unit_price)
        }))
      });
      setShowPurchaseModal(false);
      setPLines([]);
      setPNotes('');
      setMsg('تم تسجيل فاتورة المشتريات وتحديث المخزون ومتوسط التكلفة وتاريخ الأسعار.');
      load();
    } catch (error) {
      setErr(error.message);
    }
  };

  const handleSaveSupplier = async (e) => {
    e.preventDefault();
    await api.createSupplier(supForm);
    setSupForm({ name: '', contact_person: '', phone: '', email: '', address: '', tax_number: '', payment_terms: 'نقدي', notes: '' });
    setShowSupModal(false);
    setMsg('تم إضافة المورد بنجاح.');
    load();
  };

  const purchaseTotal = pLines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unit_price || 0), 0);

  return (
    <div>
      {msg && <div className="alert alert-success">{msg}</div>}

      <div className="tabs-bar">
        <button className={`tab-pill ${tab === 'invoices' ? 'active' : ''}`} onClick={() => setTab('invoices')}>
          <ShoppingCart size={16} /> فواتير المشتريات
        </button>
        <button className={`tab-pill ${tab === 'suppliers' ? 'active' : ''}`} onClick={() => setTab('suppliers')}>
          <Users size={16} /> الموردين ({suppliers.length})
        </button>
        <button className={`tab-pill ${tab === 'prices' ? 'active' : ''}`} onClick={() => setTab('prices')}>
          <TrendingUp size={16} /> متابعة أسعار الشراء وتغيرها
        </button>
      </div>

      {tab === 'invoices' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">سجل فواتير المشتريات</h3>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <select className="select" style={{ width: 'auto' }} value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
                <option value="">كل الأقسام</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <button
                className="btn btn-primary"
                onClick={() => {
                  setErr('');
                  if (pLines.length === 0) addPurchaseLine();
                  setShowPurchaseModal(true);
                }}
              >
                <Plus size={16} /> تسجيل فاتورة مشتريات
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>رقم الفاتورة</th>
                  <th>التاريخ</th>
                  <th>المورد</th>
                  <th>القسم</th>
                  <th>الأصناف</th>
                  <th>طريقة الدفع</th>
                  <th>الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td style={{ fontWeight: 700 }}>{inv.invoice_number}</td>
                    <td>{inv.invoice_date}</td>
                    <td>{inv.supplier_name || '-'}</td>
                    <td><span className="badge badge-info">{inv.department_name || 'متنوع'}</span></td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 10.5 }}>
                        {(inv.items || []).map((it) => (
                          <span key={it.id}>
                            • {it.item_name}: <strong>{fmtNum(it.quantity)} {it.unit_label}</strong> × {fmtMoney(it.unit_price)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>{PAYMENT_METHOD_LABELS[inv.payment_method] || inv.payment_method}</td>
                    <td style={{ fontWeight: 800, color: 'var(--primary)' }}>{fmtMoney(inv.total_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">دليل الموردين</h3>
            <button className="btn btn-primary" onClick={() => setShowSupModal(true)}>
              <Plus size={16} /> إضافة مورد جديد
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>اسم المورد</th>
                  <th>المسؤول</th>
                  <th>الهاتف</th>
                  <th>العنوان</th>
                  <th>الرقم الضريبي</th>
                  <th>شروط الدفع</th>
                  <th>عدد الفواتير</th>
                  <th>إجمالي المشتريات</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 700 }}>{s.name}</td>
                    <td>{s.contact_person || '-'}</td>
                    <td>{s.phone || '-'}</td>
                    <td>{s.address || '-'}</td>
                    <td>{s.tax_number || '-'}</td>
                    <td><span className="badge badge-neutral">{s.payment_terms}</span></td>
                    <td>{s.invoices_count}</td>
                    <td style={{ fontWeight: 700 }}>{fmtMoney(s.total_purchased)}</td>
                    <td>
                      <button
                        className="btn btn-outline btn-sm"
                        style={{ color: 'var(--danger)' }}
                        title="حذف المورد"
                        onClick={async () => {
                          if (!window.confirm(`حذف المورد "${s.name}"؟`)) return;
                          await api.deleteSupplier(s.id);
                          setMsg(`تم حذف المورد "${s.name}".`);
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
        </div>
      )}

      {tab === 'prices' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">سجل تغير أسعار الشراء للأصناف</h3>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>الصنف</th>
                  <th>المورد</th>
                  <th>رقم الفاتورة</th>
                  <th>وحدة الشراء</th>
                  <th>سعر الوحدة</th>
                  <th>السعر لكل وحدة أساسية</th>
                  <th>نسبة التغير</th>
                </tr>
              </thead>
              <tbody>
                {priceHistory.map((h) => {
                  const pct = Number(h.change_percent || 0);
                  return (
                    <tr key={h.id}>
                      <td>{h.recorded_at}</td>
                      <td style={{ fontWeight: 700 }}>{h.item_name}</td>
                      <td>{h.supplier_name || '-'}</td>
                      <td>{h.invoice_number}</td>
                      <td>{h.unit_label}</td>
                      <td style={{ fontWeight: 700 }}>{fmtMoney(h.unit_price)}</td>
                      <td>{Number(h.price_per_base).toFixed(4)} ج.س / {h.base_unit_label}</td>
                      <td>
                        {pct > 0 ? (
                          <span className="badge badge-danger">+{pct}% ارتفاع</span>
                        ) : pct < 0 ? (
                          <span className="badge badge-success">{pct}% انخفاض</span>
                        ) : (
                          <span className="badge badge-neutral">ثابت (أول شراء)</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* New Purchase Invoice Modal */}
      {showPurchaseModal && (
        <div className="modal-backdrop">
          <div className="modal-box" style={{ maxWidth: 860 }}>
            <div className="modal-head">
              <h3 style={{ margin: 0 }}>تسجيل فاتورة مشتريات جديدة</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setShowPurchaseModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleCreatePurchase}>
              <div className="modal-body">
                {err && <div className="alert alert-danger">{err}</div>}
                <div className="form-grid" style={{ marginBottom: 14 }}>
                  <div className="form-field">
                    <label>المورد</label>
                    <select className="select" value={pSupplierId} onChange={(e) => setPSupplierId(e.target.value)}>
                      <option value="">-- اختر المورد --</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>تصنيف القسم</label>
                    <select className="select" value={pDeptId} onChange={(e) => setPDeptId(e.target.value)}>
                      <option value="">حسب الصنف</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>تاريخ الفاتورة</label>
                    <input type="date" className="input" value={pDate} onChange={(e) => setPDate(e.target.value)} />
                  </div>
                  <div className="form-field">
                    <label>طريقة الدفع</label>
                    <select className="select" value={pMethod} onChange={(e) => setPMethod(e.target.value)}>
                      <option value="cash">كاش</option>
                      <option value="bank">بنك</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <strong>بنود الفاتورة (تتحول تلقائياً للوحدة الأساسية في المخزون)</strong>
                  <button type="button" className="btn btn-outline btn-sm" onClick={addPurchaseLine}>
                    <Plus size={14} /> إضافة صنف
                  </button>
                </div>

                <div className="table-wrap" style={{ marginBottom: 12 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>الصنف</th>
                        <th>الوحدة (حجم/وزن/عبوة)</th>
                        <th>الكمية</th>
                        <th>سعر الوحدة</th>
                        <th>الإجمالي</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {pLines.map((line, idx) => {
                        const inv = inventoryItems.find((x) => String(x.id) === String(line.item_id));
                        const units = inv?.available_units || [];
                        return (
                          <tr key={idx}>
                            <td>
                              <select
                                className="select"
                                value={line.item_id}
                                onChange={(e) => {
                                  const selected = inventoryItems.find((x) => String(x.id) === e.target.value);
                                  const copy = [...pLines];
                                  copy[idx] = {
                                    ...copy[idx],
                                    item_id: e.target.value,
                                    unit_name: selected?.purchase_unit || selected?.display_unit || 'pcs',
                                    unit_price: selected?.last_purchase_price || 0
                                  };
                                  setPLines(copy);
                                }}
                              >
                                {inventoryItems.map((it) => (
                                  <option key={it.id} value={it.id}>{it.name}</option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <select
                                className="select"
                                value={line.unit_name}
                                onChange={(e) => {
                                  const copy = [...pLines];
                                  copy[idx].unit_name = e.target.value;
                                  setPLines(copy);
                                }}
                              >
                                {units.map((u) => (
                                  <option key={u.code} value={u.code}>{u.nameAr}</option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <input
                                type="number"
                                step="0.01"
                                className="input"
                                style={{ width: 90 }}
                                value={line.quantity}
                                onChange={(e) => {
                                  const copy = [...pLines];
                                  copy[idx].quantity = e.target.value;
                                  setPLines(copy);
                                }}
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                step="0.01"
                                className="input"
                                style={{ width: 100 }}
                                value={line.unit_price}
                                onChange={(e) => {
                                  const copy = [...pLines];
                                  copy[idx].unit_price = e.target.value;
                                  setPLines(copy);
                                }}
                              />
                            </td>
                            <td style={{ fontWeight: 700 }}>{fmtMoney(Number(line.quantity || 0) * Number(line.unit_price || 0))}</td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => setPLines(pLines.filter((_, i) => i !== idx))}
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="form-field">
                  <label>ملاحظات</label>
                  <input className="input" value={pNotes} onChange={(e) => setPNotes(e.target.value)} placeholder="اختياري" />
                </div>
                <div style={{ marginTop: 12, fontSize: 14.5, fontWeight: 800, color: 'var(--primary)' }}>
                  إجمالي الفاتورة: {fmtMoney(purchaseTotal)}
                </div>
              </div>
              <div className="modal-foot">
                <button type="submit" className="btn btn-primary">حفظ واعتماد المشتريات</button>
                <button type="button" className="btn btn-outline" onClick={() => setShowPurchaseModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Supplier Modal */}
      {showSupModal && (
        <div className="modal-backdrop">
          <div className="modal-box">
            <div className="modal-head">
              <h3 style={{ margin: 0 }}>إضافة مورد جديد</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setShowSupModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleSaveSupplier}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field">
                    <label>اسم المورد *</label>
                    <input required className="input" value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>الشخص المسؤول</label>
                    <input className="input" value={supForm.contact_person} onChange={(e) => setSupForm({ ...supForm, contact_person: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>رقم الهاتف</label>
                    <input className="input" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>البريد الإلكتروني</label>
                    <input className="input" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>الرقم الضريبي</label>
                    <input className="input" value={supForm.tax_number} onChange={(e) => setSupForm({ ...supForm, tax_number: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>شروط الدفع</label>
                    <input className="input" value={supForm.payment_terms} onChange={(e) => setSupForm({ ...supForm, payment_terms: e.target.value })} />
                  </div>
                  <div className="form-field" style={{ gridColumn: '1 / -1' }}>
                    <label>العنوان</label>
                    <input className="input" value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} />
                  </div>
                </div>
              </div>
              <div className="modal-foot">
                <button type="submit" className="btn btn-primary">حفظ المورد</button>
                <button type="button" className="btn btn-outline" onClick={() => setShowSupModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
