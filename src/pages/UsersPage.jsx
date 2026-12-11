import React, { useEffect, useState } from 'react';
import { Plus, Save, Trash2, Shield, UserPlus } from 'lucide-react';
import { api } from '../api';

const SCREEN_KEYS = [
  'dashboard', 'pos', 'orders', 'purchases', 'inventory',
  'stocktake', 'recipes', 'finance', 'settings', 'users'
];

const SCREEN_LABELS = {
  dashboard: 'لوحة التحكم',
  pos: 'نقطة البيع',
  orders: 'الفواتير والمرتجعات',
  purchases: 'المشتريات والموردين',
  inventory: 'المخزون والهالك',
  stocktake: 'الجرد والتسويات',
  recipes: 'الوصفات والتكلفة',
  finance: 'التقارير والأرباح',
  settings: 'البيانات والإعدادات',
  users: 'المستخدمون والصلاحيات'
};

const ROLE_OPTIONS = [
  { id: 'admin', label: 'مدير' },
  { id: 'manager', label: 'مشرف' },
  { id: 'cashier', label: 'كاشير' },
  { id: 'inventory', label: 'مخزون' }
];

const emptyForm = () => ({
  username: '',
  password: '',
  display_name: '',
  role: 'cashier',
  is_active: 1,
  permissions: {
    dashboard: 'view',
    pos: 'edit',
    orders: 'edit',
    purchases: 'none',
    inventory: 'none',
    stocktake: 'none',
    recipes: 'none',
    finance: 'none',
    settings: 'none',
    users: 'none'
  }
});

export default function UsersPage({ currentUser }) {
  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [editingId, setEditingId] = useState(null);
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [u, m] = await Promise.all([api.getUsers(), api.getPermissionsMeta()]);
      setUsers(u.users || []);
      setMeta(m);
    } catch (e) {
      setMsg(e.message || 'تعذر تحميل المستخدمين');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const applyRoleDefaults = (role) => {
    const defaults = meta?.role_defaults?.[role];
    if (defaults) {
      setForm((f) => ({ ...f, role, permissions: { ...defaults } }));
    } else {
      setForm((f) => ({ ...f, role }));
    }
  };

  const startEdit = (u) => {
    setEditingId(u.id);
    setForm({
      username: u.username,
      password: '',
      display_name: u.display_name || '',
      role: u.role || 'cashier',
      is_active: u.is_active ? 1 : 0,
      permissions: { ...emptyForm().permissions, ...(u.permissions || {}) }
    });
    setMsg('');
  };

  const startNew = () => {
    setEditingId(null);
    setForm(emptyForm());
    if (meta?.role_defaults?.cashier) {
      setForm((f) => ({ ...emptyForm(), permissions: { ...meta.role_defaults.cashier } }));
    }
    setMsg('');
  };

  const save = async (e) => {
    e.preventDefault();
    setMsg('');
    try {
      if (editingId) {
        const body = {
          display_name: form.display_name,
          role: form.role,
          is_active: form.is_active,
          permissions: form.permissions
        };
        if (form.password && form.password.length >= 4) body.password = form.password;
        await api.updateUser(editingId, body);
        setMsg('تم تحديث المستخدم');
      } else {
        await api.createUser({
          username: form.username,
          password: form.password,
          display_name: form.display_name,
          role: form.role,
          is_active: form.is_active,
          permissions: form.permissions
        });
        setMsg('تم إضافة المستخدم');
      }
      startNew();
      await load();
    } catch (err) {
      setMsg(err.message || 'فشل الحفظ');
    }
  };

  const remove = async (id) => {
    if (!window.confirm('هل تريد حذف هذا المستخدم؟')) return;
    try {
      await api.deleteUser(id);
      setMsg('تم الحذف');
      if (editingId === id) startNew();
      await load();
    } catch (err) {
      setMsg(err.message || 'فشل الحذف');
    }
  };

  if (loading) return <div className="card">جاري تحميل المستخدمين...</div>;

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {msg && (
        <div className="card" style={{ padding: 12, background: 'var(--info-soft)', borderColor: '#93c5fd' }}>
          {msg}
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <h3 className="card-title"><Shield size={18} /> المستخدمون</h3>
          <button type="button" className="btn btn-outline btn-sm" onClick={startNew}>
            <UserPlus size={14} /> مستخدم جديد
          </button>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>المستخدم</th>
                <th>الاسم</th>
                <th>الدور</th>
                <th>الحالة</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td style={{ fontWeight: 700 }}>{u.username}</td>
                  <td>{u.display_name}</td>
                  <td><span className="badge badge-info">{u.role}</span></td>
                  <td>
                    <span className={`badge ${u.is_active ? 'badge-success' : 'badge-danger'}`}>
                      {u.is_active ? 'نشط' : 'موقوف'}
                    </span>
                  </td>
                  <td style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => startEdit(u)}>تعديل</button>
                    {u.id !== currentUser?.id && (
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => remove(u.id)}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <form className="card" onSubmit={save}>
        <div className="card-header">
          <h3 className="card-title">
            {editingId ? 'تعديل مستخدم' : 'إضافة مستخدم'}
          </h3>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 14 }}>
          {!editingId && (
            <div className="form-field">
              <label>اسم المستخدم *</label>
              <input className="input" required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
            </div>
          )}
          <div className="form-field">
            <label>{editingId ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور *'}</label>
            <input
              type="password"
              className="input"
              required={!editingId}
              minLength={editingId ? 0 : 4}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label>الاسم الظاهر</label>
            <input className="input" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
          </div>
          <div className="form-field">
            <label>الدور (قالب صلاحيات)</label>
            <select
              className="select"
              value={form.role}
              onChange={(e) => applyRoleDefaults(e.target.value)}
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label>الحالة</label>
            <select
              className="select"
              value={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: Number(e.target.value) })}
            >
              <option value={1}>نشط</option>
              <option value={0}>موقوف</option>
            </select>
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <strong style={{ display: 'block', marginBottom: 8 }}>صلاحيات الشاشات</strong>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>الشاشة</th>
                  <th>لا وصول</th>
                  <th>عرض فقط</th>
                  <th>عرض وتعديل</th>
                </tr>
              </thead>
              <tbody>
                {SCREEN_KEYS.map((key) => (
                  <tr key={key}>
                    <td style={{ fontWeight: 600 }}>{SCREEN_LABELS[key]}</td>
                    {['none', 'view', 'edit'].map((level) => (
                      <td key={level}>
                        <input
                          type="radio"
                          name={`perm-${key}`}
                          checked={(form.permissions[key] || 'none') === level}
                          onChange={() =>
                            setForm({
                              ...form,
                              permissions: { ...form.permissions, [key]: level }
                            })
                          }
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <button type="submit" className="btn btn-primary">
          {editingId ? <Save size={16} /> : <Plus size={16} />}
          {editingId ? 'حفظ التعديلات' : 'إضافة المستخدم'}
        </button>
      </form>
    </div>
  );
}
