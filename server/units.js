// Standard unit definitions and conversion helpers

const STANDARD_UNITS = [
  { code: 'g', nameAr: 'جرام', family: 'weight', toBase: 1 },
  { code: 'kg', nameAr: 'كيلو', family: 'weight', toBase: 1000 },
  { code: 'ml', nameAr: 'مل', family: 'volume', toBase: 1 },
  { code: 'L', nameAr: 'لتر', family: 'volume', toBase: 1000 },
  { code: 'gallon', nameAr: 'جالون', family: 'volume', toBase: 3785.41 },
  { code: 'pcs', nameAr: 'قطعة', family: 'count', toBase: 1 },
  { code: 'dozen', nameAr: 'دستة', family: 'count', toBase: 12 },
  { code: 'can', nameAr: 'علبة', family: 'count', toBase: 1 },
  { code: 'bottle', nameAr: 'زجاجة', family: 'count', toBase: 1 },
  { code: 'pack', nameAr: 'عبوة', family: 'count', toBase: 1 },
  { code: 'bag', nameAr: 'شيكارة / كيس', family: 'count', toBase: 1 },
  { code: 'carton', nameAr: 'كرتونة', family: 'count', toBase: 1 }
];

const UNIT_MAP = Object.fromEntries(STANDARD_UNITS.map((u) => [u.code, u]));
const UNIT_NAME_AR_MAP = Object.fromEntries(STANDARD_UNITS.map((u) => [u.nameAr, u]));

function findStandardUnit(unitKey) {
  if (!unitKey) return null;
  return UNIT_MAP[unitKey] || UNIT_NAME_AR_MAP[unitKey] || null;
}

function getUnitLabel(unitCode) {
  const u = findStandardUnit(unitCode);
  return u ? u.nameAr : unitCode;
}

async function resolveConversionFactor(db, item, unitName) {
  if (!unitName || unitName === item.base_unit) return 1;

  const custom = await Promise.resolve(
    db
      .prepare(
        'SELECT factor_to_base FROM item_unit_conversions WHERE item_id = ? AND (unit_name = ? OR unit_code = ?)'
      )
      .get(item.id, unitName, unitName)
  );
  if (custom && Number(custom.factor_to_base) > 0) {
    return Number(custom.factor_to_base);
  }

  if (
    item.purchase_unit &&
    (unitName === item.purchase_unit || getUnitLabel(unitName) === getUnitLabel(item.purchase_unit))
  ) {
    if (Number(item.purchase_unit_factor) > 0) return Number(item.purchase_unit_factor);
  }

  const fromUnit = findStandardUnit(unitName);
  const baseUnit = findStandardUnit(item.base_unit);
  if (fromUnit && baseUnit && fromUnit.family === baseUnit.family) {
    return fromUnit.toBase / baseUnit.toBase;
  }

  throw new Error(
    `لا يوجد معامل تحويل من (${getUnitLabel(unitName)}) إلى وحدة الصنف الأساسية (${getUnitLabel(item.base_unit)})`
  );
}

async function getAvailableUnitsForItem(db, item) {
  const units = [];
  const seen = new Set();

  const addUnit = (code, nameAr, factorToBase, source) => {
    const key = code || nameAr;
    if (!key || seen.has(key)) return;
    seen.add(key);
    units.push({ code: key, nameAr: nameAr || getUnitLabel(key), factorToBase, source });
  };

  addUnit(item.base_unit, getUnitLabel(item.base_unit), 1, 'base');

  if (item.display_unit && item.display_unit !== item.base_unit) {
    const uDisp = findStandardUnit(item.display_unit);
    const uBase = findStandardUnit(item.base_unit);
    if (uDisp && uBase && uDisp.family === uBase.family) {
      addUnit(uDisp.code, uDisp.nameAr, uDisp.toBase / uBase.toBase, 'display');
    }
  }

  const baseStd = findStandardUnit(item.base_unit);
  if (baseStd) {
    for (const u of STANDARD_UNITS) {
      if (u.family === baseStd.family && (u.family !== 'count' || u.code === 'pcs' || u.code === 'dozen')) {
        addUnit(u.code, u.nameAr, u.toBase / baseStd.toBase, 'standard');
      }
    }
  }

  const customs = await Promise.resolve(
    db
      .prepare('SELECT unit_code, unit_name, factor_to_base FROM item_unit_conversions WHERE item_id = ?')
      .all(item.id)
  );
  for (const c of Array.isArray(customs) ? customs : []) {
    addUnit(c.unit_code || c.unit_name, c.unit_name, c.factor_to_base, 'custom');
  }

  if (item.purchase_unit && Number(item.purchase_unit_factor) > 0) {
    addUnit(item.purchase_unit, getUnitLabel(item.purchase_unit), Number(item.purchase_unit_factor), 'purchase');
  }

  return units;
}

module.exports = {
  STANDARD_UNITS,
  findStandardUnit,
  getUnitLabel,
  resolveConversionFactor,
  getAvailableUnitsForItem
};
