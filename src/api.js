const API_BASE = '/api';

export function getToken() {
  try {
    return localStorage.getItem('nova_token') || '';
  } catch {
    return '';
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem('nova_token', token);
    else localStorage.removeItem('nova_token');
  } catch {
    // ignore
  }
}

async function request(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.message || data.error || 'حدث خطأ أثناء الاتصال بالخادم';
    const err = new Error(msg);
    err.status = res.status;
    err.code = data.error;
    throw err;
  }
  return data;
}

export const api = {
  getUsers: () => request('/users'),
  createUser: (body) => request('/users', { method: 'POST', body: JSON.stringify(body) }),
  updateUser: (id, body) => request(`/users/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteUser: (id) => request(`/users/${id}`, { method: 'DELETE' }),
  getPermissionsMeta: () => request('/permissions/meta'),

  login: (username, password) =>
    request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    }),
  me: () => request('/auth/me'),
  logout: () => request('/auth/logout', { method: 'POST' }),

  getDashboard: () => request('/dashboard'),
  getUnits: () => request('/units'),
  convertUnit: (body) => request('/units/convert', { method: 'POST', body: JSON.stringify(body) }),

  // Departments & Suppliers
  getDepartments: () => request('/departments'),
  createDepartment: (body) => request('/departments', { method: 'POST', body: JSON.stringify(body) }),
  deleteDepartment: (id) => request(`/departments/${id}`, { method: 'DELETE' }),

  getSuppliers: () => request('/suppliers'),
  createSupplier: (body) => request('/suppliers', { method: 'POST', body: JSON.stringify(body) }),
  updateSupplier: (id, body) => request(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteSupplier: (id) => request(`/suppliers/${id}`, { method: 'DELETE' }),

  // Inventory & Waste
  getInventory: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/inventory${qs ? '?' + qs : ''}`);
  },
  createInventoryItem: (body) => request('/inventory', { method: 'POST', body: JSON.stringify(body) }),
  updateInventoryItem: (id, body) => request(`/inventory/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteInventoryItem: (id) => request(`/inventory/${id}`, { method: 'DELETE' }),
  adjustStock: (id, body) => request(`/inventory/${id}/adjust`, { method: 'POST', body: JSON.stringify(body) }),
  addUnitConversion: (id, body) => request(`/inventory/${id}/conversions`, { method: 'POST', body: JSON.stringify(body) }),
  getStockMovements: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/stock-movements${qs ? '?' + qs : ''}`);
  },
  getWaste: () => request('/waste'),
  createWaste: (body) => request('/waste', { method: 'POST', body: JSON.stringify(body) }),

  // Purchases
  getPurchases: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/purchases${qs ? '?' + qs : ''}`);
  },
  createPurchase: (body) => request('/purchases', { method: 'POST', body: JSON.stringify(body) }),
  getPriceHistory: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/price-history${qs ? '?' + qs : ''}`);
  },

  // Menu & Recipes
  getMenuCategories: () => request('/menu-categories'),
  createMenuCategory: (body) => request('/menu-categories', { method: 'POST', body: JSON.stringify(body) }),
  updateMenuCategory: (id, body) => request(`/menu-categories/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteMenuCategory: (id) => request(`/menu-categories/${id}`, { method: 'DELETE' }),
  getMenuItems: () => request('/menu-items'),
  createMenuItem: (body) => request('/menu-items', { method: 'POST', body: JSON.stringify(body) }),
  updateMenuItem: (id, body) => request(`/menu-items/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteMenuItem: (id) => request(`/menu-items/${id}`, { method: 'DELETE' }),

  // Tables & POS Orders
  getTables: () => request('/tables'),
  createTable: (body) => request('/tables', { method: 'POST', body: JSON.stringify(body) }),
  updateTable: (id, body) => request(`/tables/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteTable: (id) => request(`/tables/${id}`, { method: 'DELETE' }),
  getOrders: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/orders${qs ? '?' + qs : ''}`);
  },
  getOrder: (id) => request(`/orders/${id}`),
  createOrder: (body) => request('/orders', { method: 'POST', body: JSON.stringify(body) }),
  updateOrder: (id, body) => request(`/orders/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  checkoutOrder: (id, body) => request(`/orders/${id}/checkout`, { method: 'POST', body: JSON.stringify(body) }),
  cancelOrder: (id, reason) => request(`/orders/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) }),
  refundOrder: (id, body) => request(`/orders/${id}/refund`, { method: 'POST', body: JSON.stringify(body) }),

  // Stocktakes
  getStocktakes: () => request('/stocktakes'),
  getStocktake: (id) => request(`/stocktakes/${id}`),
  createStocktake: (body) => request('/stocktakes', { method: 'POST', body: JSON.stringify(body) }),
  updateStocktake: (id, body) => request(`/stocktakes/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  // Expenses & Reports
  getExpenses: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/expenses${qs ? '?' + qs : ''}`);
  },
  createExpense: (body) => request('/expenses', { method: 'POST', body: JSON.stringify(body) }),
  deleteExpense: (id) => request(`/expenses/${id}`, { method: 'DELETE' }),
  getFinancialReport: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/reports/financial${qs ? '?' + qs : ''}`);
  },

  // Data Management
  exportData: () => request('/data/export'),
  resetData: (mode = 'all') => request('/data/reset', { method: 'POST', body: JSON.stringify({ mode }) }),
  seedDemo: () => request('/data/seed-demo', { method: 'POST' }),
  restoreData: (dump) => request('/data/restore', { method: 'POST', body: JSON.stringify(dump) }),
  importData: (entity, rows) => request('/data/import', { method: 'POST', body: JSON.stringify({ entity, rows }) })
};

export function fmtMoney(val) {
  const n = Number(val || 0);
  return `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ج.س`;
}

export function fmtNum(val, decimals = 2) {
  const n = Number(val || 0);
  return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: decimals });
}

export const ORDER_TYPE_LABELS = {
  dine_in: 'صالة / طاولة',
  takeaway: 'تيك أواي',
  delivery: 'دليفري'
};

export const ORDER_STATUS_LABELS = {
  open: { label: 'مفتوح', cls: 'badge-warning' },
  completed: { label: 'مكتمل', cls: 'badge-success' },
  cancelled: { label: 'ملغى', cls: 'badge-danger' },
  refunded: { label: 'مرتجع كلي', cls: 'badge-danger' },
  partially_refunded: { label: 'مرتجع جزئي', cls: 'badge-info' }
};

export const PAYMENT_METHOD_LABELS = {
  cash: 'كاش',
  bank: 'بنك',
  transfer: 'بنك',
  card: 'بنك',
  wallet: 'كاش',
  split: 'كاش',
  pending: 'غير مسدد'
};

export const MOVEMENT_TYPE_LABELS = {
  opening: { label: 'رصيد افتتاحي', cls: 'badge-info' },
  purchase_in: { label: 'وارد مشتريات', cls: 'badge-success' },
  sale_out: { label: 'منصرف مبيعات', cls: 'badge-warning' },
  waste_out: { label: 'هالك وتالف', cls: 'badge-danger' },
  stocktake_adj: { label: 'تسوية جرد', cls: 'badge-info' },
  manual_in: { label: 'إضافة يدوية', cls: 'badge-success' },
  manual_out: { label: 'صرف يدوي', cls: 'badge-warning' },
  refund_in: { label: 'مرتجع للمخزون', cls: 'badge-info' }
};

export const STOCKTAKE_PERIOD_LABELS = {
  daily: 'جرد يومي',
  weekly: 'جرد أسبوعي',
  monthly: 'جرد شهري'
};
