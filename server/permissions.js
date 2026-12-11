/** Screen permission levels: 'none' | 'view' | 'edit' */

const SCREENS = [
  'dashboard',
  'pos',
  'orders',
  'purchases',
  'inventory',
  'stocktake',
  'recipes',
  'finance',
  'settings',
  'users'
];

const LEVELS = { none: 0, view: 1, edit: 2 };

function allEdit() {
  const p = {};
  for (const s of SCREENS) p[s] = 'edit';
  return p;
}

function noneAll() {
  const p = {};
  for (const s of SCREENS) p[s] = 'none';
  return p;
}

const ROLE_DEFAULTS = {
  admin: allEdit(),
  manager: {
    dashboard: 'edit',
    pos: 'edit',
    orders: 'edit',
    purchases: 'edit',
    inventory: 'edit',
    stocktake: 'edit',
    recipes: 'edit',
    finance: 'edit',
    settings: 'view',
    users: 'none'
  },
  cashier: {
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
  },
  inventory: {
    dashboard: 'view',
    pos: 'none',
    orders: 'none',
    purchases: 'edit',
    inventory: 'edit',
    stocktake: 'edit',
    recipes: 'edit',
    finance: 'none',
    settings: 'none',
    users: 'none'
  }
};

function normalizeLevel(level) {
  const v = String(level || 'none').toLowerCase();
  if (v === 'edit' || v === 'full' || v === 'write') return 'edit';
  if (v === 'view' || v === 'read') return 'view';
  return 'none';
}

function parsePermissions(raw, role = 'cashier') {
  const base = { ...(ROLE_DEFAULTS[role] || ROLE_DEFAULTS.cashier) };
  if (!raw) return base;
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return base;
    }
  }
  if (!obj || typeof obj !== 'object') return base;
  const out = { ...base };
  for (const s of SCREENS) {
    if (obj[s] != null) out[s] = normalizeLevel(obj[s]);
  }
  return out;
}

function canAccess(perms, screen, need = 'view') {
  const have = LEVELS[normalizeLevel(perms?.[screen])] || 0;
  const needLevel = LEVELS[normalizeLevel(need)] || 0;
  return have >= needLevel;
}

function firstAllowedScreen(perms) {
  for (const s of SCREENS) {
    if (canAccess(perms, s, 'view')) return s;
  }
  return 'dashboard';
}

/** Map API path prefix to screen key */
function screenForApiPath(method, path) {
  const p = path.replace(/^\/api/, '') || '/';
  if (p.startsWith('/auth')) return null;
  if (p.startsWith('/permissions')) return null;
  if (p.startsWith('/users')) return 'users';
  if (p.startsWith('/dashboard') || p.startsWith('/health')) return 'dashboard';
  if (p.startsWith('/tables') || (p.startsWith('/orders') && method !== 'GET')) return 'pos';
  if (p.startsWith('/orders')) return 'orders';
  if (p.startsWith('/purchases') || p.startsWith('/suppliers')) return 'purchases';
  if (p.startsWith('/inventory') || p.startsWith('/waste') || p.startsWith('/departments') || p.startsWith('/units')) {
    return 'inventory';
  }
  if (p.startsWith('/stocktake')) return 'stocktake';
  if (p.startsWith('/menu') || p.startsWith('/recipes')) return 'recipes';
  if (p.startsWith('/reports') || p.startsWith('/expenses')) return 'finance';
  if (p.startsWith('/data')) return 'settings';
  return 'dashboard';
}

function requiredLevelForMethod(method) {
  const m = String(method || 'GET').toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return 'view';
  return 'edit';
}

module.exports = {
  SCREENS,
  ROLE_DEFAULTS,
  parsePermissions,
  canAccess,
  firstAllowedScreen,
  screenForApiPath,
  requiredLevelForMethod,
  allEdit,
  noneAll,
  normalizeLevel
};
