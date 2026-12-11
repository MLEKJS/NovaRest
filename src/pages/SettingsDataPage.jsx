import React, { useEffect, useRef, useState } from 'react';
import {
  Database, Download, Upload, Trash2, RotateCcw, Utensils, Tags, Plus, FileSpreadsheet, AlertTriangle
} from 'lucide-react';
import { api } from '../api';

const CSV_TEMPLATES = {
  departments: {
    label: 'أقسام المخزون',
    headers: ['name', 'description'],
    sample: ['لحوم ودواجن', 'لحوم طازجة ودواجن مبردة']
  },
  suppliers: {
    label: 'الموردين',
    headers: ['name', 'contact_person', 'phone', 'email', 'address', 'tax_number', 'payment_terms'],
    sample: ['شركة التوريدات الحديثة', 'أحمد محمد', '0501234567', 'sales@example.com', 'الرياض', '300112233400003', 'نقدي']
  },
  inventory: {
    label: 'أصناف المخزون',
    headers: ['sku', 'name', 'department', 'group_name', 'base_unit', 'display_unit', 'purchase_unit', 'purchase_unit_factor', 'min_stock', 'opening_stock', 'unit_cost'],
    sample: ['ING-001', 'لحم بقري مفروم', 'لحوم ودواجن', 'لحوم حمراء', 'g', 'kg', 'kg', '1000', '5', '20', '42']
  },
  menu: {
    label: 'وجبات المنيو',
    headers: ['sku', 'name', 'category', 'selling_price', 'tax_rate', 'prep_time_min', 'description'],
    sample: ['MNU-101', 'كلاسيك برجر', 'برجر وساندويتشات', '32', '15', '10', 'برجر لحم طازج مع جبن شيدر']
  },
  tables: {
    label: 'الطاولات',
    headers: ['table_number', 'name', 'zone', 'capacity'],
    sample: ['T1', 'طاولة 1', 'الصالة الرئيسية', '4']
  }
};

function parseCsvText(text) {
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];
  const lines = clean.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];

  const splitLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    const sep = line.includes(';') && !line.includes(',') ? ';' : ',';
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === sep && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    return obj;
  });
}

export default function SettingsDataPage({ onDataChanged }) {
  const [tab, setTab] = useState('data');
  const [tables, setTables] = useState([]);
  const [categories, setCategories] = useState([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Table & Category forms
  const [tableForm, setTableForm] = useState({ table_number: '', name: '', zone: 'الصالة الرئيسية', capacity: 4 });
  const [catForm, setCatForm] = useState({ name: '', color: '#ea580c', sort_order: 1 });

  // CSV Import state
  const [importEntity, setImportEntity] = useState('inventory');
  const [parsedRows, setParsedRows] = useState([]);
  const [importing, setImporting] = useState(false);

  // Backup / restore state
  const restoreInputRef = useRef(null);
  const [restorePreview, setRestorePreview] = useState(null);
  const [restoring, setRestoring] = useState(false);

  const load = async () => {
    const [tbls, cats] = await Promise.all([api.getTables(), api.getMenuCategories()]);
    setTables(tbls);
    setCategories(cats);
  };

  useEffect(() => {
    load();
  }, []);

  const notifyRefresh = () => {
    load();
    if (onDataChanged) onDataChanged();
  };

  const BACKUP_LABELS = {
    inventory_departments: 'أقسام المخزون', suppliers: 'الموردون', inventory_items: 'أصناف المخزون',
    item_unit_conversions: 'تحويلات الوحدات', menu_categories: 'تصنيفات القائمة', menu_items: 'وجبات القائمة',
    recipe_ingredients: 'مكونات الوصفات', restaurant_tables: 'الطاولات', purchase_invoices: 'فواتير المشتريات',
    purchase_items: 'بنود المشتريات', purchase_price_history: 'سجل أسعار الشراء', orders: 'الطلبات والفواتير',
    order_items: 'بنود الطلبات', order_payments: 'مدفوعات الطلبات', stock_movements: 'حركات المخزون',
    waste_records: 'الهالك والتالف', stocktakes: 'جلسات الجرد', stocktake_items: 'بنود الجرد', expenses: 'المصروفات'
  };

  const handleExportJson = async () => {
    setErr('');
    try {
      const dump = await api.exportData();
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const d = new Date();
      const stamp = `${d.toISOString().slice(0, 10)}_${String(d.getHours()).padStart(2, '0')}-${String(d.getMinutes()).padStart(2, '0')}`;
      a.href = url;
      a.download = `nova-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMsg('تم إنشاء نسخة احتياطية كاملة وتنزيلها. احتفظ بالملف في مكان آمن.');
    } catch (e) {
      setErr(e.message || 'تعذر إنشاء النسخة الاحتياطية');
    }
  };

  const handlePickRestoreFile = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setErr('');
    setMsg('');
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const dump = JSON.parse(String(reader.result));
        const tablesObj = dump && dump.tables;
        if (!tablesObj || typeof tablesObj !== 'object') throw new Error('x');
        const counts = Object.keys(BACKUP_LABELS)
          .filter((t) => Array.isArray(tablesObj[t]))
          .map((t) => ({ key: t, label: BACKUP_LABELS[t], count: tablesObj[t].length }));
        if (!counts.length) throw new Error('x');
        setRestorePreview({ fileName: file.name, exportedAt: dump.exported_at, dump, counts });
      } catch (_) {
        setRestorePreview(null);
        setErr('الملف غير صالح. اختر ملف نسخة احتياطية تم تنزيله من هذا النظام (JSON).');
      }
    };
    reader.onerror = () => setErr('تعذر قراءة الملف.');
    reader.readAsText(file, 'utf-8');
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    if (!window.confirm('سيتم استبدال جميع البيانات الحالية بمحتوى النسخة الاحتياطية. سيُحفظ نسخة أمان تلقائية من بياناتك الحالية قبل الاستبدال. هل تريد المتابعة؟')) return;
    setErr('');
    setRestoring(true);
    try {
      const r = await api.restoreData(restorePreview.dump);
      const total = Object.values(r.restored || {}).reduce((a, b) => a + b, 0);
      setMsg(`تم استرجاع النسخة الاحتياطية بنجاح (${total} سجل). حُفظت نسخة أمان من بياناتك السابقة في المجلد data/backups باسم ${r.snapshot}.`);
      setRestorePreview(null);
      notifyRefresh();
    } catch (e) {
      setErr(e.message || 'فشل استرجاع النسخة الاحتياطية، لم يتم تغيير أي بيانات.');
    } finally {
      setRestoring(false);
    }
  };

  const handleReset = async (mode) => {
    const text =
      mode === 'all'
        ? 'تحذير: سيتم حذف جميع البيانات (الأصناف، الوجبات، الموردين، الفواتير، المشتريات، المخزون، الطاولات، والمصروفات) نهائياً. هل أنت متأكد؟'
        : 'سيتم حذف جميع الفواتير والمشتريات وحركات المخزون وتصفير الأرصدة مع الإبقاء على الأصناف والوجبات والطاولات. هل أنت متأكد؟';
    if (!window.confirm(text)) return;
    setErr('');
    await api.resetData(mode);
    setMsg(mode === 'all' ? 'تم حذف كل البيانات بنجاح. النظام الآن فارغ وجاهز لإدخال بياناتك الجديدة.' : 'تم تصفير الحركات والفواتير بنجاح.');
    notifyRefresh();
  };

  const handleSeedDemo = async () => {
    await api.seedDemo();
    setMsg('تم تحميل البيانات التجريبية بنجاح.');
    notifyRefresh();
  };

  const downloadTemplate = () => {
    const tpl = CSV_TEMPLATES[importEntity];
    const csvContent = '\uFEFF' + [tpl.headers.join(','), tpl.sample.join(',')].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `template-${importEntity}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFilePick = (e) => {
    setErr('');
    setMsg('');
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const rows = parseCsvText(String(ev.target?.result || ''));
      if (rows.length === 0) {
        setErr('الملف فارغ أو لا يحتوي على صفوف بيانات صالحة.');
      }
      setParsedRows(rows);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleRunImport = async () => {
    if (parsedRows.length === 0) return;
    setImporting(true);
    setErr('');
    try {
      const res = await api.importData(importEntity, parsedRows);
      setMsg(`تم استيراد ${res.inserted} سجل بنجاح${res.errors?.length ? ` (مع ${res.errors.length} ملاحظات)` : ''}.`);
      setParsedRows([]);
      notifyRefresh();
    } catch (e) {
      setErr(e.message);
    } finally {
      setImporting(false);
    }
  };

  const handleAddTable = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await api.createTable(tableForm);
      setTableForm({ table_number: '', name: '', zone: 'الصالة الرئيسية', capacity: 4 });
      setMsg('تمت إضافة الطاولة بنجاح.');
      notifyRefresh();
    } catch (error) {
      setErr(error.message);
    }
  };

  const handleDeleteTable = async (id) => {
    if (!window.confirm('حذف هذه الطاولة؟')) return;
    try {
      await api.deleteTable(id);
      notifyRefresh();
    } catch (error) {
      setErr(error.message);
    }
  };

  const handleAddCategory = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await api.createMenuCategory(catForm);
      setCatForm({ name: '', color: '#ea580c', sort_order: categories.length + 1 });
      setMsg('تمت إضافة تصنيف المنيو بنجاح.');
      notifyRefresh();
    } catch (error) {
      setErr(error.message);
    }
  };

  const handleDeleteCategory = async (id) => {
    if (!window.confirm('حذف هذا التصنيف؟')) return;
    await api.deleteMenuCategory(id);
    notifyRefresh();
  };

  return (
    <div>
      {msg && <div className="alert alert-success">{msg}</div>}
      {err && <div className="alert alert-danger">{err}</div>}

      <div className="tabs-bar">
        <button className={`tab-pill ${tab === 'data' ? 'active' : ''}`} onClick={() => setTab('data')}>
          <Database size={16} /> حذف البيانات والنسخ الاحتياطي
        </button>
        <button className={`tab-pill ${tab === 'import' ? 'active' : ''}`} onClick={() => setTab('import')}>
          <FileSpreadsheet size={16} /> استيراد بيانات جديدة (CSV / Excel)
        </button>
        <button className={`tab-pill ${tab === 'tables' ? 'active' : ''}`} onClick={() => setTab('tables')}>
          <Utensils size={16} /> إدارة الطاولات وتصنيفات المنيو
        </button>
      </div>

      {tab === 'data' && (
        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title" style={{ color: 'var(--danger)' }}>
                <AlertTriangle size={18} /> تصفير وحذف البيانات
              </h3>
            </div>
            <div style={{ display: 'grid', gap: 14 }}>
              <div style={{ padding: 14, border: '1px solid #fecaca', background: '#fef2f2', borderRadius: 10 }}>
                <div style={{ fontWeight: 800, marginBottom: 4 }}>حذف كل البيانات من النظام والبدء من الصفر</div>
                <div style={{ fontSize: 11, color: '#7f1d1d', marginBottom: 10 }}>
                  يمسح جميع الأصناف، الوجبات، الموردين، الفواتير، المشتريات، المخزون، الطاولات، والمصروفات لتبدأ بإدخال بيانات مطعمك من الصفر.
                </div>
                <button className="btn btn-danger" onClick={() => handleReset('all')}>
                  <Trash2 size={16} /> حذف كل البيانات الآن
                </button>
              </div>

              <div style={{ padding: 14, border: '1px solid #fde68a', background: '#fffbeb', borderRadius: 10 }}>
                <div style={{ fontWeight: 800, marginBottom: 4 }}>تصفير الفواتير والحركات فقط</div>
                <div style={{ fontSize: 11, color: '#78350f', marginBottom: 10 }}>
                  يحذف الفواتير والمشتريات والجرد والهالك ويصفّر الأرصدة، مع الإبقاء على تعريفات الأصناف والوجبات والطاولات والموردين.
                </div>
                <button className="btn btn-outline" onClick={() => handleReset('transactions')}>
                  <RotateCcw size={16} /> تصفير الحركات والفواتير فقط
                </button>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title"><Download size={18} /> النسخ الاحتياطي والبيانات التجريبية</h3>
            </div>
            <div style={{ display: 'grid', gap: 14 }}>
              <div style={{ padding: 14, border: '1px solid var(--border)', borderRadius: 10 }}>
                <div style={{ fontWeight: 800, marginBottom: 4 }}>نسخ البيانات (نسخة احتياطية)</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10 }}>
                  ينزّل كل ما أدخلته (الأصناف والوجبات والموردين والمشتريات والطلبات والمخزون والجرد والمصروفات) في ملف واحد.
                </div>
                <button className="btn btn-primary" onClick={handleExportJson}>
                  <Download size={16} /> إنشاء نسخة احتياطية وتنزيلها
                </button>
              </div>

              <div style={{ padding: 14, border: '1px solid var(--border)', borderRadius: 10 }}>
                <div style={{ fontWeight: 800, marginBottom: 4 }}>استرجاع نسخة احتياطية</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10 }}>
                  اختر ملف نسخة احتياطية سبق تنزيله. ستظهر لك معاينة بمحتواه قبل أي تغيير، ويُحفظ تلقائيًا نسخة أمان من بياناتك الحالية.
                </div>
                <input ref={restoreInputRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={handlePickRestoreFile} />
                <button className="btn btn-outline" onClick={() => restoreInputRef.current && restoreInputRef.current.click()} disabled={restoring}>
                  <Upload size={16} /> اختيار ملف واسترجاعه
                </button>

                {restorePreview && (
                  <div style={{ marginTop: 14, padding: 12, borderRadius: 10, background: 'var(--surface-2)', border: '1px dashed var(--border)' }}>
                    <div style={{ fontWeight: 700, marginBottom: 6 }}>
                      معاينة: {restorePreview.fileName}
                      {restorePreview.exportedAt ? ` — بتاريخ ${String(restorePreview.exportedAt).slice(0, 16).replace('T', ' ')}` : ''}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                      {restorePreview.counts.map((c) => (
                        <span key={c.key} className={`badge ${c.count ? 'badge-info' : 'badge-neutral'}`}>{c.label}: {c.count}</span>
                      ))}
                    </div>
                    <div className="alert alert-warning" style={{ marginBottom: 10 }}>
                      سيتم استبدال البيانات الحالية بهذا المحتوى. المستخدمون وكلمات المرور لن يتغيروا.
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button className="btn btn-success" onClick={handleConfirmRestore} disabled={restoring}>
                        <RotateCcw size={16} /> {restoring ? 'جارٍ الاسترجاع...' : 'تأكيد الاسترجاع'}
                      </button>
                      <button className="btn btn-outline" onClick={() => setRestorePreview(null)} disabled={restoring}>إلغاء</button>
                    </div>
                  </div>
                )}
              </div>

              <div style={{ padding: 14, border: '1px solid var(--border)', borderRadius: 10 }}>
                <div style={{ fontWeight: 800, marginBottom: 4 }}>تحميل بيانات تجريبية جاهزة</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10 }}>
                  يعبئ النظام ببيانات مطعم افتراضية فقط إذا كانت قاعدة البيانات فارغة.
                </div>
                <button className="btn btn-outline" onClick={handleSeedDemo}>
                  تحميل البيانات التجريبية
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'import' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title"><Upload size={18} /> استيراد بيانات جديدة دفعة واحدة (CSV / Excel)</h3>
          </div>

          <div className="form-grid" style={{ marginBottom: 16, alignItems: 'end' }}>
            <div className="form-field">
              <label>نوع البيانات المراد استيرادها</label>
              <select
                className="select"
                value={importEntity}
                onChange={(e) => {
                  setImportEntity(e.target.value);
                  setParsedRows([]);
                }}
              >
                {Object.entries(CSV_TEMPLATES).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </div>

            <div>
              <button type="button" className="btn btn-outline" onClick={downloadTemplate}>
                <Download size={16} /> تنزيل قالب Excel / CSV جاهز
              </button>
            </div>

            <div className="form-field">
              <label>اختر ملف CSV المعبأ</label>
              <input type="file" accept=".csv,text/csv" className="input" onChange={handleFilePick} />
            </div>
          </div>

          <div style={{ padding: 12, background: 'var(--surface-2)', borderRadius: 10, fontSize: 11, marginBottom: 14 }}>
            <strong>الأعمدة المطلوبة للقالب ({CSV_TEMPLATES[importEntity].label}):</strong>{' '}
            <code>{CSV_TEMPLATES[importEntity].headers.join(' ، ')}</code>
          </div>

          {parsedRows.length > 0 && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <strong>معاينة البيانات ({parsedRows.length} صف)</strong>
                <button className="btn btn-success" disabled={importing} onClick={handleRunImport}>
                  <Upload size={16} /> اعتماد واستيراد {parsedRows.length} سجل
                </button>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      {Object.keys(parsedRows[0]).map((h) => <th key={h}>{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {parsedRows.slice(0, 20).map((row, idx) => (
                      <tr key={idx}>
                        {Object.keys(parsedRows[0]).map((h) => <td key={h}>{row[h]}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'tables' && (
        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <h3 className="card-title"><Utensils size={18} /> إدارة طاولات الصالة ({tables.length})</h3>
            </div>
            <form onSubmit={handleAddTable} className="form-grid" style={{ marginBottom: 14, alignItems: 'end' }}>
              <div className="form-field">
                <label>الرمز *</label>
                <input required className="input" placeholder="T1" value={tableForm.table_number} onChange={(e) => setTableForm({ ...tableForm, table_number: e.target.value })} />
              </div>
              <div className="form-field">
                <label>اسم الطاولة *</label>
                <input required className="input" placeholder="طاولة 1" value={tableForm.name} onChange={(e) => setTableForm({ ...tableForm, name: e.target.value })} />
              </div>
              <div className="form-field">
                <label>المنطقة</label>
                <input className="input" value={tableForm.zone} onChange={(e) => setTableForm({ ...tableForm, zone: e.target.value })} />
              </div>
              <div className="form-field">
                <label>السعة</label>
                <input type="number" className="input" value={tableForm.capacity} onChange={(e) => setTableForm({ ...tableForm, capacity: Number(e.target.value) })} />
              </div>
              <button type="submit" className="btn btn-primary"><Plus size={15} /> إضافة</button>
            </form>

            <table>
              <thead><tr><th>الرمز</th><th>الاسم</th><th>المنطقة</th><th>السعة</th><th></th></tr></thead>
              <tbody>
                {tables.map((t) => (
                  <tr key={t.id}>
                    <td><strong>{t.table_number}</strong></td>
                    <td>{t.name}</td>
                    <td>{t.zone}</td>
                    <td>{t.capacity}</td>
                    <td>
                      <button className="btn btn-outline btn-sm" style={{ color: 'var(--danger)' }} onClick={() => handleDeleteTable(t.id)}>
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title"><Tags size={18} /> تصنيفات قائمة الطعام ({categories.length})</h3>
            </div>
            <form onSubmit={handleAddCategory} className="form-grid" style={{ marginBottom: 14, alignItems: 'end' }}>
              <div className="form-field">
                <label>اسم التصنيف *</label>
                <input required className="input" placeholder="مثال: مشويات" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} />
              </div>
              <div className="form-field">
                <label>الترتيب</label>
                <input type="number" className="input" value={catForm.sort_order} onChange={(e) => setCatForm({ ...catForm, sort_order: Number(e.target.value) })} />
              </div>
              <button type="submit" className="btn btn-primary"><Plus size={15} /> إضافة</button>
            </form>

            <table>
              <thead><tr><th>التصنيف</th><th>الترتيب</th><th></th></tr></thead>
              <tbody>
                {categories.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.name}</strong></td>
                    <td>{c.sort_order}</td>
                    <td>
                      <button className="btn btn-outline btn-sm" style={{ color: 'var(--danger)' }} onClick={() => handleDeleteCategory(c.id)}>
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
    </div>
  );
}
