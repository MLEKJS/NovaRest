const fs = require('node:fs');
const path = require('node:path');

function loadEnvFile() {
  try {
    const envPath = path.join(__dirname, '..', '.env');
    if (!fs.existsSync(envPath)) return;
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const i = t.indexOf('=');
      if (i <= 0) continue;
      const key = t.slice(0, i).trim();
      let val = t.slice(i + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
      if (process.env[key] === undefined) process.env[key] = val;
    }
  } catch (_) {}
}
loadEnvFile();

function sanitizeParams(params) {
  return params.map((v) => {
    if (v === undefined) return null;
    if (typeof v === 'number' && Number.isNaN(v)) return null;
    return v;
  });
}

function normalizeSqlForPostgres(sql) {
  let s = String(sql);
  s = s.replace(/INSERT OR REPLACE INTO/gi, 'INSERT INTO');
  s = s.replace(/INSERT OR IGNORE INTO/gi, 'INSERT INTO');
  s = s.replace(/BEGIN IMMEDIATE/gi, 'BEGIN');
  s = s.replace(/datetime\('now',\s*'localtime'\)/gi, 'NOW()');
  s = s.replace(/datetime\('now'\)/gi, 'NOW()');
  return s;
}

function toPgParams(sql, params) {
  let i = 0;
  const text = sql.replace(/\?/g, () => `$${++i}`);
  return { text, values: sanitizeParams(params) };
}

function makePgApi(queryFn) {
  return {
    driver: 'postgres',
    prepare(sql) {
      const normalized = normalizeSqlForPostgres(sql);
      return {
        async get(...params) {
          const { text, values } = toPgParams(normalized, params);
          const res = await queryFn(text, values);
          return res.rows[0];
        },
        async all(...params) {
          const { text, values } = toPgParams(normalized, params);
          const res = await queryFn(text, values);
          return res.rows;
        },
        async run(...params) {
          let finalSql = normalized;
          // بعض الجداول (مثل sessions) لا تحتوي عمود id
          if (/^\s*INSERT\s+/i.test(finalSql) && !/RETURNING\s+/i.test(finalSql)) {
            finalSql = finalSql.replace(/;?\s*$/, '') + ' RETURNING *';
          }
          const { text, values } = toPgParams(finalSql, params);
          const res = await queryFn(text, values);
          const row = res.rows && res.rows[0] ? res.rows[0] : {};
          const insertId = row.id != null ? Number(row.id) : 0;
          return { lastInsertRowid: insertId, changes: res.rowCount || 0, row };
        }
      };
    },
    async exec(sql) {
      const parts = normalizeSqlForPostgres(sql).split(';').map((x) => x.trim()).filter(Boolean);
      for (const part of parts) await queryFn(part, []);
    }
  };
}

async function createPostgresDatabase() {
  const { Pool } = require('pg');
  const connectionString = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  if (!connectionString) throw new Error('DATABASE_URL is missing. Put Supabase URI in .env');

  const pool = new Pool({
    connectionString,
    ssl: /localhost|127.0.0.1/.test(connectionString) ? false : { rejectUnauthorized: false },
    max: 8,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
    allowExitOnIdle: false
  });
  await pool.query('SELECT 1');

  const db = makePgApi((text, values) => pool.query(text, values));
  db._pool = pool;
  db.close = async () => pool.end();
  return db;
}

function createSqliteDatabase(dbPath) {
  const { DatabaseSync } = require('node:sqlite');
  const resolvedPath = dbPath || process.env.DB_PATH || path.join(__dirname, '..', 'data', 'restaurant.db');
  const dir = path.dirname(resolvedPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const raw = new DatabaseSync(resolvedPath);
  try { raw.exec('PRAGMA foreign_keys = ON;'); } catch (_) {}

  // If tables missing, user can still run; seed/index may create via existing flow
  // Ensure essential tables exist using a compact bootstrap from restaurant.db package

  const originalPrepare = raw.prepare.bind(raw);
  raw.prepare = (sql) => {
    const stmt = originalPrepare(sql);
    return {
      get: (...params) => stmt.get(...sanitizeParams(params)),
      all: (...params) => stmt.all(...sanitizeParams(params)),
      run: (...params) => stmt.run(...sanitizeParams(params))
    };
  };
  raw.driver = 'sqlite';
  return raw;
}

async function createDatabase(dbPath) {
  const driver = (process.env.DB_DRIVER || '').toLowerCase();
  const hasUrl = !!(process.env.DATABASE_URL || process.env.SUPABASE_DB_URL);

  if (driver === 'postgres' || driver === 'postgresql' || driver === 'supabase' || (hasUrl && driver !== 'sqlite')) {
    console.log('[DB] Driver: PostgreSQL (Supabase)');
    return createPostgresDatabase();
  }
  console.log('[DB] Driver: SQLite (local)');
  return createSqliteDatabase(dbPath);
}

async function withTransaction(db, fn) {
  if (db.driver === 'postgres') {
    const client = await db._pool.connect();
    const prevPrepare = db.prepare;
    const prevExec = db.exec;
    try {
      await client.query('BEGIN');
      const tx = makePgApi((text, values) => client.query(text, values));
      db.prepare = tx.prepare.bind(tx);
      db.exec = tx.exec.bind(tx);
      const result = await fn();
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch (_) {}
      throw err;
    } finally {
      db.prepare = prevPrepare;
      db.exec = prevExec;
      client.release();
    }
  }

  try {
    db.exec('BEGIN IMMEDIATE');
  } catch (_) {
    return await fn();
  }
  try {
    const result = await fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    throw err;
  }
}

module.exports = { createDatabase, withTransaction };
