const major = Number(process.versions.node.split('.')[0]);
const usingPg = !!(process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || (process.env.DB_DRIVER || '').toLowerCase().includes('post'));
if (!usingPg && major < 22) {
  console.error('=================================================');
  console.error('ERROR: Node.js 22+ is required for SQLite mode.');
  console.error('Or set DATABASE_URL for Supabase/Postgres (Node 18+).');
  console.error('Current:', process.version);
  console.error('=================================================');
  process.exit(1);
}

async function main() {
  const { createDatabase } = require('./db');
  const { seedIfEmpty } = require('./seed');
  const { createApp } = require('./app');
  const { ensureDefaultUsers } = require('./auth');

  const PORT = Number(process.env.PORT || process.env.NOVA_PORT || process.env.POS_PORT || 3001);
  const db = await createDatabase();

  try {
    const deptCount = await Promise.resolve(db.prepare('SELECT COUNT(*) AS c FROM inventory_departments').get());
    const isEmpty = !deptCount || Number(deptCount.c) === 0;
    const skipRow = await Promise.resolve(db.prepare("SELECT value FROM app_settings WHERE key = 'skip_auto_seed'").get());
    const skip = skipRow && skipRow.value === 'true' && !isEmpty;
    if (!skip || process.env.NOVA_FORCE_SEED === '1') {
      if (process.env.NOVA_FORCE_SEED === '1') {
        console.log('[DB] NOVA_FORCE_SEED=1 — seeding if departments empty...');
      }
      const seeded = await seedIfEmpty(db);
      if (seeded) console.log('[DB] Seeded initial restaurant data.');
      else console.log('[DB] Seed skipped (data already present).');
    }
  } catch (e) {
    console.warn('[DB] seed check:', e && e.stack ? e.stack : e);
  }

  if (await ensureDefaultUsers(db)) {
    console.log('[AUTH] Default users ready: admin/admin123 , cashier/cashier123');
  }

  const app = await createApp(db);
  try { require('./autobackup').start(db); } catch (e) { console.warn('[BACKUP] auto-backup not started:', e.message); }
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log('=================================================');
    console.log('  Nova POS is running (SQLite)');
    console.log('  API:  http://localhost:' + PORT);
    console.log('  Login: admin / admin123');
    console.log('=================================================');
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error('Port', PORT, 'is already in use.');
    } else {
      console.error(err.message);
    }
    process.exit(1);
  });
}

main().catch((err) => {
  console.error('FAILED TO START:', err && err.stack ? err.stack : err);
  process.exit(1);
});
