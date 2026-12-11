const crypto = require('node:crypto');
const {
  SCREENS,
  ROLE_DEFAULTS,
  parsePermissions,
  canAccess,
  firstAllowedScreen
} = require('./permissions');

const SESSION_DAYS = 7;

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (stored == null) return false;
  stored = String(stored).trim();
  if (!stored.includes(':')) return false;
  const idx = stored.indexOf(':');
  const salt = stored.slice(0, idx);
  const hash = stored.slice(idx + 1);
  if (!salt || !hash) return false;
  const hashVerify = crypto.scryptSync(String(password), salt, 64).toString('hex');
  try {
    const a = Buffer.from(hash, 'hex');
    const b = Buffer.from(hashVerify, 'hex');
    if (a.length !== b.length || a.length === 0) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function createToken() {
  return crypto.randomBytes(32).toString('hex');
}

function expiresAtISO(days = SESSION_DAYS) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

function publicUser(row) {
  const permissions = parsePermissions(row.permissions, row.role);
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    role: row.role,
    is_active: row.is_active,
    permissions,
    created_at: row.created_at
  };
}

async function ensureUsersSchema(db) {
  try {
    await db.exec('ALTER TABLE users ADD COLUMN permissions TEXT');
  } catch (_) {
    // already exists
  }
}

function looksLikeHash(h) {
  return typeof h === 'string' && /^[0-9a-f]{32}:[0-9a-f]{128}$/.test(h);
}

/**
 * Default accounts.
 *  - Local use (no env vars):      admin/admin123 and cashier/cashier123 are created ONCE if missing.
 *  - Public/online (NODE_ENV=production or NOVA_PUBLIC=1):
 *      admin password = NOVA_ADMIN_PASSWORD (or a random one printed once in the log);
 *      no default cashier account unless NOVA_CASHIER_PASSWORD is set.
 *  - Existing passwords are NEVER overwritten on restart. To recover a lost admin password set
 *    NOVA_RESET_ADMIN=1 together with NOVA_ADMIN_PASSWORD for one start, then remove them.
 */
async function ensureDefaultUsers(db) {
  await ensureUsersSchema(db);
  let changed = false;
  const isPublic = process.env.NOVA_PUBLIC === '1' || process.env.NODE_ENV === 'production';
  const forceReset = process.env.NOVA_RESET_ADMIN === '1' && !!process.env.NOVA_ADMIN_PASSWORD;

  const admin = await db.prepare('SELECT * FROM users WHERE username = ?').get('admin');
  // إذا وُجدت NOVA_ADMIN_PASSWORD في البيئة: اضبط كلمة مرور admin دائماً عليها
  const envAdminPw = process.env.NOVA_ADMIN_PASSWORD || '';
  const shouldSetAdmin = !admin || !looksLikeHash(admin.password_hash) || forceReset || !!envAdminPw;
  if (shouldSetAdmin) {
    let pw = envAdminPw;
    let generated = false;
    if (!pw) {
      if (isPublic) { pw = crypto.randomBytes(9).toString('base64url'); generated = true; }
      else pw = 'admin123';
    }
    if (!admin) {
      await db.prepare(`
        INSERT INTO users (username, password_hash, display_name, role, is_active, permissions)
        VALUES (?, ?, ?, ?, 1, ?)
      `).run('admin', hashPassword(pw), 'المدير', 'admin', JSON.stringify(ROLE_DEFAULTS.admin));
    } else {
      await db.prepare(`
        UPDATE users SET password_hash = ?, role = 'admin', is_active = 1, permissions = ? WHERE username = 'admin'
      `).run(hashPassword(pw), JSON.stringify(ROLE_DEFAULTS.admin));
    }
    console.log('[AUTH] Admin password synchronized from environment (or default).');
    if (generated) {
      console.log('=================================================');
      console.log('  ADMIN PASSWORD (shown once, save it now): ' + pw);
      console.log('  Set NOVA_ADMIN_PASSWORD to choose your own.');
      console.log('=================================================');
    }
    changed = true;
  }

  const cashierPw = process.env.NOVA_CASHIER_PASSWORD || (isPublic ? '' : 'cashier123');
  const cashier = await db.prepare('SELECT * FROM users WHERE username = ?').get('cashier');
  if (!cashier) {
    if (cashierPw) {
      await db.prepare(`
        INSERT INTO users (username, password_hash, display_name, role, is_active, permissions)
        VALUES (?, ?, ?, ?, 1, ?)
      `).run('cashier', hashPassword(cashierPw), 'الكاشير', 'cashier', JSON.stringify(ROLE_DEFAULTS.cashier));
      changed = true;
    }
  } else if (!looksLikeHash(cashier.password_hash)) {
    await db.prepare("UPDATE users SET password_hash = ? WHERE username = 'cashier'")
      .run(hashPassword(cashierPw || crypto.randomBytes(12).toString('hex')));
    changed = true;
  }

  return changed;
}

async function getUserFromToken(db, token) {
  if (!token) return null;
  const row = await db.prepare(`
    SELECT u.*, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND CAST(u.is_active AS INTEGER) = 1
  `).get(token);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return publicUser(row);
}

async function loginUser(db, username, password) {
  const user = await db.prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?) AND CAST(is_active AS INTEGER) = 1').get(String(username || '').trim());
  if (!user || !verifyPassword(password, user.password_hash)) {
    return { error: 'invalid_credentials' };
  }
  const token = createToken();
  const expires = expiresAtISO();
  await db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, user.id, expires);
  return {
    token,
    expires_at: expires,
    user: publicUser(user)
  };
}

async function logoutUser(db, token) {
  if (token) {
    await db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }
}

async function listUsers(db) {
  const rows = await db.prepare('SELECT * FROM users ORDER BY id ASC').all();
  return rows.map(publicUser);
}

async function createUser(db, data) {
  const username = String(data.username || '').trim();
  const password = String(data.password || '');
  const displayName = String(data.display_name || username).trim();
  const role = String(data.role || 'cashier');
  if (!username || password.length < 4) {
    throw new Error('اسم المستخدم مطلوب وكلمة المرور 4 أحرف على الأقل');
  }
  const exists = await db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (exists) throw new Error('اسم المستخدم مستخدم مسبقاً');

  const permissions = data.permissions
    ? parsePermissions(data.permissions, role)
    : { ...(ROLE_DEFAULTS[role] || ROLE_DEFAULTS.cashier) };

  const res = await db.prepare(`
    INSERT INTO users (username, password_hash, display_name, role, is_active, permissions)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    username,
    hashPassword(password),
    displayName,
    role,
    data.is_active === 0 || data.is_active === false ? 0 : 1,
    JSON.stringify(permissions)
  );
  return publicUser(await db.prepare('SELECT * FROM users WHERE id = ?').get(Number(res.lastInsertRowid)));
}

async function updateUser(db, id, data) {
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(Number(id));
  if (!user) throw new Error('المستخدم غير موجود');

  const displayName = data.display_name != null ? String(data.display_name).trim() : user.display_name;
  const role = data.role != null ? String(data.role) : user.role;
  const isActive = data.is_active != null
    ? (data.is_active === 0 || data.is_active === false ? 0 : 1)
    : user.is_active;

  let permissions = parsePermissions(user.permissions, role);
  if (data.permissions != null) {
    permissions = parsePermissions(data.permissions, role);
  } else if (data.role != null && data.permissions == null) {
    permissions = { ...(ROLE_DEFAULTS[role] || permissions) };
  }

  await db.prepare(`
    UPDATE users
    SET display_name = ?, role = ?, is_active = ?, permissions = ?
    WHERE id = ?
  `).run(displayName, role, isActive, JSON.stringify(permissions), Number(id));

  if (data.password && String(data.password).length >= 4) {
    await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
      .run(hashPassword(String(data.password)), Number(id));
  }

  return publicUser(await db.prepare('SELECT * FROM users WHERE id = ?').get(Number(id)));
}

async function deleteUser(db, id, actorId) {
  if (Number(id) === Number(actorId)) {
    throw new Error('لا يمكن حذف حسابك الحالي');
  }
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(Number(id));
  if (!user) throw new Error('المستخدم غير موجود');
  if (user.username === 'admin') {
    const adminsRow = await db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND CAST(is_active AS INTEGER) = 1").get();
    const admins = adminsRow ? adminsRow.c : 0;
    if (admins <= 1) throw new Error('لا يمكن حذف آخر مدير نشط');
  }
  await db.prepare('DELETE FROM sessions WHERE user_id = ?').run(Number(id));
  await db.prepare('DELETE FROM users WHERE id = ?').run(Number(id));
  return { ok: true };
}

module.exports = {
  hashPassword,
  verifyPassword,
  ensureDefaultUsers,
  ensureUsersSchema,
  getUserFromToken,
  loginUser,
  logoutUser,
  listUsers,
  createUser,
  updateUser,
  deleteUser,
  publicUser,
  canAccess,
  firstAllowedScreen,
  SCREENS,
  ROLE_DEFAULTS
};
