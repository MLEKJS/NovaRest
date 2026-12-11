import React, { useEffect, useState } from 'react';
import { ChefHat, Plus, Edit3, Trash2, X } from 'lucide-react';
import { api, fmtMoney, fmtNum } from '../api';

export default function RecipesCostingPage() {
  const [menuItems, setMenuItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const [form, setForm] = useState({
    name: '',
    category_id: '',
    selling_price: 30,
    prep_time_min: 10,
    description: '',
    ingredients: []
  });
  const [msg, setMsg] = useState('');

  const load = async () => {
    const [items, cats, inv] = await Promise.all([
      api.getMenuItems(),
      api.getMenuCategories(),
      api.getInventory()
    ]);
    setMenuItems(items);
    setCategories(cats);
    setInventoryItems(inv);
  };

  useEffect(() => {
    load();
  }, []);

  const openNew = () => {
    setEditingId(null);
    setForm({
      name: '',
      category_id: categories[0]?.id || '',
      selling_price: 30,
      prep_time_min: 10,
      description: '',
      ingredients: inventoryItems[0]
        ? [{ inventory_item_id: inventoryItems[0].id, quantity: 100, unit_name: inventoryItems[0].base_unit }]
        : []
    });
    setModalOpen(true);
  };

  const openEdit = (mi) => {
    setEditingId(mi.id);
    setForm({
      name: mi.name,
      category_id: mi.category_id || '',
      selling_price: mi.selling_price,
      prep_time_min: mi.prep_time_min || 10,
      description: mi.description || '',
      ingredients: (mi.ingredients || []).map((ing) => ({
        inventory_item_id: ing.inventory_item_id,
        quantity: ing.quantity,
        unit_name: ing.unit_name
      }))
    });
    setModalOpen(true);
  };

  const addIngLine = () => {
    if (inventoryItems.length === 0) return;
    const first = inventoryItems[0];
    setForm((f) => ({
      ...f,
      ingredients: [...f.ingredients, { inventory_item_id: first.id, quantity: 50, unit_name: first.base_unit }]
    }));
  };

  const calcPreviewCost = () => {
    return form.ingredients.reduce((sum, line) => {
      const inv = inventoryItems.find((x) => String(x.id) === String(line.inventory_item_id));
      if (!inv) return sum;
      const u = (inv.available_units || []).find((au) => au.code === line.unit_name);
      const factor = u ? u.factorToBase : 1;
      return sum + Number(line.quantity || 0) * factor * Number(inv.avg_cost_per_base || 0);
    }, 0);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const payload = {
      ...form,
      category_id: form.category_id ? Number(form.category_id) : null,
      selling_price: Number(form.selling_price),
      prep_time_min: Number(form.prep_time_min)
    };
    if (editingId) {
      await api.updateMenuItem(editingId, payload);
      setMsg('تم تحديث الوجبة والوصفة وإعادة احتساب التكلفة.');
    } else {
      await api.createMenuItem(payload);
      setMsg('تم إضافة الوجبة الجديدة ومكونات الوصفة بنجاح.');
    }
    setModalOpen(false);
    load();
  };

  const previewCost = Math.round(calcPreviewCost() * 100) / 100;
  const previewPrice = Number(form.selling_price || 0);
  const previewMargin = previewPrice > 0 ? Math.round(((previewPrice - previewCost) / previewPrice) * 1000) / 10 : 0;

  return (
    <div>
      {msg && <div className="alert alert-success">{msg}</div>}

      <div className="card">
        <div className="card-header">
          <h3 className="card-title"><ChefHat size={18} /> تكلفة الوجبات والوصفات (Recipe Costing)</h3>
          <button className="btn btn-primary" onClick={openNew}>
            <Plus size={16} /> إضافة وجبة / وصفة جديدة
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>الوجبة</th>
                <th>التصنيف</th>
                <th>مكونات الوصفة</th>
                <th>سعر البيع</th>
                <th>تكلفة المكونات</th>
                <th>نسبة التكلفة (Food Cost %)</th>
                <th>مجمل الربح</th>
                <th>هامش الربح %</th>
                <th>تعديل</th>
              </tr>
            </thead>
            <tbody>
              {menuItems.map((mi) => (
                <tr key={mi.id}>
                  <td style={{ fontWeight: 700 }}>{mi.name}</td>
                  <td><span className="badge badge-neutral">{mi.category_name}</span></td>
                  <td>
                    <div style={{ fontSize: 10, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      {(mi.ingredients || []).map((ing) => (
                        <span key={ing.id}>
                          • {ing.item_name}: {fmtNum(ing.quantity)} {ing.unit_label} ({fmtMoney(ing.line_cost)})
                        </span>
                      ))}
                    </div>
                  </td>
                  <td style={{ fontWeight: 700 }}>{fmtMoney(mi.selling_price)}</td>
                  <td style={{ fontWeight: 700, color: 'var(--warning)' }}>{fmtMoney(mi.recipe_cost)}</td>
                  <td>
                    <span className={`badge ${mi.food_cost_percent <= 35 ? 'badge-success' : mi.food_cost_percent <= 45 ? 'badge-warning' : 'badge-danger'}`}>
                      {mi.food_cost_percent}%
                    </span>
                  </td>
                  <td style={{ fontWeight: 800, color: 'var(--success)' }}>{fmtMoney(mi.gross_profit)}</td>
                  <td><strong>{mi.margin_percent}%</strong></td>
                  <td>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button className="btn btn-outline btn-sm" onClick={() => openEdit(mi)}>
                        <Edit3 size={14} /> تعديل الوصفة
                      </button>
                      <button
                        className="btn btn-outline btn-sm"
                        style={{ color: 'var(--danger)' }}
                        title="حذف الوجبة"
                        onClick={async () => {
                          if (!window.confirm(`حذف الوجبة "${mi.name}"؟`)) return;
                          await api.deleteMenuItem(mi.id);
                          setMsg(`تم حذف الوجبة "${mi.name}".`);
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

      {modalOpen && (
        <div className="modal-backdrop">
          <div className="modal-box" style={{ maxWidth: 780 }}>
            <div className="modal-head">
              <h3 style={{ margin: 0 }}>{editingId ? 'تعديل الوجبة والوصفة' : 'إضافة وجبة ووصفة جديدة'}</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setModalOpen(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleSave}>
              <div className="modal-body">
                <div className="form-grid" style={{ marginBottom: 14 }}>
                  <div className="form-field">
                    <label>اسم الوجبة *</label>
                    <input required className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>التصنيف</label>
                    <select className="select" value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>سعر البيع (ج.س) *</label>
                    <input type="number" step="0.5" required className="input" value={form.selling_price} onChange={(e) => setForm({ ...form, selling_price: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>وقت التحضير (دقيقة)</label>
                    <input type="number" className="input" value={form.prep_time_min} onChange={(e) => setForm({ ...form, prep_time_min: e.target.value })} />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <strong>مكونات الوصفة (الخصم التلقائي عند البيع)</strong>
                  <button type="button" className="btn btn-outline btn-sm" onClick={addIngLine}>
                    <Plus size={14} /> إضافة مكون
                  </button>
                </div>

                <table>
                  <thead>
                    <tr>
                      <th>مادة المخزون</th>
                      <th>الكمية</th>
                      <th>الوحدة</th>
                      <th>تكلفة المكون</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.ingredients.map((line, idx) => {
                      const inv = inventoryItems.find((x) => String(x.id) === String(line.inventory_item_id));
                      const units = inv?.available_units || [];
                      const uObj = units.find((u) => u.code === line.unit_name);
                      const lineCost = inv ? Number(line.quantity || 0) * (uObj ? uObj.factorToBase : 1) * Number(inv.avg_cost_per_base || 0) : 0;
                      return (
                        <tr key={idx}>
                          <td>
                            <select
                              className="select"
                              value={line.inventory_item_id}
                              onChange={(e) => {
                                const sel = inventoryItems.find((x) => String(x.id) === e.target.value);
                                const copy = [...form.ingredients];
                                copy[idx] = { ...copy[idx], inventory_item_id: e.target.value, unit_name: sel?.base_unit || 'g' };
                                setForm({ ...form, ingredients: copy });
                              }}
                            >
                              {inventoryItems.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                            </select>
                          </td>
                          <td>
                            <input
                              type="number"
                              step="0.1"
                              className="input"
                              style={{ width: 95 }}
                              value={line.quantity}
                              onChange={(e) => {
                                const copy = [...form.ingredients];
                                copy[idx].quantity = e.target.value;
                                setForm({ ...form, ingredients: copy });
                              }}
                            />
                          </td>
                          <td>
                            <select
                              className="select"
                              value={line.unit_name}
                              onChange={(e) => {
                                const copy = [...form.ingredients];
                                copy[idx].unit_name = e.target.value;
                                setForm({ ...form, ingredients: copy });
                              }}
                            >
                              {units.map((u) => <option key={u.code} value={u.code}>{u.nameAr}</option>)}
                            </select>
                          </td>
                          <td style={{ fontWeight: 700 }}>{fmtMoney(lineCost)}</td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => setForm({ ...form, ingredients: form.ingredients.filter((_, i) => i !== idx) })}
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                <div style={{ marginTop: 14, padding: 12, background: 'var(--surface-2)', borderRadius: 10, display: 'flex', justifyContent: 'space-around', flexWrap: 'wrap', gap: 10 }}>
                  <div>تكلفة الوصفة: <strong style={{ color: 'var(--warning)' }}>{fmtMoney(previewCost)}</strong></div>
                  <div>الربح المتوقع للوجبة: <strong style={{ color: 'var(--success)' }}>{fmtMoney(previewPrice - previewCost)}</strong></div>
                  <div>هامش الربح: <strong>{previewMargin}%</strong></div>
                </div>
              </div>
              <div className="modal-foot">
                <button type="submit" className="btn btn-primary">حفظ الوجبة والوصفة</button>
                <button type="button" className="btn btn-outline" onClick={() => setModalOpen(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
