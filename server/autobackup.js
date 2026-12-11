// Automatic daily snapshot of business data (keeps the last 14). Users/passwords are not included.
const fs = require('node:fs');
const path = require('node:path');
const TABLES = [
  'inventory_departments', 'suppliers', 'inventory_items', 'item_unit_conversions',
  'menu_categories', 'menu_items', 'recipe_ingredients', 'restaurant_tables',
  'purchase_invoices', 'purchase_items', 'purchase_price_history',
  'orders', 'order_items', 'order_payments',
  'stock_movements', 'waste_records', 'stocktakes', 'stocktake_items', 'expenses'
];
async function snapshot(db) {
  const base = process.env.DB_PATH ? path.dirname(process.env.DB_PATH) : path.join(__dirname, '..', 'data');
  const dir = path.join(base, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `auto-${new Date().toISOString().slice(0, 10)}.json`);
  const dump = { app: 'Nova POS', format: 'nova-backup', version: 1, exported_at: new Date().toISOString(), tables: {} };
  for (const t of TABLES) dump.tables[t] = await db.prepare(`SELECT * FROM ${t}`).all();
  fs.writeFileSync(file, JSON.stringify(dump));
  const autos = fs.readdirSync(dir).filter((f) => /^auto-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  for (const old of autos.slice(0, Math.max(0, autos.length - 14))) fs.unlinkSync(path.join(dir, old));
}
function start(db) {
  const run = () => snapshot(db).catch((e) => console.warn('[BACKUP] failed:', e.message));
  setTimeout(run, 60 * 1000).unref();
  setInterval(run, 6 * 60 * 60 * 1000).unref();
}
module.exports = { start, snapshot };
